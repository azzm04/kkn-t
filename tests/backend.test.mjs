import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import ExcelJS from 'exceljs';
import { createApp } from '../server/app.mjs';

const origin = 'http://localhost:5173';
// fetch() tidak mengizinkan override header Host (header "forbidden" di spec) --
// dipakai node:http langsung untuk simulasi request dari subdomain portal IoT
// (vg.sulingkarya.site) tanpa benar-benar perlu DNS/koneksi ke domain itu.
function requestWithHost(targetUrl, { method = 'GET', headers = {}, body, host } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(targetUrl);
    const req = http.request({
      host: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { ...headers, ...(host ? { Host: host } : {}) },
    }, res => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type /Catalog>>endobj\n%%EOF');
const form = (fields, files = []) => {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  for (const [key, bytes, name = 'bukti.png'] of files) body.append(key, new Blob([bytes]), name);
  return body;
};
// Fake Google Drive in-memory: tidak ada network call nyata di test, tapi tetap
// menjalankan kontrak yang sama (folder per kegiatan, upload, stream, delete,
// termasuk auto-hapus folder yang jadi kosong setelah foto terakhirnya dihapus).
function createFakeDrive() {
  const files = new Map();
  const folders = new Set(); // folderId yang masih ada (belum ikut terhapus)
  let nextId = 1;
  return {
    enabled: true,
    files,
    folders,
    async uploadFile({ activityId, folderName, name, mime, buffer }) {
      const fileId = `fake-${nextId++}`;
      const folderId = `folder-${activityId}`;
      files.set(fileId, { activityId, folderId, folderName, name, mime, buffer });
      folders.add(folderId);
      return { fileId, folderId };
    },
    async streamFile(fileId, res, range) {
      const file = files.get(fileId);
      if (!file) throw new Error('not found');
      res.set('Accept-Ranges', 'bytes');
      if (range) {
        const match = /bytes=(\d+)-(\d+)?/.exec(range);
        const start = Number(match[1]);
        const end = match[2] ? Number(match[2]) : file.buffer.length - 1;
        res.status(206);
        res.set('Content-Range', `bytes ${start}-${end}/${file.buffer.length}`);
        res.set('Content-Length', String(end - start + 1));
        res.end(file.buffer.subarray(start, end + 1));
        return;
      }
      res.end(file.buffer);
    },
    async deleteFile(fileId) { files.delete(fileId); folders.delete(fileId); },
    async deleteFileAndEmptyFolder(fileId, folderId) {
      files.delete(fileId);
      const stillHasFiles = [...files.values()].some(f => f.folderId === folderId);
      if (!stillHasFiles) folders.delete(folderId);
    },
  };
}

test('isolated real SQLite backend integration', async t => {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'kknt-backend-'));
  const drive = createFakeDrive();
  let app = createApp({ dataDir, drive });
  let server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  let base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await new Promise(resolve => server.close(resolve)); app.locals.close(); rmSync(dataDir, { recursive: true, force: true }); });
  const credentialPath = path.join(dataDir, 'initial-credentials.csv');
  const credentials = new Map(readFileSync(credentialPath, 'utf8').trim().split('\n').slice(1).map(line => { const values = JSON.parse(`[${line}]`); return [values[1], values[2]]; }));
  const changed = new Set();
  async function request(route, { cookie, method = 'GET', body, status = 200, requestOrigin = origin, host, raw = false } = {}) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (requestOrigin) headers.Origin = requestOrigin;
    if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
    if (host) {
      const payload = body ? JSON.stringify(body) : undefined;
      const result = await requestWithHost(base + route, { method, headers, body: payload, host });
      const parsed = result.text ? JSON.parse(result.text) : null;
      assert.equal(result.status, status, `${method} ${route} (host=${host}): ${parsed?.error || 'unexpected response status'}`);
      const getHeader = k => { const v = result.headers[k.toLowerCase()]; return Array.isArray(v) ? v[0] : v; };
      return { body: parsed, response: { status: result.status, headers: { get: getHeader } } };
    }
    const response = await fetch(base + route, { method, headers, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined });
    if (raw) { assert.equal(response.status, status, route); return response; }
    const result = await response.json();
    assert.equal(response.status, status, `${method} ${route}: ${result.error || 'unexpected response status'}`);
    return { body: result, response };
  }
  async function login(username, change = true, host) {
    const result = await request('/api/auth/login', { method: 'POST', body: { username, password: credentials.get(username) }, host });
    const cookie = result.response.headers.get('set-cookie').split(';')[0];
    assert.match(result.response.headers.get('set-cookie'), /HttpOnly/i);
    assert.match(result.response.headers.get('set-cookie'), /SameSite=Lax/i);
    if (change && !changed.has(username)) {
      const next = randomBytes(22).toString('base64url');
      await request('/api/auth/password', { cookie, method: 'POST', body: { currentPassword: credentials.get(username), newPassword: next }, host });
      credentials.set(username, next); changed.add(username);
    }
    return { cookie, user: result.body };
  }
  let admin, chair, treasurer, member, other, coordinator, event, record, finance;
  const eventBody = (overrides = {}) => ({ title: 'Kegiatan uji terisolasi', description: 'Hanya fixture pengujian', type: 'rapat', programId: null, location: 'Lokasi pengujian', startsAt: new Date(Date.now() - 3600000).toISOString(), endsAt: new Date(Date.now() + 3600000).toISOString(), notes: '', targetType: 'all', targetIds: [], ...overrides });
  const postEvent = async (who, overrides = {}, status = 201) => (await request('/api/activities', { cookie: who.cookie, method: 'POST', body: eventBody(overrides), status })).body;

  await t.test('bootstrap actual roster, no invented events/money, private credentials and public privacy', async () => {
    assert.equal(credentials.size, 30);
    assert.equal(statSync(credentialPath).mode & 0o777, 0o600);
    const overview = (await request('/api/public/overview')).body;
    assert.equal(overview.memberCount, 30); assert.equal(overview.programCount, 7); assert.equal(overview.divisions.length, 4); assert.equal(overview.activityCount, 0);
    for (const person of overview.members) assert.deepEqual(Object.keys(person).sort(), ['division', 'name', 'title']);
    await request('/api/finance', { status: 401 });
    await request('/api/export/finance', { status: 401 });
    await request('/api/users', { status: 401 });
    await request('/api/notifications', { status: 401 });
    admin = await login('azzam.syaiful', false);
    assert.equal(admin.user.role, 'superadmin'); assert.equal(admin.user.mustChangePassword, true);
    const blocked = await request('/api/activities', { cookie: admin.cookie, method: 'POST', body: eventBody(), status: 403 });
    assert.equal(blocked.body.code, 'PASSWORD_CHANGE_REQUIRED');
    const empty = (await request('/api/finance', { cookie: admin.cookie })).body;
    assert.equal(empty.balance, 0); assert.deepEqual(empty.transactions, []);
    admin = await login('azzam.syaiful');
    chair = await login('antarest.erland'); treasurer = await login('yenoveva.susieandra');
    member = await login('astama.naufal'); other = await login('maydhira.dyaniputri'); coordinator = await login('chiko.oriza');
    const listed = (await request('/api/users', { cookie: admin.cookie })).body;
    assert.equal(listed.length, 30);
    assert.ok(listed.every(u => !('password' in u) && !('hash' in u)));
  });
  await t.test('origin validation, unauthenticated denial and participant selection ACL', async () => {
    await request('/api/auth/logout', { method: 'POST', requestOrigin: base });
    await request('/api/auth/logout', { cookie: admin.cookie, method: 'POST', requestOrigin: 'https://evil.example', status: 403 });
    await request('/api/activities', { method: 'POST', body: eventBody(), status: 401 });
    await request('/api/participants', { status: 401 });
    await request('/api/participants', { cookie: member.cookie, status: 403 });
    const participants = (await request('/api/participants', { cookie: coordinator.cookie })).body;
    assert.equal(participants.length, 30);
    assert.deepEqual(Object.keys(participants[0]).sort(), ['division', 'id', 'name', 'programIds']);
    await request('/api/users', { cookie: chair.cookie, status: 403 });
    await request('/api/audit', { cookie: chair.cookie, status: 403 });
  });
  await t.test('activity validation, BPH and contextual coordinator management', async () => {
    await postEvent(member, {}, 403);
    await postEvent(coordinator, { type: 'proker', programId: 3 }, 403);
    const ownProgram = await postEvent(coordinator, { type: 'proker', programId: 2, targetType: 'program', targetIds: [2] });
    assert.equal(ownProgram.canManage, true);
    await request(`/api/activities/${ownProgram.id}`, { cookie: coordinator.cookie, method: 'PATCH', body: { programId: 3 }, status: 403 });
    await postEvent(chair, { endsAt: new Date(Date.now() - 7200000).toISOString() }, 400);
    await postEvent(chair, { targetType: 'members', targetIds: [999999] }, 400);
    await postEvent(chair, { startsAt: '2026-01-01T12:00' }, 400);
    event = await postEvent(chair);
    assert.equal(event.creatorId, chair.user.id);
    const edited = await request(`/api/activities/${event.id}`, { cookie: treasurer.cookie, method: 'PATCH', body: { notes: 'Notulensi pengujian' } });
    assert.equal(edited.body.creatorId, chair.user.id);
    assert.equal(edited.body.notes, 'Notulensi pengujian');
  });
  await t.test('activity notifications are private, persistent and readable', async () => {
    const memberFeed = (await request('/api/notifications', { cookie: member.cookie })).body;
    const memberNotice = memberFeed.items.find(item => item.activityId === event.id);
    assert.ok(memberNotice);
    assert.equal(memberNotice.type, 'activity.created');
    assert.equal(memberNotice.message, event.title);
    assert.equal(memberNotice.readAt, null);
    assert.ok(memberFeed.unreadCount >= 1);

    const otherFeed = (await request('/api/notifications', { cookie: other.cookie })).body;
    assert.ok(otherFeed.items.some(item => item.activityId === event.id));
    await request(`/api/notifications/${memberNotice.id}/read`, { cookie: other.cookie, method: 'POST', status: 404 });
    await request(`/api/notifications/${memberNotice.id}/read`, { cookie: member.cookie, method: 'POST' });
    const readFeed = (await request('/api/notifications', { cookie: member.cookie })).body;
    assert.ok(readFeed.items.find(item => item.id === memberNotice.id).readAt);

    const readAll = (await request('/api/notifications/read-all', { cookie: member.cookie, method: 'POST' })).body;
    assert.equal(readAll.ok, true);
    assert.equal((await request('/api/notifications', { cookie: member.cookie })).body.unreadCount, 0);
  });
  await t.test('division targeting supports BPH and coordinators per program', async () => {
    const bphEvent = await postEvent(chair, { targetType: 'division', targetIds: ['__bph__'] });
    assert.equal((await request(`/api/activities/${bphEvent.id}`, { cookie: chair.cookie })).body.eligible, true);
    assert.equal((await request(`/api/activities/${bphEvent.id}`, { cookie: treasurer.cookie })).body.eligible, true);
    assert.equal((await request(`/api/activities/${bphEvent.id}`, { cookie: member.cookie })).body.eligible, false);
    const bphNotice = (await request('/api/notifications', { cookie: chair.cookie })).body.items;
    assert.ok(bphNotice.some(item => item.activityId === bphEvent.id));
    assert.ok(!(await request('/api/notifications', { cookie: member.cookie })).body.items.some(item => item.activityId === bphEvent.id));

    const coordinatorEvent = await postEvent(chair, { targetType: 'division', targetIds: ['__coordinator_program__:2'] });
    assert.equal((await request(`/api/activities/${coordinatorEvent.id}`, { cookie: coordinator.cookie })).body.eligible, true);
    assert.equal((await request(`/api/activities/${coordinatorEvent.id}`, { cookie: chair.cookie })).body.eligible, false);
    assert.equal((await request(`/api/activities/${coordinatorEvent.id}`, { cookie: member.cookie })).body.eligible, false);
    assert.ok((await request('/api/notifications', { cookie: coordinator.cookie })).body.items.some(item => item.activityId === coordinatorEvent.id));
    assert.ok(!(await request('/api/notifications', { cookie: member.cookie })).body.items.some(item => item.activityId === coordinatorEvent.id));
    await request(`/api/activities/${coordinatorEvent.id}/attendance`, { cookie: member.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Bukan koordinator' }), status: 403 });
    await request(`/api/activities/${coordinatorEvent.id}/attendance`, { cookie: coordinator.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji target koordinator' }), status: 201 });
    await postEvent(chair, { targetType: 'division', targetIds: ['__coordinator_program__:999'] }, 400);
    await postEvent(chair, { targetType: 'division', targetIds: ['__unknown_group__'] }, 400);
  });
  await t.test('photo signature/size, absence reason validation and duplicate protection', async () => {
    const url = `/api/activities/${event.id}/attendance`;
    await request(url, { cookie: member.cookie, method: 'POST', body: form({ kind: 'hadir' }), status: 400 });
    await request(url, { cookie: member.cookie, method: 'POST', body: form({ kind: 'izin', reason: '' }), status: 400 });
    await request(url, { cookie: member.cookie, method: 'POST', body: form({ kind: 'hadir' }, [['photo', Buffer.from('<script>alert(1)</script>'), 'fake.png']]), status: 400 });
    const huge = Buffer.alloc(5 * 1024 * 1024 + 1); png.copy(huge);
    await request(url, { cookie: member.cookie, method: 'POST', body: form({ kind: 'hadir' }, [['photo', huge]]), status: 413 });
    record = (await request(url, { cookie: member.cookie, method: 'POST', body: form({ kind: 'hadir' }, [['photo', png]]), status: 201 })).body;
    assert.equal(record.status, 'pending'); assert.equal(record.kind, 'hadir'); assert.ok(record.photoId);
    await request(url, { cookie: member.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji' }), status: 409 });
  });
  await t.test('cross-user evidence and attendance privacy; BPH inspect but not review', async () => {
    await request(`/api/files/${record.photoId}`, { status: 401 });
    await request(`/api/files/${record.photoId}`, { cookie: other.cookie, status: 403 });
    const evidence = await request(`/api/files/${record.photoId}`, { cookie: member.cookie, raw: true });
    assert.deepEqual(Buffer.from(await evidence.arrayBuffer()), png);
    await request(`/api/files/${record.photoId}`, { cookie: treasurer.cookie, raw: true });
    assert.equal((await request(`/api/activities/${event.id}/attendance`, { cookie: other.cookie })).body.length, 0);
    assert.equal((await request(`/api/activities/${event.id}/attendance`, { cookie: member.cookie })).body.length, 1);
    assert.equal((await request(`/api/activities/${event.id}/attendance`, { cookie: treasurer.cookie })).body.length, 1);
    await request(`/api/activities/${event.id}`, { status: 401 });
    const privateDetail = (await request(`/api/activities/${event.id}`, { cookie: other.cookie })).body;
    assert.ok('myAttendance' in privateDetail); assert.ok(!('attendance' in privateDetail));
    await request(`/api/attendance/${record.id}/review`, { cookie: treasurer.cookie, method: 'PATCH', body: { status: 'approved' }, status: 403 });
    await request(`/api/attendance/${record.id}/review`, { cookie: other.cookie, method: 'PATCH', body: { status: 'approved' }, status: 403 });
  });
  await t.test('rejection reasons, resubmission removes old evidence, review distinct from kind', async () => {
    const url = `/api/attendance/${record.id}/review`;
    await request(url, { cookie: chair.cookie, method: 'PATCH', body: { status: 'rejected' }, status: 400 });
    await request(url, { cookie: chair.cookie, method: 'PATCH', body: { status: 'rejected', reason: 'Bukti perlu diperbaiki' } });
    const oldPhotoId = record.photoId;
    record = (await request(`/api/activities/${event.id}/attendance`, { cookie: member.cookie, method: 'POST', body: form({ kind: 'sakit', reason: 'Alasan pribadi pengujian' }), status: 201 })).body;
    assert.equal(record.photoId, null); assert.equal(record.reviewerName, null); assert.equal(record.status, 'pending');
    await request(`/api/files/${oldPhotoId}`, { cookie: member.cookie, status: 404 });
    const approved = (await request(url, { cookie: chair.cookie, method: 'PATCH', body: { status: 'approved' } })).body;
    assert.equal(approved.kind, 'sakit'); assert.equal(approved.status, 'approved');
    await request(url, { cookie: chair.cookie, method: 'PATCH', body: { status: 'approved' }, status: 409 });
    const mine = (await request('/api/attendance/mine', { cookie: member.cookie })).body;
    assert.equal(mine[0].activityTitle, event.title);
  });
  await t.test('creator auto-approved on own attendance; self review still guarded for others', async () => {
    const own = (await request(`/api/activities/${event.id}/attendance`, { cookie: chair.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji pribadi' }), status: 201 })).body;
    // Pembuat kegiatan (chair) otomatis disetujui atas kehadirannya sendiri, tanpa langkah review manual.
    assert.equal(own.status, 'approved');
    assert.equal(own.reviewerId, chair.user.id);
    assert.equal(own.reviewerName, chair.user.name);
    assert.ok(own.reviewedAt);
    // Karena chair bukan superadmin, larangan self-review umum tetap berlaku jika dicoba manual
    // (walau di sini tidak relevan lagi karena statusnya sudah approved otomatis).
    await request(`/api/attendance/${own.id}/review`, { cookie: chair.cookie, method: 'PATCH', body: { status: 'approved' }, status: 403 });
    const superOwn = (await request(`/api/activities/${event.id}/attendance`, { cookie: admin.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji admin' }), status: 201 })).body;
    // Superadmin bukan pembuat kegiatan ini, sehingga tetap pending dan tunduk pada larangan self-review biasa.
    assert.equal(superOwn.status, 'pending');
    await request(`/api/attendance/${superOwn.id}/review`, { cookie: admin.cookie, method: 'PATCH', body: { status: 'approved' }, status: 400 });
    await request(`/api/attendance/${superOwn.id}/review`, { cookie: admin.cookie, method: 'PATCH', body: { status: 'approved', reason: 'Verifikasi manual pengujian' } });
    const logs = (await request('/api/audit', { cookie: admin.cookie })).body;
    assert.ok(logs.some(log => log.action === 'attendance.review.override' && log.details.reason === 'Verifikasi manual pengujian'));
    assert.ok(logs.some(log => log.action === 'attendance.submit' && log.details.autoApproved === true));
  });
  await t.test('BPH aggregate attendance summary, filters and real Excel export', async () => {
    await request('/api/attendance/summary', { cookie: member.cookie, status: 403 });
    await request('/api/export/attendance-summary', { cookie: member.cookie, status: 403 });
    const completed = await postEvent(chair, {
      title: 'Kegiatan selesai dengan status sakit',
      startsAt: new Date(Date.now() - 2 * 3600000).toISOString(),
      endsAt: new Date(Date.now() - 3600000).toISOString(),
    });
    const approvedSick = (await request(`/api/activities/${completed.id}/attendance`, {
      cookie: member.cookie,
      method: 'POST',
      body: form({ kind: 'sakit', reason: 'Sakit untuk pengujian rekap' }),
      status: 201,
    })).body;
    await request(`/api/attendance/${approvedSick.id}/review`, { cookie: chair.cookie, method: 'PATCH', body: { status: 'approved' } });
    const stale = await postEvent(chair, {
      title: 'Kegiatan lampau untuk rekap',
      startsAt: new Date(Date.now() - 72 * 3600000).toISOString(),
      endsAt: new Date(Date.now() - 60 * 3600000).toISOString(),
    });
    const report = (await request('/api/attendance/summary', { cookie: chair.cookie })).body;
    assert.equal(report.summary.memberCount, 30);
    const memberRow = report.members.find(row => row.id === member.user.id);
    assert.ok(memberRow.counts.sakit >= 1);
    assert.ok(memberRow.counts.alpa >= 1);
    assert.ok(memberRow.history.some(item => item.activityId === stale.id && item.status === 'alpa'));
    assert.ok(memberRow.attendanceRate >= 0 && memberRow.attendanceRate <= 100);
    const filtered = (await request(`/api/attendance/summary?search=${encodeURIComponent(member.user.username)}&type=rapat&division=${encodeURIComponent(member.user.division)}`, { cookie: chair.cookie })).body;
    assert.equal(filtered.members.length, 1);
    assert.equal(filtered.members[0].id, member.user.id);
    await request('/api/attendance/summary?from=2026-02-31', { cookie: chair.cookie, status: 400 });
    await request('/api/attendance/summary?from=2026-11-02&to=2026-11-01', { cookie: chair.cookie, status: 400 });

    const excel = await request(`/api/export/attendance-summary?search=${encodeURIComponent(member.user.username)}`, { cookie: chair.cookie, raw: true });
    assert.match(excel.headers.get('content-type'), /spreadsheetml/);
    const bytes = Buffer.from(await excel.arrayBuffer());
    assert.equal(bytes.subarray(0, 2).toString(), 'PK');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes);
    const sheet = workbook.worksheets[0];
    assert.equal(sheet.getCell('B1').value, 'Nama');
    assert.equal(sheet.getCell('B2').value, member.user.name);
    assert.equal(sheet.rowCount, 2);
  });
  await t.test('coordinator attendance summary and export are restricted to managed program members', async () => {
    const participants = (await request('/api/participants', { cookie: coordinator.cookie })).body;
    const managedIds = new Set(coordinator.user.coordinatorProgramIds);
    const expectedMembers = participants.filter(person => person.programIds.some(id => managedIds.has(id)));
    const expectedIds = expectedMembers.map(person => person.id).sort((a, b) => a - b);
    const report = (await request('/api/attendance/summary', { cookie: coordinator.cookie })).body;
    assert.equal(report.scope.restricted, true);
    assert.deepEqual(report.scope.programs.map(program => program.id).sort((a, b) => a - b), [...managedIds].sort((a, b) => a - b));
    assert.deepEqual(report.members.map(person => person.id).sort((a, b) => a - b), expectedIds);
    assert.equal(report.summary.memberCount, expectedMembers.length);
    assert.ok(report.summary.memberCount < 30);
    const filtered = (await request('/api/attendance/summary?type=rapat&from=2020-01-01&to=2099-12-31', { cookie: coordinator.cookie })).body;
    assert.deepEqual(filtered.members.map(person => person.id).sort((a, b) => a - b), expectedIds);
    assert.ok(filtered.members.every(person => person.history.every(item => item.type === 'rapat')));
    const response = await request('/api/export/attendance-summary?type=rapat&from=2020-01-01&to=2099-12-31', { cookie: coordinator.cookie, raw: true });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(await response.arrayBuffer()));
    const sheet = workbook.worksheets[0];
    assert.equal(sheet.rowCount, expectedMembers.length + 1);
    const exportedNames = sheet.getRows(2, expectedMembers.length).map(row => row.getCell(2).value).sort();
    assert.deepEqual(exportedNames, expectedMembers.map(person => person.name).sort());
  });
  await t.test('eligibility independent from management, start/deadline and late override', async () => {
    const targeted = await postEvent(chair, { targetType: 'members', targetIds: [member.user.id] });
    assert.ok((await request('/api/notifications', { cookie: member.cookie })).body.items.some(item => item.activityId === targeted.id));
    assert.ok(!(await request('/api/notifications', { cookie: other.cookie })).body.items.some(item => item.activityId === targeted.id));
    const url = `/api/activities/${targeted.id}/attendance`;
    await request(url, { cookie: chair.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji' }), status: 403 });
    await request(url, { cookie: admin.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji', overrideUserId: other.user.id, overrideReason: 'Uji' }), status: 403 });
    // Activities require login now (no anonymous viewer); member targetIds are only exposed to authenticated members.
    await request(`/api/activities/${targeted.id}`, { status: 401 });
    assert.deepEqual((await request(`/api/activities/${targeted.id}`, { cookie: admin.cookie })).body.targetIds, [member.user.id]);
    const future = await postEvent(chair, { startsAt: new Date(Date.now() + 3600000).toISOString(), endsAt: new Date(Date.now() + 7200000).toISOString() });
    await request(`/api/activities/${future.id}/attendance`, { cookie: member.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji' }), status: 400 });
    const late = await postEvent(chair, { startsAt: new Date(Date.now() - 80 * 3600000).toISOString(), endsAt: new Date(Date.now() - 72 * 3600000).toISOString() });
    const lateUrl = `/api/activities/${late.id}/attendance`;
    await request(lateUrl, { cookie: member.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji' }), status: 400 });
    await request(lateUrl, { cookie: chair.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji', overrideUserId: member.user.id, overrideReason: 'Uji' }), status: 403 });
    await request(lateUrl, { cookie: admin.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji', overrideUserId: member.user.id }), status: 400 });
    const overridden = (await request(lateUrl, { cookie: admin.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji', overrideUserId: member.user.id, overrideReason: 'Kendala akses terdokumentasi' }), status: 201 })).body;
    assert.equal(overridden.userId, member.user.id); assert.equal(overridden.status, 'pending');
  });
  await t.test('coordinator creator review/report access is contextual, not program-wide evidence access', async () => {
    const owned = await postEvent(coordinator, { type: 'proker', programId: 2, targetType: 'program', targetIds: [2] });
    const attendance = (await request(`/api/activities/${owned.id}/attendance`, { cookie: member.cookie, method: 'POST', body: form({ kind: 'hadir' }, [['photo', png]]), status: 201 })).body;
    await request(`/api/files/${attendance.photoId}`, { cookie: coordinator.cookie, raw: true });
    await request(`/api/attendance/${attendance.id}/review`, { cookie: coordinator.cookie, method: 'PATCH', body: { status: 'approved' } });
    const response = await request(`/api/export/attendance?format=xlsx&activityId=${owned.id}`, { cookie: coordinator.cookie, raw: true });
    const workbook = new ExcelJS.Workbook(); await workbook.xlsx.load(Buffer.from(await response.arrayBuffer()));
    assert.equal(workbook.worksheets[0].rowCount, 16);
    // Koordinator (pembuat `owned`) bisa melihat siapa saja peserta program yang belum
    // mengirim absensi sama sekali, bukan hanya yang sudah mengirim.
    const ownedDetail = (await request(`/api/activities/${owned.id}`, { cookie: coordinator.cookie })).body;
    assert.ok(Array.isArray(ownedDetail.notSubmitted));
    assert.ok(!ownedDetail.notSubmitted.some(p => p.id === member.user.id), 'member sudah mengirim, tidak boleh muncul di notSubmitted');
    assert.ok(ownedDetail.notSubmitted.length > 0, 'masih ada peserta program 2 lain yang belum mengirim');
    // Peserta biasa (bukan pengelola) tidak mendapat daftar ini sama sekali.
    const memberDetail = (await request(`/api/activities/${owned.id}`, { cookie: member.cookie })).body;
    assert.equal(memberDetail.notSubmitted, undefined);
    const notOwned = await postEvent(chair, { type: 'proker', programId: 2, targetType: 'program', targetIds: [2] });
    const privateAttendance = (await request(`/api/activities/${notOwned.id}/attendance`, { cookie: member.cookie, method: 'POST', body: form({ kind: 'hadir' }, [['photo', png]]), status: 201 })).body;
    await request(`/api/files/${privateAttendance.photoId}`, { cookie: coordinator.cookie, status: 403 });
    await request(`/api/attendance/${privateAttendance.id}/review`, { cookie: coordinator.cookie, method: 'PATCH', body: { status: 'approved' }, status: 403 });
    await request(`/api/export/attendance?format=xlsx&activityId=${notOwned.id}&userId=${member.user.id}`, { cookie: coordinator.cookie, status: 403 });
    assert.equal((await request(`/api/activities/${notOwned.id}/attendance`, { cookie: coordinator.cookie })).body.length, 0);
    await request(`/api/activities/${owned.id}/attendance`, { cookie: other.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Tidak terdaftar program 2' }), status: 403 });
    const division = await postEvent(chair, { targetType: 'division', targetIds: ['Divisi Logistik'] });
    await request(`/api/activities/${division.id}/attendance`, { cookie: member.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji divisi' }), status: 403 });
    await request(`/api/activities/${division.id}/attendance`, { cookie: admin.cookie, method: 'POST', body: form({ kind: 'izin', reason: 'Uji divisi' }), status: 201 });
  });
  await t.test('5 MiB inclusive limit, multiple-photo rejection and hostile malformed requests', async () => {
    const a = await postEvent(chair);
    const exact = Buffer.alloc(5 * 1024 * 1024); png.copy(exact);
    await request(`/api/activities/${a.id}/attendance`, { cookie: member.cookie, method: 'POST', body: form({ kind: 'hadir' }, [['photo', png], ['photo', png]]), status: 400 });
    const attendance = (await request(`/api/activities/${a.id}/attendance`, { cookie: member.cookie, method: 'POST', body: form({ kind: 'hadir' }, [['photo', exact]]), status: 201 })).body;
    const downloaded = await request(`/api/files/${attendance.photoId}`, { cookie: member.cookie, raw: true });
    assert.equal((await downloaded.arrayBuffer()).byteLength, exact.length);
    await request('/api/auth/login', { method: 'POST', status: 400 });
    await request('/api/activities/not-an-id', { cookie: admin.cookie, status: 400 });
    await request('/api/activities/999999', { cookie: admin.cookie, status: 404 });
    await postEvent(chair, { targetType: 'program', targetIds: [null] }, 400);
    const blocked = await fetch(base + '/api/auth/logout', { method: 'POST', headers: { Cookie: admin.cookie, 'Sec-Fetch-Site': 'cross-site' } });
    assert.equal(blocked.status, 403);
    const malformed = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: '{' });
    assert.equal(malformed.status, 400); assert.equal(typeof (await malformed.json()).error, 'string');
  });
  await t.test('finance restrictions, safe integers, dates, file signatures and total receipt limit', async () => {
    const fields = { type: 'income', amount: 100000, title: 'Dana uji', category: 'Pengujian', date: '2026-11-05', programId: 2, notes: '' };
    await request('/api/finance', { cookie: member.cookie, method: 'POST', body: form(fields), status: 403 });
    await request('/api/finance', { cookie: chair.cookie, method: 'POST', body: form(fields), status: 403 });
    for (const amount of ['1.2', '-1', '9007199254740992', 'Infinity', '1e3', '']) await request('/api/finance', { cookie: treasurer.cookie, method: 'POST', body: form({ ...fields, amount }), status: 400 });
    await request('/api/finance', { cookie: treasurer.cookie, method: 'POST', body: form({ ...fields, date: '2026-02-30' }), status: 400 });
    await request('/api/finance', { cookie: treasurer.cookie, method: 'POST', body: form(fields, [['receipts', Buffer.from('invalid'), 'test.pdf']]), status: 400 });
    finance = (await request('/api/finance', { cookie: treasurer.cookie, method: 'POST', body: form(fields, [['receipts', png], ['receipts', pdf, 'bukti.pdf'], ['receipts', png, 'dua.png']]), status: 201 })).body;
    assert.equal(finance.files.length, 3);
    assert.deepEqual(finance.files.map(file => file.mime), ['image/png', 'application/pdf', 'image/png']);
    await request(`/api/finance/${finance.id}`, { cookie: treasurer.cookie, method: 'PATCH', body: form({ title: 'Uji ubah' }, [['receipts', png]]), status: 400 });
    await request(`/api/finance/${finance.id}`, { cookie: treasurer.cookie, method: 'PATCH', body: form({ removeFileIds: [999999] }), status: 400 });
    await request('/api/finance', { cookie: treasurer.cookie, method: 'POST', body: form(fields, Array.from({ length: 4 }, () => ['receipts', png])), status: 400 });
    const huge = Buffer.alloc(20 * 1024 * 1024 + 1); png.copy(huge);
    await request('/api/finance', { cookie: treasurer.cookie, method: 'POST', body: form(fields, [['receipts', huge]]), status: 413 });
  });
  await t.test('finance public-to-authenticated receipts, preserved attachments, audited edits and totals', async () => {
    const fileId = finance.files[0].id;
    await request(`/api/files/${fileId}`, { status: 401 });
    await request(`/api/files/${fileId}`, { cookie: other.cookie, raw: true });
    const first = (await request(`/api/finance/${finance.id}`, { cookie: treasurer.cookie, method: 'PATCH', body: form({ notes: 'Catatan baru' }) })).body;
    assert.equal(first.files.length, 3); assert.ok(first.updatedAt > finance.updatedAt);
    const second = (await request(`/api/finance/${finance.id}`, { cookie: treasurer.cookie, method: 'PATCH', body: form({ removeFileIds: [fileId] }) })).body;
    assert.equal(second.files.length, 2);
    await request(`/api/files/${fileId}`, { cookie: member.cookie, status: 404 });
    await request('/api/finance', { cookie: admin.cookie, method: 'POST', body: form({ type: 'expense', amount: 25000, title: 'Biaya uji', category: 'Pengujian', date: '2026-11-05', programId: 3 }), status: 201 });
    const summary = (await request('/api/finance', { cookie: member.cookie })).body;
    assert.equal(summary.income, 100000); assert.equal(summary.expense, 25000); assert.equal(summary.balance, 75000); assert.equal(summary.canManage, false);
    await request('/api/finance/audit', { cookie: member.cookie, status: 403 });
    const logs = (await request('/api/finance/audit', { cookie: chair.cookie })).body;
    assert.ok(logs.some(log => log.action === 'finance.update' && log.details.before && log.details.after));
  });
  await t.test('finance soft delete, restore and hard delete preserve totals, ACL and audit', async () => {
    const disposable = (await request('/api/finance', { cookie: treasurer.cookie, method: 'POST', body: form({ type: 'income', amount: 1234, title: 'Transaksi untuk dihapus', category: 'Pengujian', date: '2026-11-06', programId: 2 }, [['receipts', png, 'hapus.png']]), status: 201 })).body;
    const receiptId = disposable.files[0].id;
    await request(`/api/finance/${disposable.id}`, { cookie: member.cookie, method: 'DELETE', status: 403 });
    await request(`/api/finance/${disposable.id}/permanent`, { cookie: treasurer.cookie, method: 'DELETE', status: 409 });
    await request(`/api/finance/${disposable.id}`, { cookie: treasurer.cookie, method: 'DELETE' });
    await request(`/api/finance/${disposable.id}`, { cookie: treasurer.cookie, method: 'DELETE', status: 409 });
    await request(`/api/finance/${disposable.id}`, { cookie: treasurer.cookie, method: 'PATCH', body: form({ title: 'Tidak boleh diubah' }), status: 404 });
    await request(`/api/files/${receiptId}`, { cookie: member.cookie, status: 404 });
    const afterDelete = (await request('/api/finance', { cookie: member.cookie })).body;
    assert.equal(afterDelete.balance, 75000);
    assert.ok(!afterDelete.transactions.some(t => t.id === disposable.id));
    assert.ok(!('deletedTransactions' in afterDelete));
    const managerView = (await request('/api/finance', { cookie: treasurer.cookie })).body;
    assert.ok(managerView.deletedTransactions.some(t => t.id === disposable.id));
    await request(`/api/finance/${disposable.id}/restore`, { cookie: treasurer.cookie, method: 'POST' });
    const restored = (await request('/api/finance', { cookie: treasurer.cookie })).body;
    assert.ok(restored.transactions.some(t => t.id === disposable.id));
    assert.equal(restored.balance, 76234);
    await request(`/api/files/${receiptId}`, { cookie: member.cookie, raw: true });
    await request(`/api/finance/${disposable.id}`, { cookie: treasurer.cookie, method: 'DELETE' });
    await request(`/api/finance/${disposable.id}/permanent`, { cookie: treasurer.cookie, method: 'DELETE' });
    await request(`/api/files/${receiptId}`, { cookie: member.cookie, status: 404 });
    await request(`/api/finance/${disposable.id}/restore`, { cookie: treasurer.cookie, method: 'POST', status: 404 });
    const finalView = (await request('/api/finance', { cookie: treasurer.cookie })).body;
    assert.ok(!finalView.deletedTransactions.some(t => t.id === disposable.id));
    assert.equal(finalView.balance, 75000);
    const logs = (await request('/api/finance/audit', { cookie: chair.cookie })).body;
    for (const action of ['finance.soft_delete', 'finance.restore', 'finance.hard_delete']) assert.ok(logs.some(log => log.action === action && log.entityId === disposable.id));
  });
  await t.test('real Excel/PDF exports, not-submitted participants, pending not counted hadir and report ACL', async () => {
    await request(`/api/export/attendance?format=xlsx&userId=${other.user.id}`, { cookie: member.cookie, status: 403 });
    await request('/api/export/attendance?format=csv', { cookie: member.cookie, status: 400 });
    const response = await request(`/api/export/attendance?format=xlsx&activityId=${event.id}`, { cookie: chair.cookie, raw: true });
    assert.match(response.headers.get('content-disposition'), /attachment.*\.xlsx/);
    const workbook = new ExcelJS.Workbook(); await workbook.xlsx.load(Buffer.from(await response.arrayBuffer()));
    const sheet = workbook.worksheets[0]; assert.equal(sheet.rowCount, 31);
    assert.equal(sheet.getRow(1).getCell(7).value, 'Dikirim (WIB)');
    assert.equal(sheet.getRow(1).getCell(8).value, 'Ditinjau (WIB)');
    const submittedCells = sheet.getRows(2, 30).map(row => row.values[7]).filter(Boolean);
    assert.ok(submittedCells.length && submittedCells.every(v => /WIB$/.test(v) && !/\dZ$/.test(v)), 'export timestamps must be WIB, not raw UTC');
    const rows = sheet.getRows(2, 30).map(row => row.values);
    assert.ok(rows.some(row => row[4] === 'belum mengisi'));
    // Chair adalah pembuat `event`, jadi kiriman kehadirannya sendiri otomatis disetujui.
    const pending = rows.find(row => row[2] === chair.user.name); assert.equal(pending[4], 'approved'); assert.equal(pending[5], 'izin');
    const mineResponse = await request(`/api/export/attendance?format=xlsx&activityId=${event.id}`, { cookie: member.cookie, raw: true });
    const mineBook = new ExcelJS.Workbook(); await mineBook.xlsx.load(Buffer.from(await mineResponse.arrayBuffer()));
    assert.equal(mineBook.worksheets[0].rowCount, 2); assert.equal(mineBook.worksheets[0].getRow(2).getCell(2).value, member.user.name);
    const financeResponse = await request('/api/export/finance?format=xlsx&programId=2', { cookie: member.cookie, raw: true });
    const budget = new ExcelJS.Workbook(); await budget.xlsx.load(Buffer.from(await financeResponse.arrayBuffer()));
    assert.equal(budget.worksheets[0].rowCount, 2); assert.equal(budget.worksheets[0].getRow(2).getCell(5).value, 100000);
    for (const route of ['/api/export/finance?format=pdf', `/api/export/attendance?format=pdf&activityId=${event.id}`]) {
      const pdfResponse = await request(route, { cookie: member.cookie, raw: true });
      const content = Buffer.from(await pdfResponse.arrayBuffer()); assert.equal(content.subarray(0, 5).toString(), '%PDF-'); assert.ok(content.length > 1000);
    }
  });
  await t.test('coordinator/BPH/creator can mark attendance directly without photo or separate review', async () => {
    const prokerEvent = await postEvent(chair, { type: 'proker', programId: 2, targetType: 'program', targetIds: [2] });
    // Member (bukan koordinator/BPH/creator) tidak boleh menandai.
    await request(`/api/activities/${prokerEvent.id}/attendance/mark`, { cookie: member.cookie, method: 'POST', body: { userId: member.user.id, kind: 'hadir' }, status: 403 });
    // Koordinator program 2 (chiko.oriza, bukan BPH/creator) boleh menandai anggota program 2.
    const marked = (await request(`/api/activities/${prokerEvent.id}/attendance/mark`, { cookie: coordinator.cookie, method: 'POST', body: { userId: member.user.id, kind: 'hadir' }, status: 201 })).body;
    assert.equal(marked.status, 'approved'); assert.equal(marked.kind, 'hadir'); assert.equal(marked.photoId, null);
    assert.equal(marked.reviewerId, coordinator.user.id); assert.equal(marked.reviewedAt !== null, true);
    // Sudah ada catatan: menandai ulang ditolak (409), termasuk oleh koordinator sendiri.
    await request(`/api/activities/${prokerEvent.id}/attendance/mark`, { cookie: coordinator.cookie, method: 'POST', body: { userId: member.user.id, kind: 'izin' }, status: 409 });
    // Peserta di luar target program tidak eligible: ditolak 403.
    await request(`/api/activities/${prokerEvent.id}/attendance/mark`, { cookie: coordinator.cookie, method: 'POST', body: { userId: other.user.id, kind: 'hadir' }, status: 403 });
    // BPH (bukan koordinator program 2, bukan creator) tetap boleh menandai — gating BPH/superadmin berlaku di semua kegiatan.
    const markedByBph = (await request(`/api/activities/${prokerEvent.id}/attendance/mark`, { cookie: treasurer.cookie, method: 'POST', body: { userId: coordinator.user.id, kind: 'sakit' }, status: 201 })).body;
    assert.equal(markedByBph.status, 'approved'); assert.equal(markedByBph.kind, 'sakit');
    // notSubmitted dan canMark terlihat konsisten bagi koordinator yang mengelola.
    const detail = (await request(`/api/activities/${prokerEvent.id}`, { cookie: coordinator.cookie })).body;
    assert.equal(detail.canMark, true);
    assert.ok(!detail.notSubmitted.some(p => p.id === member.user.id || p.id === coordinator.user.id));
    // Tandai semua Hadir untuk sisa peserta yang belum mengisi.
    const remainingBefore = detail.notSubmitted.length;
    assert.ok(remainingBefore > 0);
    const markAllResult = (await request(`/api/activities/${prokerEvent.id}/attendance/mark-all`, { cookie: coordinator.cookie, method: 'POST', body: { kind: 'hadir' }, status: 201 })).body;
    assert.equal(markAllResult.marked, remainingBefore);
    assert.ok(markAllResult.results.every(r => r.status === 'approved' && r.kind === 'hadir'));
    const afterAll = (await request(`/api/activities/${prokerEvent.id}`, { cookie: coordinator.cookie })).body;
    assert.deepEqual(afterAll.notSubmitted, []);
    // Mark-all tanpa sisa peserta ditolak 409 (tidak ada yang bisa ditandai).
    await request(`/api/activities/${prokerEvent.id}/attendance/mark-all`, { cookie: coordinator.cookie, method: 'POST', body: { kind: 'hadir' }, status: 409 });
  });
  await t.test('user creation, membership persistence, last-superadmin guard and password reset revocation', async () => {
    await request(`/api/users/${admin.user.id}`, { cookie: admin.cookie, method: 'PATCH', body: { active: false }, status: 400 });
    await request(`/api/users/${admin.user.id}`, { cookie: admin.cookie, method: 'PATCH', body: { role: 'member' }, status: 400 });
    const initial = randomBytes(20).toString('base64url');
    const created = (await request('/api/users', { cookie: admin.cookie, method: 'POST', body: { name: 'Pengguna Uji', username: 'isolated.test', password: initial, role: 'member', division: 'Divisi Acara', programIds: [2], coordinatorProgramIds: [2] }, status: 201 })).body;
    credentials.set(created.username, initial);
    assert.equal(created.mustChangePassword, true); assert.ok(!('password' in created));
    const programs = (await request('/api/programs')).body; assert.ok(programs.find(p => p.id === 2).members.includes('Pengguna Uji'));
    await request(`/api/users/${created.id}`, { cookie: admin.cookie, method: 'PATCH', body: { programIds: [3] }, status: 400 });
    const updated = (await request(`/api/users/${created.id}`, { cookie: admin.cookie, method: 'PATCH', body: { name: 'Pengguna Uji Diubah', programIds: [3], coordinatorProgramIds: [] } })).body;
    assert.deepEqual(updated.programIds, [3]);
    const testUser = await login(created.username);
    const reset = randomBytes(20).toString('base64url');
    await request(`/api/users/${created.id}/reset-password`, { cookie: admin.cookie, method: 'POST', body: { newPassword: reset } });
    await request('/api/auth/me', { cookie: testUser.cookie, status: 401 });
    credentials.set(created.username, reset); changed.delete(created.username);
    const resetUser = await login(created.username, false); assert.equal(resetUser.user.mustChangePassword, true);
    await request('/api/finance', { cookie: resetUser.cookie });
    await request('/api/activities', { cookie: resetUser.cookie, method: 'POST', body: eventBody(), status: 403 });
    await request(`/api/users/${created.id}`, { cookie: admin.cookie, method: 'PATCH', body: { active: false } });
    await request('/api/auth/me', { cookie: resetUser.cookie, status: 401 });
    await request('/api/auth/login', { method: 'POST', body: { username: created.username, password: reset }, status: 401 });
  });
  await t.test('password change revokes other sessions, logout invalidates current session', async () => {
    const another = await login('astama.naufal');
    const next = randomBytes(20).toString('base64url');
    await request('/api/auth/password', { cookie: member.cookie, method: 'POST', body: { currentPassword: credentials.get('astama.naufal'), newPassword: next } });
    credentials.set('astama.naufal', next);
    await request('/api/auth/me', { cookie: another.cookie, status: 401 });
    await request('/api/auth/me', { cookie: member.cookie });
    await request('/api/auth/logout', { cookie: another.cookie, method: 'POST' });
    await request('/api/auth/logout', { cookie: member.cookie, method: 'POST' });
    await request('/api/auth/me', { cookie: member.cookie, status: 401 });
  });
  await t.test('activity deletion: creator/superadmin only, attendance guard, cascade and audit', async () => {
    const freshChair = await login('antarest.erland');
    const freshMember = await login('astama.naufal');
    const freshCoordinator = await login('chiko.oriza');
    // Unauthenticated and ineligible members cannot delete.
    const chairEvent = await postEvent(freshChair);
    await request(`/api/activities/${chairEvent.id}`, { method: 'DELETE', status: 401 });
    await request(`/api/activities/${chairEvent.id}`, { cookie: freshMember.cookie, method: 'DELETE', status: 403 });
    // Creator deletes own activity with no attendance.
    await request(`/api/activities/${chairEvent.id}`, { cookie: freshChair.cookie, method: 'DELETE' });
    await request(`/api/activities/${chairEvent.id}`, { cookie: freshChair.cookie, status: 404 });
    assert.ok(!(await request('/api/notifications', { cookie: freshMember.cookie })).body.items.some(item => item.activityId === chairEvent.id));
    // Coordinator can delete own program activity; once it has attendance only superadmin may.
    const owned = await postEvent(freshCoordinator, { type: 'proker', programId: 2, targetType: 'program', targetIds: [2] });
    const attendance = (await request(`/api/activities/${owned.id}/attendance`, { cookie: freshMember.cookie, method: 'POST', body: form({ kind: 'hadir' }, [['photo', png]]), status: 201 })).body;
    await request(`/api/activities/${owned.id}`, { cookie: freshCoordinator.cookie, method: 'DELETE', status: 409 });
    await request(`/api/activities/${owned.id}`, { cookie: admin.cookie, method: 'DELETE' });
    // Cascade: activity gone, its attendance gone, and evidence file no longer downloadable.
    await request(`/api/activities/${owned.id}`, { cookie: admin.cookie, status: 404 });
    await request(`/api/activities/${owned.id}/attendance`, { cookie: admin.cookie, status: 404 });
    await request(`/api/files/${attendance.photoId}`, { cookie: admin.cookie, status: 404 });
    const log = (await request('/api/audit', { cookie: admin.cookie })).body;
    assert.ok(log.some(entry => entry.action === 'activity.delete' && entry.entityId === owned.id && entry.details.removedAttendance === 1));
  });
  await t.test('activity documentation: PDD/global and scoped upload access, outsiders read only, authorized deletion', async () => {
    const programCoordinator = await login('chiko.oriza');
    const programMember = await login('astama.naufal'); // anggota program 2
    const outsider = await login('maydhira.dyaniputri'); // bukan anggota program 2
    const pdd = await login('dinda.dea'); // PDD, bukan anggota program 2
    const docEvent = await postEvent(programCoordinator, { type: 'proker', programId: 2, targetType: 'program', targetIds: [2] });
    // Any member of the activity's program can add documentation.
    const added = (await request(`/api/activities/${docEvent.id}/documentation`, { cookie: programMember.cookie, method: 'POST', body: form({ caption: 'Foto program' }, [['photos', png], ['photos', png]]), status: 201 })).body;
    assert.equal(added.added, 2); assert.equal(added.documentation.length, 2);
    // Outsiders are read-only; BPH and superadmin keep global upload access.
    await request(`/api/activities/${docEvent.id}/documentation`, { cookie: outsider.cookie, method: 'POST', body: form({ caption: 'coba' }, [['photos', png]]), status: 403 });
    const pddAdded = (await request(`/api/activities/${docEvent.id}/documentation`, { cookie: pdd.cookie, method: 'POST', body: form({ caption: 'Dokumentasi lintas program oleh PDD' }, [['photos', png]]), status: 201 })).body;
    const pddDoc = pddAdded.documentation.find(doc => doc.uploaderId === pdd.user.id);
    assert.ok(pddDoc);
    await request(`/api/documentation/${pddDoc.id}`, { cookie: pdd.cookie, method: 'DELETE' });
    await request(`/api/activities/${docEvent.id}/documentation`, { cookie: chair.cookie, method: 'POST', body: form({}, [['photos', png]]), status: 201 });
    await request(`/api/activities/${docEvent.id}/documentation`, { cookie: admin.cookie, method: 'POST', body: form({}, [['photos', png]]), status: 201 });
    // Dokumentasi diteruskan ke Drive, jadi boleh berisi video singkat (bukan hanya foto).
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42', 'latin1'), Buffer.alloc(16)]);
    const videoAdded = (await request(`/api/activities/${docEvent.id}/documentation`, { cookie: chair.cookie, method: 'POST', body: form({}, [['photos', mp4, 'klip.mp4']]), status: 201 })).body;
    const videoDoc = videoAdded.documentation.find(d => d.mime === 'video/mp4');
    assert.ok(videoDoc, 'video MP4 harus diterima dan dideteksi mime-nya');
    await request(`/api/documentation/${videoDoc.id}`, { cookie: chair.cookie, method: 'DELETE' });
    // Folder kegiatan masih punya 4 foto lain, jadi TIDAK ikut terhapus hanya karena 1 video dihapus.
    assert.ok(drive.folders.has(`folder-${docEvent.id}`), 'folder tidak boleh terhapus kalau masih ada foto lain');
    // Any authenticated member sees documentation and can fetch files.
    const detail = (await request(`/api/activities/${docEvent.id}`, { cookie: outsider.cookie })).body;
    assert.equal(detail.documentation.length, 4);
    assert.ok(detail.documentation.every(d => d.id > 0 && d.uploaderName && d.mime === 'image/png'));
    await request(`/api/documentation/${detail.documentation[0].id}/file`, { cookie: outsider.cookie, raw: true });
    // Streaming harus dukung HTTP Range (wajib buat video bisa diputar di banyak browser mobile).
    const rangeResponse = await fetch(`${base}/api/documentation/${detail.documentation[0].id}/file`, { headers: { Cookie: outsider.cookie, Range: 'bytes=0-9' } });
    assert.equal(rangeResponse.status, 206);
    assert.equal(rangeResponse.headers.get('accept-ranges'), 'bytes');
    assert.ok(rangeResponse.headers.get('content-range'));
    const rangeBytes = Buffer.from(await rangeResponse.arrayBuffer());
    assert.equal(rangeBytes.length, 10);
    // Dokumentasi benar-benar diteruskan ke "Drive" (fake), bukan disimpan di tabel files.
    assert.equal(drive.files.size, 4);
    for (const file of drive.files.values()) assert.equal(file.activityId, docEvent.id);
    // Outsider cannot delete; uploader can delete own; coordinator/BPH/admin can moderate.
    const ownDoc = added.documentation[0];
    await request(`/api/documentation/${ownDoc.id}`, { cookie: outsider.cookie, method: 'DELETE', status: 403 });
    await request(`/api/documentation/${ownDoc.id}`, { cookie: programMember.cookie, method: 'DELETE' });
    let remaining = (await request(`/api/activities/${docEvent.id}`, { cookie: chair.cookie })).body.documentation;
    await request(`/api/documentation/${remaining[0].id}`, { cookie: programCoordinator.cookie, method: 'DELETE' });
    remaining = (await request(`/api/activities/${docEvent.id}`, { cookie: chair.cookie })).body.documentation;
    await request(`/api/documentation/${remaining[0].id}`, { cookie: chair.cookie, method: 'DELETE' });
    remaining = (await request(`/api/activities/${docEvent.id}`, { cookie: chair.cookie })).body.documentation;
    await request(`/api/documentation/${remaining[0].id}`, { cookie: admin.cookie, method: 'DELETE' });
    assert.equal((await request(`/api/activities/${docEvent.id}`, { cookie: chair.cookie })).body.documentation.length, 0);
    // Penghapusan dokumentasi juga menghapus file-nya dari Drive, bukan hanya metadata.
    assert.equal(drive.files.size, 0);
    // Folder kegiatan yang jadi kosong setelah foto terakhirnya dihapus juga ikut terhapus
    // (bukan ditinggal nganggur kosong di Drive).
    assert.ok(!drive.folders.has(`folder-${docEvent.id}`), 'folder kosong harus ikut terhapus');
    // PDD can also document activities without a program; ordinary members cannot.
    const generalEvent = await postEvent(chair);
    await request(`/api/activities/${generalEvent.id}/documentation`, { cookie: programMember.cookie, method: 'POST', body: form({}, [['photos', png]]), status: 403 });
    await request(`/api/activities/${generalEvent.id}/documentation`, { cookie: pdd.cookie, method: 'POST', body: form({}, [['photos', png]]), status: 201 });
    await request(`/api/activities/${generalEvent.id}/documentation`, { cookie: chair.cookie, method: 'POST', body: form({}, [['photos', png]]), status: 201 });
    // Upload 13 foto sekaligus (lebih dari limit lama 10) harus tetap lolos —
    // regresi untuk bug "Jumlah berkas atau field unggahan tidak valid".
    const manyEvent = await postEvent(chair);
    const many = (await request(`/api/activities/${manyEvent.id}/documentation`, { cookie: chair.cookie, method: 'POST', body: form({}, Array.from({ length: 13 }, (_, i) => ['photos', png, `foto-${i}.png`])), status: 201 })).body;
    assert.equal(many.added, 13);
    // Signature validation and permission flags follow the same scope.
    await request(`/api/activities/${docEvent.id}/documentation`, { cookie: programMember.cookie, method: 'POST', body: form({}, [['photos', Buffer.from('not-an-image')]]), status: 400 });
    assert.equal((await request(`/api/activities/${docEvent.id}`, { cookie: programMember.cookie })).body.canDocument, true);
    assert.equal((await request(`/api/activities/${docEvent.id}`, { cookie: programCoordinator.cookie })).body.canDocument, true);
    assert.equal((await request(`/api/activities/${docEvent.id}`, { cookie: outsider.cookie })).body.canDocument, false);
    assert.equal((await request(`/api/activities/${docEvent.id}`, { cookie: pdd.cookie })).body.canDocument, true);
    assert.equal((await request(`/api/activities/${docEvent.id}`, { cookie: chair.cookie })).body.canDocument, true);
    assert.equal((await request(`/api/activities/${generalEvent.id}`, { cookie: programMember.cookie })).body.canDocument, false);
    assert.equal((await request(`/api/activities/${generalEvent.id}`, { cookie: pdd.cookie })).body.canDocument, true);
  });
  await t.test('SQLite survives app recreation without reseeding credentials or data', async () => {
    const original = readFileSync(credentialPath);
    await new Promise(resolve => server.close(resolve)); app.locals.close();
    app = createApp({ dataDir, drive }); server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${server.address().port}`;
    assert.deepEqual(readFileSync(credentialPath), original);
    const persisted = (await request('/api/finance', { cookie: admin.cookie })).body; assert.equal(persisted.balance, 75000);
    assert.ok((await request('/api/activities', { cookie: admin.cookie })).body.some(a => a.id === event.id));
  });
  await t.test('IoT: device CRUD is BPH/superadmin only, token issued once, modes compute expected on/off state', async () => {
    const freshMember = await login('astama.naufal');
    await request('/api/iot/devices', { cookie: freshMember.cookie, status: 403 });
    const created = (await request('/api/iot/devices', { cookie: admin.cookie, method: 'POST', body: { name: 'Pompa Vertical Garden', location: 'Rooftop', mode: 'off' } })).body;
    assert.equal(typeof created.token, 'string');
    assert.ok(created.token.startsWith('dev_'));
    assert.equal(created.state, 'off');
    assert.equal(created.online, false);
    // Mode 'on' paksa menyala terus.
    const turnedOn = (await request(`/api/iot/devices/${created.id}`, { cookie: admin.cookie, method: 'PUT', body: { name: created.name, location: created.location, mode: 'on' } })).body;
    assert.equal(turnedOn.state, 'on');
    assert.equal(turnedOn.token, undefined); // token mentah tidak pernah dikembalikan lagi setelah dibuat.
    // Mode cycle: nyala 2 detik, mati 100 detik -- baru saja diset jadi fase harus "on".
    const cycling = (await request(`/api/iot/devices/${created.id}`, { cookie: admin.cookie, method: 'PUT', body: { name: created.name, location: created.location, mode: 'cycle', cycle: { onSeconds: 2, offSeconds: 100 } } })).body;
    assert.equal(cycling.state, 'on');
    await new Promise(resolve => setTimeout(resolve, 2200));
    const afterOnWindow = (await request('/api/iot/devices', { cookie: admin.cookie })).body.find(d => d.id === created.id);
    assert.equal(afterOnWindow.state, 'off');
    // Validasi input: durasi 0/negatif/non-integer ditolak.
    await request(`/api/iot/devices/${created.id}`, { cookie: admin.cookie, method: 'PUT', body: { name: created.name, location: created.location, mode: 'cycle', cycle: { onSeconds: 0, offSeconds: 10 } }, status: 400 });
    // Mode schedule: jadwal format salah ditolak; format benar diterima.
    await request(`/api/iot/devices/${created.id}`, { cookie: admin.cookie, method: 'PUT', body: { name: created.name, location: created.location, mode: 'schedule', schedule: { entries: [{ start: '25:00', end: '06:00' }] } }, status: 400 });
    const scheduled = (await request(`/api/iot/devices/${created.id}`, { cookie: admin.cookie, method: 'PUT', body: { name: created.name, location: created.location, mode: 'schedule', schedule: { entries: [{ start: '00:00', end: '23:59' }] } } })).body;
    assert.equal(scheduled.state, 'on'); // rentang hampir sepanjang hari pasti mencakup waktu sekarang.
  });
  await t.test('IoT: ESP32 device endpoints use X-Device-Token, never a login session', async () => {
    const freshMember = await login('astama.naufal');
    const created = (await request('/api/iot/devices', { cookie: admin.cookie, method: 'POST', body: { name: 'Pompa Uji Token', location: '', mode: 'on' } })).body;
    const bad = await fetch(`${base}/api/iot/command`, { headers: { 'X-Device-Token': 'token-salah' } });
    assert.equal(bad.status, 401);
    const good = await fetch(`${base}/api/iot/command`, { headers: { 'X-Device-Token': created.token } });
    assert.equal(good.status, 200);
    const payload = await good.json();
    assert.equal(payload.state, 'on');
    assert.equal(typeof payload.pollIntervalSeconds, 'number');
    // Device yang baru saja polling harus langsung terbaca online dari sisi admin.
    const afterPoll = (await request('/api/iot/devices', { cookie: admin.cookie })).body.find(d => d.id === created.id);
    assert.equal(afterPoll.online, true);
    // Report status aktual tersimpan sebagai event, bisa dilihat admin.
    const report = await fetch(`${base}/api/iot/report`, { method: 'POST', headers: { 'X-Device-Token': created.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ state: 'on' }) });
    assert.equal(report.status, 200);
    const events = (await request(`/api/iot/devices/${created.id}/events`, { cookie: admin.cookie })).body;
    assert.equal(events.length, 1);
    assert.equal(events[0].actualState, 'on');
    // Token lama tidak berlaku lagi setelah diregenerasi.
    const regenerated = (await request(`/api/iot/devices/${created.id}/regenerate-token`, { cookie: admin.cookie, method: 'POST' })).body;
    const staleToken = await fetch(`${base}/api/iot/command`, { headers: { 'X-Device-Token': created.token } });
    assert.equal(staleToken.status, 401);
    const freshToken = await fetch(`${base}/api/iot/command`, { headers: { 'X-Device-Token': regenerated.token } });
    assert.equal(freshToken.status, 200);
    // Hapus perangkat: member biasa tidak boleh, superadmin boleh.
    await request(`/api/iot/devices/${created.id}`, { cookie: freshMember.cookie, method: 'DELETE', status: 403 });
    await request(`/api/iot/devices/${created.id}`, { cookie: admin.cookie, method: 'DELETE' });
    await request('/api/iot/devices', { cookie: admin.cookie });
  });
  await t.test('IoT portal (vg.sulingkarya.site): host-gated login, role-scoped access, token view/regenerate', async () => {
    const IOT_HOST = 'vg.sulingkarya.site';
    // Admin membuat akun khusus portal IoT.
    const created = (await request('/api/users', { cookie: admin.cookie, method: 'POST', body: { name: 'Operator Vertical Garden', username: 'operator.vg', role: 'iot', password: 'KataSandiIot123' }, status: 201 })).body;
    assert.equal(created.role, 'iot');
    credentials.set('operator.vg', 'KataSandiIot123');
    // Akun role 'iot' TIDAK bisa login di host utama (sulingkarya.site).
    await request('/api/auth/login', { method: 'POST', body: { username: 'operator.vg', password: 'KataSandiIot123' }, status: 403 });
    // Akun biasa (admin) TIDAK bisa login di host portal IoT.
    await request('/api/auth/login', { method: 'POST', body: { username: 'azzam.syaiful', password: credentials.get('azzam.syaiful') }, host: IOT_HOST, status: 403 });
    // Akun 'iot' BISA login di host portal IoT.
    const iotLogin = await login('operator.vg', true, IOT_HOST);
    assert.equal(iotLogin.user.role, 'iot');
    const iotCookie = iotLogin.cookie;
    // Akun 'iot' bisa kelola perangkat IoT (sama kayak BPH/superadmin) -- buat device lalu lihat token.
    const device = (await request('/api/iot/devices', { cookie: iotCookie, host: IOT_HOST, method: 'POST', body: { name: 'Pompa Portal Uji', location: '', mode: 'off' } })).body;
    assert.equal(typeof device.token, 'string');
    const viewed = (await request(`/api/iot/devices/${device.id}/token`, { cookie: iotCookie, host: IOT_HOST })).body;
    assert.equal(viewed.token, device.token); // token tersimpan plaintext, bisa dilihat ulang tanpa regenerasi.
    const regenerated = (await request(`/api/iot/devices/${device.id}/regenerate-token`, { cookie: iotCookie, host: IOT_HOST, method: 'POST' })).body;
    assert.notEqual(regenerated.token, device.token);
    const viewedAfterRegen = (await request(`/api/iot/devices/${device.id}/token`, { cookie: iotCookie, host: IOT_HOST })).body;
    assert.equal(viewedAfterRegen.token, regenerated.token);
    // Akun 'iot' TIDAK bisa akses fitur lain (mis. keuangan, anggota) meski endpoint dipanggil langsung.
    await request('/api/finance', { cookie: iotCookie, host: IOT_HOST, status: 403 });
    await request('/api/users', { cookie: iotCookie, host: IOT_HOST, status: 403 });
    await request('/api/activities', { cookie: iotCookie, host: IOT_HOST, status: 403 });
    // Sesi login 'iot' yang dicoba dipakai lewat host utama ditolak (pertahanan berlapis di middleware auth).
    await request('/api/iot/devices', { cookie: iotCookie, status: 401 });
    // Bersih-bersih.
    await request(`/api/iot/devices/${device.id}`, { cookie: admin.cookie, method: 'DELETE' });
  });
  await t.test('login endpoint rate limits repeated failures with JSON errors', async () => {
    let limited = false;
    for (let i = 0; i < 23; i++) {
      const response = await fetch(base + '/api/auth/login', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'no.such.user', password: 'not-a-valid-password' }) });
      assert.ok([401, 429].includes(response.status));
      const result = await response.json(); assert.equal(typeof result.error, 'string');
      if (response.status === 429) { limited = true; break; }
    }
    assert.equal(limited, true);
  });
});

test('documentation upload fails cleanly when Google Drive is not configured', async () => {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'kknt-backend-nodrive-'));
  const app = createApp({ dataDir, drive: { enabled: false } });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const credentials = new Map(readFileSync(path.join(dataDir, 'initial-credentials.csv'), 'utf8').trim().split('\n').slice(1).map(line => { const values = JSON.parse(`[${line}]`); return [values[1], values[2]]; }));
    const [username, password] = [...credentials.entries()][0];
    const loginResponse = await fetch(base + '/api/auth/login', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
    const cookie = loginResponse.headers.get('set-cookie').split(';')[0];
    const next = randomBytes(22).toString('base64url');
    await fetch(base + '/api/auth/password', { method: 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ currentPassword: password, newPassword: next }) });
    const activity = await fetch(base + '/api/activities', { method: 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Kegiatan uji', description: 'fixture', type: 'rapat', programId: null, location: 'Lokasi', startsAt: new Date(Date.now() - 3600000).toISOString(), endsAt: new Date(Date.now() + 3600000).toISOString(), notes: '', targetType: 'all', targetIds: [] }) }).then(r => r.json());
    const body = form({}, [['photos', png]]);
    const response = await fetch(`${base}/api/activities/${activity.id}/documentation`, { method: 'POST', headers: { Cookie: cookie, Origin: origin }, body });
    assert.equal(response.status, 503);
  } finally {
    await new Promise(resolve => server.close(resolve)); app.locals.close(); rmSync(dataDir, { recursive: true, force: true });
  }
});
