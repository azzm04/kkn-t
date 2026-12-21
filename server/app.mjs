import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { openStore, now, hashPassword, checkPassword, digest } from './db.mjs';
import { sendReport } from './reports.mjs';
import { createDrive } from './drive.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wibFormatter = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const wib = value => value ? `${wibFormatter.format(new Date(value))} WIB` : '';
const MAX_FILE = 5 * 1024 * 1024;
const fail = (status, message) => { const error = new Error(message); error.status = status; throw error; };
const text = (value, label, max = 500, required = false) => {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(400, `${label} tidak valid (maksimal ${max} karakter).`);
  return value.trim();
};
const integer = (value, label = 'ID') => {
  if (!(typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value))) || !Number.isSafeInteger(Number(value)) || Number(value) <= 0) fail(400, `${label} tidak valid.`);
  return Number(value);
};
const list = (value, label) => {
  let parsed = value;
  if (typeof parsed === 'string') { try { parsed = JSON.parse(parsed); } catch { fail(400, `${label} harus berupa array JSON.`); } }
  if (!Array.isArray(parsed) || parsed.length > 1000) fail(400, `${label} tidak valid.`);
  return [...new Set(parsed)];
};
const choice = (value, allowed, label) => allowed.includes(value) ? value : fail(400, `${label} tidak valid.`);
const timestamp = (value, label) => {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)$/.test(value) || !Number.isFinite(Date.parse(value))) fail(400, `${label} harus tanggal ISO dengan zona waktu.`);
  return new Date(value).toISOString();
};
const passwordValid = value => {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) fail(400, 'Kata sandi harus 8–128 karakter.');
  return value;
};
const privileged = user => user && ['superadmin', 'bph'].includes(user.role);
// Akun role 'iot' adalah akun TERPISAH khusus portal IoT (vg.sulingkarya.site) --
// tidak punya akses fitur lain (keuangan, kegiatan, dsb), hanya kelola perangkat IoT.
// BPH/superadmin tetap bisa kelola IoT juga lewat halaman utama (/app/iot).
const canManageIot = user => privileged(user) || user?.role === 'iot';
const financeManager = user => user && (user.role === 'superadmin' || (user.role === 'bph' && /^Bendahara\b/i.test(user.bphTitle || '')));
const manageActivity = (user, activity) => user && (privileged(user) || (activity.programId && user.coordinatorProgramIds.includes(activity.programId)));
const BPH_TARGET = '__bph__';
const COORDINATOR_TARGET_PREFIX = '__coordinator_program__:';
const matchesDivisionTarget = (user, target) => target === user.division || (target === BPH_TARGET && user.role === 'bph') || (typeof target === 'string' && target.startsWith(COORDINATOR_TARGET_PREFIX) && user.coordinatorProgramIds.includes(Number(target.slice(COORDINATOR_TARGET_PREFIX.length))));
// PDD documents every activity; program members/coordinators, BPH, and superadmin retain their access.
const canDocument = (user, activity) => Boolean(user?.active && (user.division === 'Divisi PDD' || privileged(user) || (activity.programId && (user.programIds.includes(activity.programId) || user.coordinatorProgramIds.includes(activity.programId)))));
const approveActivity = (user, activity) => user && (user.role === 'superadmin' || user.id === activity.creatorId);
const inspectActivity = (user, activity) => privileged(user) || user?.id === activity.creatorId;
// Pengelola kegiatan (superadmin, BPH, pembuat, ATAU koordinator program terkait) boleh
// menandai kehadiran peserta secara langsung tanpa foto/review — berbeda dari inspectActivity
// (yang tidak mencakup koordinator non-pembuat) karena koordinator MD perlu menandai anggota
// program mereka sendiri meski bukan yang membuat kegiatannya.
const canMarkAttendance = (user, activity) => Boolean(inspectActivity(user, activity) || manageActivity(user, activity));
const eligible = (user, activity) => Boolean(user?.active && (activity.targetType === 'all' || (activity.targetType === 'division' && activity.targetIds.some(target => matchesDivisionTarget(user, target))) || (activity.targetType === 'program' && activity.targetIds.some(id => user.programIds.includes(id))) || (activity.targetType === 'members' && activity.targetIds.includes(user.id))));

export function createApp({ dataDir = process.env.DATA_DIR || path.join(root, 'data/runtime'), rosterPath = path.join(root, 'data/roster.json'), allowedOrigins, drive: driveOverride } = {}) {
  const store = openStore(dataDir, rosterPath);
  const { db, user, users, get, all, insert, update, audit, atomic, unpack } = store;
  const drive = driveOverride || createDrive();
  const app = express();
  // Portal terpisah khusus IoT (frontend/bundle beda, backend sama) dilayani
  // di subdomain ini -- lihat blok static-serving di bawah dan pembatasan
  // login per-host di /api/auth/login.
  const iotPortalHost = process.env.IOT_PORTAL_HOST || 'vg.sulingkarya.site';
  app.locals.db = db;
  app.locals.close = () => db.close();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { directives: { 'img-src': ["'self'", 'data:', 'blob:'], 'media-src': ["'self'", 'blob:'], 'upgrade-insecure-requests': null } }, strictTransportSecurity: process.env.NODE_ENV === 'production' ? undefined : false }));
  app.use(express.json({ limit: '128kb' }));
  app.use(cookieParser());
  const origins = new Set(allowedOrigins || (process.env.ALLOWED_ORIGINS || 'http://127.0.0.1:4311,http://localhost:4311,http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173').split(',').map(x => x.trim()));
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', path: '/' };
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.body === undefined) req.body = {};
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const requestOrigin = req.get('origin');
      const sameOrigin = requestOrigin === `${req.protocol}://${req.get('host')}`;
      if (req.get('sec-fetch-site') === 'cross-site' || (requestOrigin && !sameOrigin && !origins.has(requestOrigin))) return res.status(403).json({ error: 'Origin permintaan tidak diizinkan.' });
    }
    const token = req.cookies.kknt_session;
    if (typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)) {
      const session = db.prepare('SELECT * FROM sessions WHERE token=? AND expires>?').get(digest(token), Date.now());
      if (session) {
        const current = user(session.userId);
        // Sesi akun 'iot' hanya valid di host portal IoT, dan sebaliknya -- pertahanan
        // berlapis selain pembatasan di /api/auth/login (misal jika token entah
        // bagaimana dikirim ke host yang salah secara manual, bukan lewat browser).
        const requestHost = (req.get('host') || '').split(':')[0].toLowerCase();
        const hostMatches = (requestHost === iotPortalHost) === (current?.role === 'iot');
        if (current?.active && hostMatches) { req.user = current; req.sessionToken = digest(token); }
      }
    }
    next();
  });
  const auth = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
  // Akun role 'iot' hanya boleh menyentuh rute IoT (dan /api/auth/* umum seperti
  // logout/ganti sandi) -- bukan sekadar UI yang disembunyikan, endpoint lain
  // (keuangan, kegiatan, anggota, dst) ditolak eksplisit di level server juga.
  app.use('/api', (req, res, next) => {
    if (req.user?.role === 'iot' && !req.path.startsWith('/iot/') && !req.path.startsWith('/auth/')) {
      return res.status(403).json({ error: 'Akun IoT hanya dapat mengakses fitur perangkat IoT.' });
    }
    next();
  });
  const admin = (req, res, next) => req.user?.role === 'superadmin' ? next() : res.status(403).json({ error: 'Hanya superadmin yang diizinkan.' });
  const changedPassword = (req, res, next) => req.user?.mustChangePassword ? res.status(403).json({ error: 'Ganti kata sandi sementara melalui Pengaturan terlebih dahulu.', code: 'PASSWORD_CHANGE_REQUIRED' }) : next();
  const activity = id => get('activities', integer(id)) || fail(404, 'Kegiatan tidak ditemukan.');
  const notificationView = row => ({ ...JSON.parse(row.data), id: Number(row.id), activityId: Number(row.activityId), readAt: row.readAt || null });
  const notificationRows = userId => db.prepare('SELECT id,activityId,data,readAt FROM notifications WHERE userId=? ORDER BY id DESC LIMIT 30').all(userId).map(notificationView);
  const attendanceView = row => ({ ...row, userName: user(row.userId)?.name || row.userName, reviewerName: row.reviewerId ? user(row.reviewerId)?.name || row.reviewerName : null });
  const documentationRows = activityId => db.prepare('SELECT id,data,mime FROM documentation WHERE activityId=? ORDER BY id DESC').all(activityId).map(r => { const d = JSON.parse(r.data); return { id: Number(r.id), mime: r.mime, uploaderId: d.uploaderId, uploaderName: user(d.uploaderId)?.name || d.uploaderName, caption: d.caption || '', createdAt: d.createdAt }; });
  const activityView = (a, current, detail = false) => {
    const result = { ...a, creatorName: user(a.creatorId)?.name || a.creatorName };
    // Individual invitation identities are not public organization metadata.
    if (!current && result.targetType === 'members') result.targetIds = [];
    if (current) {
      result.canManage = Boolean(manageActivity(current, a));
      result.canApprove = Boolean(approveActivity(current, a));
      result.canDocument = Boolean(canDocument(current, a));
      result.canMark = canMarkAttendance(current, a);
      result.eligible = eligible(current, a);
      const own = unpack(db.prepare('SELECT id,data FROM attendance WHERE activityId=? AND userId=?').get(a.id, current.id));
      result.myAttendance = own ? attendanceView(own) : null;
      if (detail) {
        result.documentation = documentationRows(a.id).map(doc => ({ ...doc, canRemove: current.role === 'superadmin' || doc.uploaderId === current.id || Boolean(manageActivity(current, a)) }));
        // Pengelola kegiatan perlu tahu siapa yang belum mengirim absensi sama sekali,
        // tidak hanya yang sudah mengirim (ditampilkan via /attendance). Pakai aturan akses
        // yang sama dengan penandaan kehadiran langsung (canMarkAttendance: superadmin, BPH,
        // pembuat, atau koordinator program terkait) agar daftar ini konsisten dengan siapa
        // yang benar-benar bisa menandai dari daftar tersebut.
        if (canMarkAttendance(current, a)) {
          const submittedIds = new Set(db.prepare('SELECT userId FROM attendance WHERE activityId=?').all(a.id).map(row => Number(row.userId)));
          result.notSubmitted = users()
            .filter(candidate => candidate.active && eligible(candidate, a) && !submittedIds.has(candidate.id))
            .map(candidate => ({ id: candidate.id, name: candidate.name, division: candidate.division || '' }))
            .sort((x, y) => x.name.localeCompare(y.name, 'id'));
        }
      }
    }
    return result;
  };
  const programRows = () => {
    const active = users().filter(u => u.active);
    return db.prepare('SELECT * FROM programs ORDER BY id').all().map(p => ({ ...p, coordinatorName: active.filter(u => u.coordinatorProgramIds.includes(p.id)).map(u => u.name).join(', '), memberCount: active.filter(u => u.programIds.includes(p.id)).length, members: active.filter(u => u.programIds.includes(p.id)).map(u => u.name) }));
  };
  const queryDate = (value, label) => {
    if (value === undefined || value === '') return '';
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(400, `${label} tidak valid.`);
    const [year, month, day] = value.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (month < 1 || month > 12 || day < 1 || day > daysInMonth) fail(400, `${label} tidak valid.`);
    return value;
  };
  function attendanceSummary(query = {}, viewer) {
    const managedProgramIds = privileged(viewer) ? null : viewer.coordinatorProgramIds;
    const allActiveUsers = users().filter(candidate => candidate.active);
    const activeUsers = managedProgramIds
      ? allActiveUsers.filter(candidate => candidate.programIds.some(id => managedProgramIds.includes(id)))
      : allActiveUsers;
    const type = query.type ? choice(query.type, ['all', 'rapat', 'proker'], 'Jenis kegiatan') : 'all';
    const division = text(query.division, 'Divisi', 120);
    const search = text(query.search, 'Pencarian', 120).toLocaleLowerCase('id-ID');
    const from = queryDate(query.from, 'Tanggal awal');
    const to = queryDate(query.to, 'Tanggal akhir');
    if (from && to && from > to) fail(400, 'Tanggal awal harus sebelum tanggal akhir.');
    const divisions = [...new Set(activeUsers.map(candidate => candidate.division).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
    if (division && !divisions.includes(division)) fail(400, 'Divisi tidak ditemukan.');
    const fromTime = from ? Date.parse(`${from}T00:00:00+07:00`) : -Infinity;
    const toTime = to ? Date.parse(`${to}T23:59:59.999+07:00`) : Infinity;
    const currentTime = Date.now();
    const activities = all('activities').filter(item => {
      const start = Date.parse(item.startsAt);
      return Date.parse(item.endsAt) <= currentTime && (type === 'all' || item.type === type) && start >= fromTime && start <= toTime;
    });
    const attendanceByPair = new Map(db.prepare('SELECT id,data FROM attendance').all().map(unpack).map(record => [`${record.activityId}:${record.userId}`, record]));
    const keys = ['hadir', 'izin', 'sakit', 'alpa', 'pending', 'rejected', 'open'];
    const members = activeUsers
      .filter(member => (!division || member.division === division) && (!search || `${member.name} ${member.username}`.toLocaleLowerCase('id-ID').includes(search)))
      .map(member => {
        const counts = Object.fromEntries(keys.map(key => [key, 0]));
        let assessedCount = 0;
        const history = activities.filter(item => eligible(member, item)).map(item => {
          const record = attendanceByPair.get(`${item.id}:${member.id}`);
          const deadlinePassed = currentTime > Date.parse(item.endsAt) + 48 * 3600000;
          let status = 'open';
          let assessed = false;
          if (!record) {
            status = deadlinePassed ? 'alpa' : 'open';
            assessed = deadlinePassed;
          } else if (record.status === 'approved') {
            status = record.kind;
            assessed = true;
          } else if (record.status === 'pending') status = 'pending';
          else if (record.status === 'rejected') {
            status = 'rejected';
            assessed = deadlinePassed;
          }
          counts[status] += 1;
          if (assessed) assessedCount += 1;
          return { activityId: item.id, title: item.title, type: item.type, startsAt: item.startsAt, endsAt: item.endsAt, status, assessed };
        });
        const attendanceRate = assessedCount ? Math.round((counts.hadir / assessedCount) * 1000) / 10 : null;
        return {
          id: member.id,
          name: member.name,
          username: member.username,
          role: member.bphTitle || (member.role === 'superadmin' ? 'Superadmin' : member.role === 'bph' ? 'Pengurus' : 'Anggota'),
          division: member.division || '',
          eligibleCount: history.length,
          assessedCount,
          attendanceRate,
          counts,
          history,
        };
      })
      .sort((a, b) => (a.attendanceRate ?? 101) - (b.attendanceRate ?? 101) || a.name.localeCompare(b.name, 'id'));
    const rated = members.filter(member => member.attendanceRate !== null);
    const averageRate = rated.length ? Math.round((rated.reduce((total, member) => total + member.attendanceRate, 0) / rated.length) * 10) / 10 : null;
    return {
      generatedAt: now(),
      scope: {
        restricted: Boolean(managedProgramIds),
        programs: managedProgramIds
          ? programRows().filter(program => managedProgramIds.includes(program.id)).map(({ id, name }) => ({ id, name }))
          : [],
      },
      filters: { type, division, search: text(query.search, 'Pencarian', 120), from, to },
      divisions,
      activityCount: activities.length,
      summary: {
        memberCount: members.length,
        averageRate,
        goodStanding: rated.filter(member => member.attendanceRate >= 80).length,
        needsAttention: rated.filter(member => member.attendanceRate < 60).length,
        unrated: members.length - rated.length,
      },
      members,
    };
  }
  const programId = value => {
    if (value === null || value === undefined || value === '') return null;
    const id = integer(value, 'Program');
    if (!db.prepare('SELECT id FROM programs WHERE id=?').get(id)) fail(400, 'Program tidak ditemukan.');
    return id;
  };
  // --- IoT (pompa vertical garden via ESP32) ---------------------------
  // Device tidak pernah dihubungi langsung dari server (ESP32 ada di belakang
  // NAT WiFi rumah/kos) — device yang polling keluar secara berkala ke
  // /api/iot/command membawa token-nya sendiri, server cuma menjawab state
  // apa yang seharusnya berlaku SAAT INI berdasarkan mode yang tersimpan.
  const DEVICE_MODES = ['off', 'on', 'cycle', 'schedule'];
  const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  const deviceToken = () => `dev_${randomBytes(24).toString('base64url')}`;
  const minutesOfDay = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
  const nowMinutesWIB = () => { const d = new Date(); return (d.getUTCHours() * 60 + d.getUTCMinutes() + 7 * 60) % 1440; };
  function computeDeviceState(d) {
    if (d.mode === 'off') return 'off';
    if (d.mode === 'on') return 'on';
    if (d.mode === 'cycle') {
      const { onSeconds, offSeconds, anchorAt } = d.cycle;
      const period = onSeconds + offSeconds;
      if (period <= 0) return 'off';
      const elapsed = Math.max(0, (Date.now() - Date.parse(anchorAt)) / 1000);
      return (elapsed % period) < onSeconds ? 'on' : 'off';
    }
    if (d.mode === 'schedule') {
      const current = nowMinutesWIB();
      return (d.schedule?.entries || []).some(e => {
        const start = minutesOfDay(e.start), end = minutesOfDay(e.end);
        if (start === end) return false;
        return start < end ? (current >= start && current < end) : (current >= start || current < end);
      }) ? 'on' : 'off';
    }
    return 'off';
  }
  const positiveSeconds = (value, label) => {
    const n = Number(value);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 86400) fail(400, `${label} harus bilangan bulat 1–86400 detik.`);
    return n;
  };
  const timeString = (value, label) => {
    if (typeof value !== 'string' || !TIME_RE.test(value)) fail(400, `${label} harus berformat JJ:MM (00:00–23:59).`);
    return value;
  };
  const scheduleEntries = value => {
    if (!Array.isArray(value)) fail(400, 'Jadwal harus berupa daftar.');
    if (value.length > 20) fail(400, 'Maksimal 20 jadwal.');
    return value.map(e => ({ start: timeString(e?.start, 'Jam mulai'), end: timeString(e?.end, 'Jam selesai') }));
  };
  function editableDevice(source, existing) {
    const name = text(source.name, 'Nama perangkat', 100, true);
    const location = text(source.location, 'Lokasi', 150);
    const mode = choice(source.mode, DEVICE_MODES, 'Mode');
    let cycle = existing?.cycle || { onSeconds: 10, offSeconds: 50, anchorAt: now() };
    if (source.cycle || mode === 'cycle') {
      const onSeconds = positiveSeconds(source.cycle?.onSeconds ?? cycle.onSeconds, 'Durasi nyala');
      const offSeconds = positiveSeconds(source.cycle?.offSeconds ?? cycle.offSeconds, 'Durasi mati');
      // Fase siklus direset ke awal (mulai dari nyala) setiap kali durasinya
      // diubah, atau saat baru berpindah KE mode cycle -- supaya perilaku yang
      // terlihat selalu konsisten dengan angka yang baru disimpan.
      const reset = existing?.mode !== 'cycle' || onSeconds !== cycle.onSeconds || offSeconds !== cycle.offSeconds;
      cycle = { onSeconds, offSeconds, anchorAt: reset ? now() : cycle.anchorAt };
    }
    let schedule = existing?.schedule || { entries: [] };
    if (source.schedule || mode === 'schedule') schedule = { entries: scheduleEntries(source.schedule?.entries ?? schedule.entries) };
    return { name, location, mode, cycle, schedule };
  }
  const deviceView = row => {
    const d = JSON.parse(row.data);
    const online = d.lastSeenAt ? (Date.now() - Date.parse(d.lastSeenAt)) < 90000 : false;
    return { id: Number(row.id), name: d.name, location: d.location, mode: d.mode, cycle: d.cycle, schedule: d.schedule, state: computeDeviceState(d), online, lastSeenAt: d.lastSeenAt || null, lastReportedState: d.lastReportedState || null, createdAt: d.createdAt, updatedAt: d.updatedAt };
  };
  const iotDevice = id => db.prepare('SELECT id,data FROM iot_devices WHERE id=?').get(integer(id, 'Perangkat')) || fail(404, 'Perangkat tidak ditemukan.');
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, skipSuccessfulRequests: true, message: { error: 'Terlalu banyak percobaan masuk. Coba kembali dalam 15 menit.' } });
  // A real hash makes unknown usernames perform the same costly password check.
  const dummyPassword = hashPassword(randomBytes(24).toString('hex'));
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.post('/api/auth/login', loginLimiter, (req, res) => {
    const username = text(req.body.username, 'Username', 80, true).toLowerCase();
    const password = req.body.password;
    if (typeof password !== 'string' || !password.length || password.length > 128) fail(400, 'Kata sandi tidak valid.');
    const row = db.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(username);
    const valid = checkPassword(password, row?.password || dummyPassword);
    const current = unpack(row);
    if (!valid || !current?.active) fail(401, 'Username atau kata sandi salah.');
    // Portal IoT (vg.sulingkarya.site) dan ruang tim utama (sulingkarya.site) adalah
    // dua pintu masuk TERPISAH: akun peran 'iot' hanya bisa masuk lewat portal IoT,
    // dan akun lain tidak bisa masuk lewat portal IoT -- menjaga keduanya tetap terpisah
    // meski berbagi backend/database yang sama.
    const requestHost = (req.get('host') || '').split(':')[0].toLowerCase();
    const onIotPortal = requestHost === iotPortalHost;
    if (onIotPortal && current.role !== 'iot') fail(403, 'Portal ini khusus untuk akun IoT.');
    if (!onIotPortal && current.role === 'iot') fail(403, `Akun IoT hanya dapat masuk melalui portal khusus (https://${iotPortalHost}).`);
    const token = randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
    if (req.sessionToken) db.prepare('DELETE FROM sessions WHERE token=?').run(req.sessionToken);
    db.prepare('INSERT INTO sessions(token,userId,expires) VALUES (?,?,?)').run(digest(token), current.id, Date.now() + 7 * 24 * 3600000);
    res.cookie('kknt_session', token, { ...cookieOptions, maxAge: 7 * 24 * 3600000 }).json(current);
  });
  app.get('/api/auth/me', auth, (req, res) => res.json(req.user));
  app.get('/api/notifications', auth, (req, res) => {
    const items = notificationRows(req.user.id);
    const unreadCount = Number(db.prepare('SELECT COUNT(*) AS count FROM notifications WHERE userId=? AND readAt IS NULL').get(req.user.id).count);
    res.json({ items, unreadCount });
  });
  app.post('/api/notifications/:id/read', auth, changedPassword, (req, res) => {
    const id = integer(req.params.id, 'Notifikasi');
    const result = db.prepare('UPDATE notifications SET readAt=COALESCE(readAt,?) WHERE id=? AND userId=?').run(now(), id, req.user.id);
    if (!result.changes) fail(404, 'Notifikasi tidak ditemukan.');
    res.json({ ok: true });
  });
  app.post('/api/notifications/read-all', auth, changedPassword, (req, res) => {
    const readAt = now();
    const result = db.prepare('UPDATE notifications SET readAt=? WHERE userId=? AND readAt IS NULL').run(readAt, req.user.id);
    res.json({ ok: true, updated: Number(result.changes) });
  });
  app.post('/api/auth/logout', (req, res) => {
    if (req.sessionToken) db.prepare('DELETE FROM sessions WHERE token=?').run(req.sessionToken);
    res.clearCookie('kknt_session', cookieOptions).json({ ok: true });
  });
  app.post('/api/auth/password', auth, (req, res) => {
    const current = req.body.currentPassword;
    if (typeof current !== 'string' || !current.length || current.length > 128) fail(400, 'Kata sandi saat ini tidak valid.');
    const next = passwordValid(req.body.newPassword);
    if (!checkPassword(current, db.prepare('SELECT password FROM users WHERE id=?').get(req.user.id).password)) fail(403, 'Kata sandi saat ini salah.');
    if (current === next) fail(400, 'Gunakan kata sandi baru yang berbeda.');
    atomic(() => {
      db.prepare('UPDATE users SET password=? WHERE id=?').run(hashPassword(next), req.user.id);
      update('users', req.user.id, { ...req.user, mustChangePassword: false, updatedAt: now() });
      db.prepare('DELETE FROM sessions WHERE userId=? AND token<>?').run(req.user.id, req.sessionToken);
      audit(req.user.id, 'password.change', 'user', req.user.id);
    });
    res.json({ ok: true });
  });
  app.get('/api/participants', auth, (req, res) => {
    if (!privileged(req.user) && !req.user.coordinatorProgramIds.length) fail(403, 'Hanya pengelola kegiatan dapat memilih peserta.');
    res.json(users().filter(u => u.active).map(({ id, name, division, programIds }) => ({ id, name, division, programIds })));
  });
  app.get('/api/programs', (req, res) => res.json(programRows()));
  // Activities are private to logged-in members (Ruang Kegiatan is not public).
  app.get('/api/activities', auth, (req, res) => res.json(all('activities').map(a => activityView(a, req.user))));
  app.get('/api/activities/:id', auth, (req, res) => res.json(activityView(activity(req.params.id), req.user, true)));
  app.get('/api/public/overview', (req, res) => {
    const active = users().filter(u => u.active);
    const programs = programRows();
    const activityCount = db.prepare('SELECT COUNT(*) AS c FROM activities').get().c;
    res.json({ memberCount: active.length, programCount: programs.length, activityCount, divisions: [...new Set(active.map(u => u.division).filter(Boolean))], members: active.map(u => ({ name: u.name, title: u.bphTitle || u.title || 'Anggota', division: u.division })), programs });
  });
  function editableActivity(body, old = {}) {
    const source = { ...old, ...body };
    const result = {
      title: text(source.title, 'Judul', 200, true), description: text(source.description, 'Deskripsi', 10000),
      type: choice(source.type, ['rapat', 'proker'], 'Jenis kegiatan'), programId: programId(source.programId),
      location: text(source.location, 'Lokasi', 300, true), startsAt: timestamp(source.startsAt, 'Waktu mulai'), endsAt: timestamp(source.endsAt, 'Waktu selesai'),
      notes: text(source.notes, 'Notulensi', 20000), targetType: choice(source.targetType, ['all', 'division', 'program', 'members'], 'Target'), targetIds: list(source.targetIds ?? [], 'Target')
    };
    if (Date.parse(result.endsAt) < Date.parse(result.startsAt)) fail(400, 'Waktu selesai harus setelah waktu mulai.');
    if (result.type === 'proker' && !result.programId) fail(400, 'Kegiatan proker wajib memilih program.');
    if (result.targetType === 'all') result.targetIds = [];
    else {
      if (!result.targetIds.length) fail(400, 'Pilih setidaknya satu target.');
      if (result.targetType === 'program') {
        result.targetIds = result.targetIds.map(programId);
        if (result.targetIds.includes(null)) fail(400, 'Program target tidak valid.');
      }
      if (result.targetType === 'members') result.targetIds = result.targetIds.map(id => { const u = user(integer(id)); if (!u?.active) fail(400, 'Anggota target tidak ditemukan atau tidak aktif.'); return u.id; });
      if (result.targetType === 'division') {
        const divisions = new Set(users().map(u => u.division).filter(Boolean));
        divisions.add(BPH_TARGET);
        for (const { id } of db.prepare('SELECT id FROM programs').all()) divisions.add(`${COORDINATOR_TARGET_PREFIX}${id}`);
        if (result.targetIds.some(v => !divisions.has(v))) fail(400, 'Divisi atau kelompok target tidak ditemukan.');
      }
    }
    return result;
  }
  app.post('/api/activities', auth, changedPassword, (req, res) => {
    const data = editableActivity(req.body);
    if (!manageActivity(req.user, data)) fail(403, 'Hanya BPH atau koordinator program terkait dapat membuat kegiatan.');
    const result = atomic(() => {
      const createdAt = now();
      const saved = insert('activities', { ...data, creatorId: req.user.id, creatorName: req.user.name, createdAt, updatedAt: createdAt });
      const notify = db.prepare('INSERT INTO notifications(userId,activityId,data,readAt) VALUES (?,?,?,NULL)');
      const payload = JSON.stringify({ type: 'activity.created', title: 'Kegiatan baru', message: saved.title, creatorName: req.user.name, createdAt });
      for (const recipient of users().filter(candidate => candidate.active && eligible(candidate, saved))) notify.run(recipient.id, saved.id, payload);
      audit(req.user.id, 'activity.create', 'activity', saved.id);
      return saved;
    });
    res.status(201).json(activityView(result, req.user));
  });
  app.patch('/api/activities/:id', auth, changedPassword, (req, res) => {
    const old = activity(req.params.id);
    if (!manageActivity(req.user, old)) fail(403, 'Tidak berhak mengubah kegiatan ini.');
    const data = editableActivity(req.body, old);
    if (!manageActivity(req.user, data)) fail(403, 'Tidak berhak mengelola program tujuan.');
    const result = atomic(() => { const saved = update('activities', old.id, { ...old, ...data, updatedAt: now() }); audit(req.user.id, 'activity.update', 'activity', old.id, { before: old, after: saved }); return saved; });
    res.json(activityView(result, req.user));
  });
  app.delete('/api/activities/:id', auth, changedPassword, async (req, res) => {
    const target = activity(req.params.id);
    if (!manageActivity(req.user, target)) fail(403, 'Hanya pembuat kegiatan atau superadmin dapat menghapus.');
    const attendanceRows = db.prepare('SELECT id,data FROM attendance WHERE activityId=?').all(target.id).map(unpack);
    // Deleting an activity that already has attendance records erases kehadiran — restrict to superadmin.
    if (attendanceRows.length && req.user.role !== 'superadmin') fail(409, 'Kegiatan sudah memiliki data absensi. Minta superadmin untuk menghapus.');
    const docFiles = db.prepare('SELECT driveFileId,driveFolderId FROM documentation WHERE activityId=?').all(target.id);
    atomic(() => {
      const ids = attendanceRows.map(row => row.id);
      if (ids.length) db.prepare(`DELETE FROM files WHERE kind='attendance' AND entityId IN (${ids.map(() => '?').join(',')})`).run(...ids);
      db.prepare('DELETE FROM attendance WHERE activityId=?').run(target.id);
      db.prepare('DELETE FROM documentation WHERE activityId=?').run(target.id);
      db.prepare('DELETE FROM activities WHERE id=?').run(target.id);
      audit(req.user.id, 'activity.delete', 'activity', target.id, { activity: target, removedAttendance: attendanceRows.length, removedDocumentation: docFiles.length });
    });
    if (drive.enabled) {
      // Kegiatan sudah dihapus seluruhnya — folder dokumentasinya ikut dihapus,
      // tidak perlu cek kosong seperti pada hapus satu foto saja.
      await Promise.all(docFiles.map(f => drive.deleteFile(f.driveFileId)));
      await Promise.all([...new Set(docFiles.map(f => f.driveFolderId))].map(id => drive.deleteFile(id)));
    }
    res.json({ ok: true });
  });

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE, files: 3, fields: 20, fieldSize: 100000, parts: 24 } });
  // Bukti transaksi (nota/kuitansi foto kamera) butuh batas lebih besar
  // daripada foto bukti kehadiran, karena hasil foto kamera HP modern > 5MB.
  const MAX_RECEIPT_FILE = 20 * 1024 * 1024;
  const uploadReceipts = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_RECEIPT_FILE, files: 3, fields: 20, fieldSize: 100000, parts: 24 } });
  // Dokumentasi diteruskan langsung ke Google Drive (tidak disimpan di server),
  // jadi batas ukurannya jauh lebih besar dan boleh berisi video singkat.
  const MAX_DOC_FILE = 200 * 1024 * 1024;
  const uploadDocs = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_DOC_FILE, files: 50, fields: 20, fieldSize: 100000, parts: 102 } });
  function validateFile(file, { allowPDF = false, allowVideo = false } = {}) {
    const bytes = file.buffer;
    let mime;
    if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mime = 'image/png';
    else if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) mime = 'image/jpeg';
    else if (allowPDF && bytes.length >= 5 && bytes.subarray(0, 5).toString() === '%PDF-') mime = 'application/pdf';
    else if (allowVideo && bytes.length >= 12 && bytes.subarray(4, 8).toString('latin1') === 'ftyp') mime = 'video/mp4';
    else if (allowVideo && bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) mime = 'video/webm';
    if (!mime) fail(400, allowVideo ? 'Dokumentasi harus JPG, PNG, MP4, atau WebM yang valid.' : allowPDF ? 'Bukti harus JPG, PNG, atau PDF yang valid.' : 'Foto harus JPG atau PNG yang valid.');
    return { name: path.basename(file.originalname).replace(/[\x00-\x1f\x7f]/g, '').slice(0, 180) || 'lampiran', mime, bytes };
  }
  function saveFile(file, kind, entityId) {
    return Number(db.prepare('INSERT INTO files(kind,entityId,name,mime,bytes) VALUES (?,?,?,?,?)').run(kind, entityId, file.name, file.mime, file.bytes).lastInsertRowid);
  }
  app.get('/api/activities/:id/attendance', auth, (req, res) => {
    const a = activity(req.params.id);
    const rows = db.prepare('SELECT id,data FROM attendance WHERE activityId=? ORDER BY id').all(a.id).map(unpack);
    res.json(rows.filter(row => inspectActivity(req.user, a) || row.userId === req.user.id).map(attendanceView));
  });
  app.get('/api/attendance/mine', auth, (req, res) => res.json(db.prepare('SELECT id,data FROM attendance WHERE userId=? ORDER BY id DESC').all(req.user.id).map(unpack).map(row => ({ ...attendanceView(row), activityTitle: get('activities', row.activityId)?.title }))));
  app.post('/api/activities/:id/attendance', auth, changedPassword, upload.single('photo'), (req, res) => {
    const a = activity(req.params.id);
    const overriding = req.body.overrideUserId !== undefined || req.body.overrideReason !== undefined;
    let attendee = req.user;
    let overrideReason = '';
    if (overriding) {
      if (req.user.role !== 'superadmin') fail(403, 'Override hanya untuk superadmin.');
      overrideReason = text(req.body.overrideReason, 'Alasan override', 2000, true);
      attendee = user(integer(req.body.overrideUserId)) || fail(404, 'Anggota tidak ditemukan.');
    }
    if (!eligible(attendee, a)) fail(403, 'Anggota bukan peserta kegiatan ini.');
    if (Date.now() < Date.parse(a.startsAt)) fail(400, 'Absensi belum dibuka.');
    if (Date.now() > Date.parse(a.endsAt) + 48 * 3600000 && !overriding) fail(400, 'Batas absensi 48 jam setelah kegiatan telah berakhir.');
    const kind = choice(req.body.kind, ['hadir', 'izin', 'sakit'], 'Keterangan kehadiran');
    const reason = text(req.body.reason, 'Alasan', 2000, kind !== 'hadir');
    if (kind === 'hadir' && !req.file) fail(400, 'Foto wajib untuk kehadiran.');
    const photo = req.file ? validateFile(req.file) : null;
    const existing = unpack(db.prepare('SELECT id,data FROM attendance WHERE activityId=? AND userId=?').get(a.id, attendee.id));
    if (existing && existing.status !== 'rejected') fail(409, 'Absensi sudah dikirim.');
    // Pembuat kegiatan tidak dapat meninjau kehadirannya sendiri secara manual (lihat
    // approveActivity/self-review guard di endpoint review), tapi karena ia pihak yang
    // paling tahu kehadirannya sendiri saat mengelola acaranya, kiriman miliknya otomatis
    // disetujui saat dikirim — tanpa langkah review manual terpisah.
    const autoApprove = !overriding && attendee.id === a.creatorId;
    const result = atomic(() => {
      const data = {
        activityId: a.id, userId: attendee.id, userName: attendee.name, kind, reason,
        status: autoApprove ? 'approved' : 'pending', photoId: null, submittedAt: now(),
        reviewedAt: autoApprove ? now() : null,
        reviewerId: autoApprove ? attendee.id : null,
        reviewerName: autoApprove ? attendee.name : null,
        rejectionReason: null,
      };
      let id = existing?.id;
      if (id) db.prepare("DELETE FROM files WHERE kind='attendance' AND entityId=?").run(id);
      else id = Number(db.prepare('INSERT INTO attendance(activityId,userId,data) VALUES (?,?,?)').run(a.id, attendee.id, JSON.stringify(data)).lastInsertRowid);
      if (photo) data.photoId = saveFile(photo, 'attendance', id);
      const saved = update('attendance', id, data);
      audit(req.user.id, overriding ? 'attendance.override' : (existing ? 'attendance.resubmit' : 'attendance.submit'), 'attendance', id, { userId: attendee.id, overrideReason: overrideReason || undefined, previous: existing || undefined, autoApproved: autoApprove || undefined });
      return saved;
    });
    res.status(201).json(attendanceView(result));
  });
  app.patch('/api/attendance/:id/review', auth, changedPassword, (req, res) => {
    const old = get('attendance', integer(req.params.id)) || fail(404, 'Absensi tidak ditemukan.');
    const a = activity(old.activityId);
    if (!approveActivity(req.user, a)) fail(403, 'Hanya pembuat kegiatan atau superadmin dapat meninjau.');
    const status = choice(req.body.status, ['approved', 'rejected'], 'Status');
    const self = old.userId === req.user.id;
    if (self && req.user.role !== 'superadmin') fail(403, 'Tidak boleh menyetujui atau meninjau absensi sendiri.');
    const reason = text(req.body.reason, 'Alasan', 2000, status === 'rejected' || self);
    if (old.status !== 'pending') fail(409, 'Hanya absensi menunggu yang dapat ditinjau.');
    const result = atomic(() => {
      const saved = update('attendance', old.id, { ...old, status, reviewedAt: now(), reviewerId: req.user.id, reviewerName: req.user.name, rejectionReason: status === 'rejected' ? reason : null });
      audit(req.user.id, self ? 'attendance.review.override' : 'attendance.review', 'attendance', old.id, { before: old.status, status, reason }); return saved;
    });
    res.json(attendanceView(result));
  });
  // Penandaan kehadiran langsung oleh pengelola kegiatan (superadmin, BPH, pembuat,
  // atau koordinator program terkait) — tanpa foto, tanpa review manual terpisah,
  // status langsung approved. Hanya untuk peserta yang BELUM mengirim kehadiran sama
  // sekali (termasuk belum pernah ditolak); kalau sudah ada record, gunakan endpoint
  // /attendance (submit) atau /review biasa, bukan endpoint ini.
  const markOne = (req, a, targetId, kind) => {
    const target = user(integer(targetId, 'Peserta')) || fail(404, 'Anggota tidak ditemukan.');
    if (!eligible(target, a)) fail(403, `${target.name} bukan peserta kegiatan ini.`);
    const existing = unpack(db.prepare('SELECT id,data FROM attendance WHERE activityId=? AND userId=?').get(a.id, target.id));
    if (existing) fail(409, `${target.name} sudah memiliki catatan kehadiran.`);
    const data = {
      activityId: a.id, userId: target.id, userName: target.name, kind, reason: '',
      status: 'approved', photoId: null, submittedAt: now(),
      reviewedAt: now(), reviewerId: req.user.id, reviewerName: req.user.name,
      rejectionReason: null,
    };
    const id = Number(db.prepare('INSERT INTO attendance(activityId,userId,data) VALUES (?,?,?)').run(a.id, target.id, JSON.stringify(data)).lastInsertRowid);
    const saved = update('attendance', id, data);
    audit(req.user.id, 'attendance.mark', 'attendance', id, { userId: target.id, kind });
    return saved;
  };
  app.post('/api/activities/:id/attendance/mark', auth, changedPassword, (req, res) => {
    const a = activity(req.params.id);
    if (!canMarkAttendance(req.user, a)) fail(403, 'Hanya pengelola kegiatan yang dapat menandai kehadiran.');
    const kind = choice(req.body.kind, ['hadir', 'izin', 'sakit'], 'Keterangan kehadiran');
    const result = atomic(() => markOne(req, a, req.body.userId, kind));
    res.status(201).json(attendanceView(result));
  });
  app.post('/api/activities/:id/attendance/mark-all', auth, changedPassword, (req, res) => {
    const a = activity(req.params.id);
    if (!canMarkAttendance(req.user, a)) fail(403, 'Hanya pengelola kegiatan yang dapat menandai kehadiran.');
    const kind = choice(req.body.kind || 'hadir', ['hadir', 'izin', 'sakit'], 'Keterangan kehadiran');
    const submittedIds = new Set(db.prepare('SELECT userId FROM attendance WHERE activityId=?').all(a.id).map(row => Number(row.userId)));
    const targets = users().filter(candidate => candidate.active && eligible(candidate, a) && !submittedIds.has(candidate.id));
    if (!targets.length) fail(409, 'Tidak ada peserta yang belum mengisi kehadiran.');
    const results = atomic(() => targets.map(target => markOne(req, a, target.id, kind)));
    res.status(201).json({ marked: results.length, results: results.map(attendanceView) });
  });
  app.get('/api/files/:id', auth, (req, res) => {
    const file = db.prepare('SELECT * FROM files WHERE id=?').get(integer(req.params.id)) || fail(404, 'Berkas tidak ditemukan.');
    if (file.kind === 'attendance') {
      const row = get('attendance', file.entityId);
      if (!row || !(row.userId === req.user.id || inspectActivity(req.user, activity(row.activityId)))) fail(403, 'Tidak berhak mengakses bukti absensi ini.');
    } else if (file.kind !== 'finance' || !get('transactions', file.entityId) || get('transactions', file.entityId).deletedAt) fail(404, 'Berkas tidak ditemukan.');
    res.set('Content-Security-Policy', "default-src 'none'; sandbox");
    res.attachment(file.name).type(file.mime).send(Buffer.from(file.bytes));
  });
  app.get('/api/activities/:id/documentation', auth, (req, res) => res.json(documentationRows(activity(req.params.id).id)));
  // Dokumentasi tidak disimpan di server: tiap foto/video diteruskan (stream) langsung
  // ke Google Drive via service account, server hanya menyimpan metadata (driveFileId dst).
  app.post('/api/activities/:id/documentation', auth, changedPassword, uploadDocs.array('photos', 50), async (req, res) => {
    const a = activity(req.params.id);
    if (!canDocument(req.user, a)) fail(403, 'Hanya Divisi PDD, anggota program terkait, koordinator, BPH, atau superadmin yang dapat menambah dokumentasi.');
    if (!req.files?.length) fail(400, 'Pilih setidaknya satu foto atau video dokumentasi.');
    if (!drive.enabled) fail(503, 'Penyimpanan dokumentasi (Google Drive) belum dikonfigurasi di server.');
    const existing = db.prepare('SELECT COUNT(*) AS n FROM documentation WHERE activityId=?').get(a.id).n;
    if (existing + req.files.length > 50) fail(400, 'Maksimal 50 foto/video dokumentasi per kegiatan.');
    const caption = text(req.body.caption, 'Keterangan', 500);
    const photos = req.files.map(f => validateFile(f, { allowVideo: true }));
    const folderName = `${a.title} - ${wib(a.startsAt).slice(0, 11)}`;
    const uploaded = [];
    try {
      for (const photo of photos) uploaded.push({ ...photo, ...(await drive.uploadFile({ activityId: a.id, folderName, name: photo.name, mime: photo.mime, buffer: photo.bytes })) });
    } catch {
      // Rollback Drive files yang sempat terupload sebelum request ini gagal di tengah jalan.
      await Promise.all(uploaded.map(u => drive.deleteFile(u.fileId)));
      fail(502, 'Gagal mengunggah ke Google Drive. Coba lagi sebentar.');
    }
    const created = atomic(() => uploaded.map(u => Number(db.prepare('INSERT INTO documentation(activityId,driveFileId,driveFolderId,name,mime,size,data) VALUES (?,?,?,?,?,?,?)').run(a.id, u.fileId, u.folderId, u.name, u.mime, u.bytes.length, JSON.stringify({ uploaderId: req.user.id, uploaderName: req.user.name, caption, createdAt: now() })).lastInsertRowid)));
    audit(req.user.id, 'documentation.add', 'activity', a.id, { count: created.length });
    res.status(201).json({ added: created.length, documentation: documentationRows(a.id) });
  });
  // Stream langsung dari Google Drive ke browser tanpa pernah ditulis ke disk server.
  app.get('/api/documentation/:id/file', auth, async (req, res) => {
    const row = db.prepare('SELECT id,driveFileId,name,mime,activityId FROM documentation WHERE id=?').get(integer(req.params.id)) || fail(404, 'Dokumentasi tidak ditemukan.');
    activity(row.activityId); // 404 kalau kegiatan sudah tidak ada
    if (!drive.enabled) fail(503, 'Penyimpanan dokumentasi (Google Drive) belum dikonfigurasi di server.');
    res.set('Content-Security-Policy', "default-src 'none'; sandbox");
    res.set('Cache-Control', 'private, max-age=300');
    res.type(row.mime);
    try { await drive.streamFile(row.driveFileId, res, req.headers.range); } catch { if (!res.headersSent) fail(502, 'Gagal mengambil berkas dari Google Drive.'); else res.end(); }
  });
  app.delete('/api/documentation/:id', auth, changedPassword, async (req, res) => {
    const row = db.prepare('SELECT id,data,driveFileId,driveFolderId,activityId FROM documentation WHERE id=?').get(integer(req.params.id)) || fail(404, 'Dokumentasi tidak ditemukan.');
    const data = JSON.parse(row.data);
    const a = activity(row.activityId);
    if (!(req.user.role === 'superadmin' || data.uploaderId === req.user.id || manageActivity(req.user, a))) fail(403, 'Tidak berhak menghapus dokumentasi ini.');
    db.prepare('DELETE FROM documentation WHERE id=?').run(row.id);
    audit(req.user.id, 'documentation.delete', 'activity', Number(row.activityId), { documentationId: Number(row.id) });
    // Hapus foto dari Drive, dan kalau itu foto terakhir di folder kegiatan ini,
    // folder yang jadi kosong ikut dihapus juga (tidak ditinggal nganggur).
    if (drive.enabled) await drive.deleteFileAndEmptyFolder(row.driveFileId, row.driveFolderId, Number(row.activityId));
    res.json({ ok: true });
  });

  const transactionView = row => ({ ...row, createdByName: user(row.createdBy)?.name || row.createdByName, files: db.prepare("SELECT id,name,mime FROM files WHERE kind='finance' AND entityId=? ORDER BY id").all(row.id) });
  const activeTransactions = () => all('transactions').filter(row => !row.deletedAt);
  app.get('/api/finance', auth, (req, res) => {
    const transactions = activeTransactions().map(transactionView);
    const income = transactions.filter(t => t.type === 'income').reduce((sum, t) => sum + t.amount, 0);
    const expense = transactions.filter(t => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0);
    const canManage = Boolean(financeManager(req.user));
    const deletedTransactions = canManage ? all('transactions').filter(row => row.deletedAt).map(transactionView) : undefined;
    res.json({ income, expense, balance: income - expense, transactions, ...(canManage ? { deletedTransactions } : {}), canManage });
  });
  const financeAccess = (req, res, next) => financeManager(req.user) ? next() : res.status(403).json({ error: 'Hanya bendahara atau superadmin dapat mengelola anggaran.' });
  function financeWrite(req, res) {
    const old = req.params.id ? get('transactions', integer(req.params.id)) || fail(404, 'Transaksi tidak ditemukan.') : null;
    if (old?.deletedAt) fail(404, 'Transaksi tidak ditemukan.');
    const source = { ...old, ...req.body };
    const data = { type: choice(source.type, ['income', 'expense'], 'Jenis transaksi'), amount: integer(source.amount, 'Nominal'), title: text(source.title, 'Judul', 200, true), category: text(source.category, 'Kategori', 100, true), date: text(source.date, 'Tanggal', 10, true), programId: programId(source.programId), notes: text(source.notes, 'Catatan', 10000) };
    if (!/^\d{4}-\d\d-\d\d$/.test(data.date) || !Number.isFinite(Date.parse(data.date)) || new Date(data.date).toISOString().slice(0, 10) !== data.date) fail(400, 'Tanggal transaksi tidak valid.');
    const total = activeTransactions().filter(t => t.id !== old?.id && t.type === data.type).reduce((sum, t) => sum + BigInt(t.amount), BigInt(data.amount));
    if (total > BigInt(Number.MAX_SAFE_INTEGER)) fail(400, 'Total transaksi melampaui batas nominal aman.');
    const incoming = (req.files || []).map(f => validateFile(f, { allowPDF: true }));
    const removing = list(req.body.removeFileIds ?? [], 'Berkas dihapus').map(id => integer(id));
    const existing = old ? transactionView(old).files : [];
    if (removing.some(id => !existing.some(f => f.id === id))) fail(400, 'Berkas bukan milik transaksi ini.');
    if (existing.length - removing.length + incoming.length > 3) fail(400, 'Maksimal 3 bukti per transaksi.');
    const result = atomic(() => {
      const updatedAt = new Date(Math.max(Date.now(), old ? Date.parse(old.updatedAt) + 1 : 0)).toISOString();
      const payload = { ...old, ...data, updatedAt, createdAt: old?.createdAt || now(), createdBy: old?.createdBy || req.user.id, createdByName: old?.createdByName || req.user.name };
      const saved = old ? update('transactions', old.id, payload) : insert('transactions', payload);
      for (const id of removing) db.prepare('DELETE FROM files WHERE id=?').run(id);
      for (const file of incoming) saveFile(file, 'finance', saved.id);
      const view = transactionView(saved);
      audit(req.user.id, old ? 'finance.update' : 'finance.create', 'finance', saved.id, { before: old ? { ...old, files: existing } : null, after: view });
      return view;
    });
    res.status(old ? 200 : 201).json(result);
  }
  app.post('/api/finance', auth, changedPassword, financeAccess, uploadReceipts.array('receipts', 3), financeWrite);
  app.patch('/api/finance/:id', auth, changedPassword, financeAccess, uploadReceipts.array('receipts', 3), financeWrite);
  app.delete('/api/finance/:id', auth, changedPassword, financeAccess, (req, res) => {
    const row = get('transactions', integer(req.params.id)) || fail(404, 'Transaksi tidak ditemukan.');
    if (row.deletedAt) fail(409, 'Transaksi sudah berada di sampah.');
    const after = { ...row, deletedAt: now(), deletedBy: req.user.id, deletedByName: req.user.name };
    atomic(() => {
      update('transactions', row.id, after);
      audit(req.user.id, 'finance.soft_delete', 'finance', row.id, { before: transactionView(row), after });
    });
    res.json({ ok: true });
  });
  app.post('/api/finance/:id/restore', auth, changedPassword, financeAccess, (req, res) => {
    const row = get('transactions', integer(req.params.id)) || fail(404, 'Transaksi tidak ditemukan.');
    if (!row.deletedAt) fail(409, 'Transaksi tidak berada di sampah.');
    const { deletedAt, deletedBy, deletedByName, ...restored } = row;
    const after = { ...restored, updatedAt: now() };
    const saved = atomic(() => {
      const value = update('transactions', row.id, after);
      audit(req.user.id, 'finance.restore', 'finance', row.id, { before: row, after: value });
      return value;
    });
    res.json(transactionView(saved));
  });
  app.delete('/api/finance/:id/permanent', auth, changedPassword, financeAccess, (req, res) => {
    const row = get('transactions', integer(req.params.id)) || fail(404, 'Transaksi tidak ditemukan.');
    if (!row.deletedAt) fail(409, 'Pindahkan transaksi ke sampah sebelum menghapus permanen.');
    const before = transactionView(row);
    atomic(() => {
      db.prepare("DELETE FROM files WHERE kind='finance' AND entityId=?").run(row.id);
      db.prepare('DELETE FROM transactions WHERE id=?').run(row.id);
      audit(req.user.id, 'finance.hard_delete', 'finance', row.id, { before });
    });
    res.json({ ok: true });
  });
  const auditRows = where => db.prepare(`SELECT a.*,u.data AS actorData FROM audit a LEFT JOIN users u ON u.id=a.actorId ${where} ORDER BY a.id DESC LIMIT 500`).all().map(({ actorData, details, ...row }) => ({ ...row, actorName: actorData ? JSON.parse(actorData).name : null, details: JSON.parse(details) }));
  app.get('/api/finance/audit', auth, (req, res) => { if (!privileged(req.user)) fail(403, 'Hanya BPH atau superadmin dapat melihat audit.'); res.json(auditRows("WHERE a.entityType='finance'")); });
  app.get('/api/audit', auth, admin, (req, res) => res.json(auditRows('')));

  function editableUser(body, old = {}) {
    const source = { ...old, ...body };
    const role = choice(source.role, ['superadmin', 'bph', 'member', 'iot'], 'Peran');
    const username = text(source.username, 'Username', 80, true).toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{2,79}$/.test(username)) fail(400, 'Username harus 3–80 huruf kecil, angka, titik, garis bawah, atau tanda hubung.');
    const programIds = list(source.programIds ?? [], 'Keanggotaan program').map(programId);
    const coordinatorProgramIds = list(source.coordinatorProgramIds ?? [], 'Koordinator program').map(programId);
    if ([...programIds, ...coordinatorProgramIds].includes(null)) fail(400, 'Program tidak valid.');
    if (coordinatorProgramIds.some(id => !programIds.includes(id))) fail(400, 'Koordinator harus menjadi anggota program terkait.');
    const bphTitle = role === 'bph' ? text(source.bphTitle, 'Jabatan BPH', 100, true) : null;
    if (role === 'bph' && !['Ketua KKN', 'Wakil Ketua KKN', 'Sekretaris 1', 'Sekretaris 2', 'Bendahara 1', 'Bendahara 2'].includes(bphTitle)) fail(400, 'Jabatan BPH tidak valid.');
    const division = source.division ? text(source.division, 'Divisi', 100) : null;
    if (division && !['Divisi Acara', 'Divisi HUMAS', 'Divisi PDD', 'Divisi Logistik'].includes(division)) fail(400, 'Divisi tidak valid.');
    if (source.active !== undefined && typeof source.active !== 'boolean') fail(400, 'Status aktif tidak valid.');
    return { name: text(source.name, 'Nama', 200, true), username, role, bphTitle, division, programIds, coordinatorProgramIds, active: source.active ?? true };
  }
  app.get('/api/users', auth, admin, (req, res) => res.json(users()));
  app.post('/api/users', auth, changedPassword, admin, (req, res) => {
    const data = editableUser(req.body);
    const password = hashPassword(passwordValid(req.body.password));
    if (db.prepare('SELECT id FROM users WHERE username=? COLLATE NOCASE').get(data.username)) fail(409, 'Username telah digunakan.');
    const result = atomic(() => {
      const payload = { ...data, title: data.bphTitle || 'Anggota', mustChangePassword: true, createdAt: now(), updatedAt: now() };
      const id = Number(db.prepare('INSERT INTO users(username,password,data) VALUES (?,?,?)').run(data.username, password, JSON.stringify(payload)).lastInsertRowid);
      audit(req.user.id, 'user.create', 'user', id, { ...data }); return user(id);
    });
    res.status(201).json(result);
  });
  app.patch('/api/users/:id', auth, changedPassword, admin, (req, res) => {
    const old = user(integer(req.params.id)) || fail(404, 'Pengguna tidak ditemukan.');
    const data = editableUser(req.body, old);
    if (old.role === 'superadmin' && old.active && (data.role !== 'superadmin' || !data.active) && users().filter(u => u.active && u.role === 'superadmin').length <= 1) fail(400, 'Superadmin aktif terakhir tidak dapat dinonaktifkan atau diturunkan.');
    const collision = db.prepare('SELECT id FROM users WHERE username=? COLLATE NOCASE AND id<>?').get(data.username, old.id);
    if (collision) fail(409, 'Username telah digunakan.');
    const saved = atomic(() => {
      db.prepare('UPDATE users SET username=? WHERE id=?').run(data.username, old.id);
      const result = update('users', old.id, { ...old, ...data, title: data.bphTitle || (old.role !== 'bph' && old.division === data.division ? old.title : 'Anggota'), updatedAt: now() });
      if (!data.active) db.prepare('DELETE FROM sessions WHERE userId=?').run(old.id);
      audit(req.user.id, 'user.update', 'user', old.id, { before: old, after: result }); return result;
    });
    res.json(saved);
  });
  app.post('/api/users/:id/reset-password', auth, changedPassword, admin, (req, res) => {
    const old = user(integer(req.params.id)) || fail(404, 'Pengguna tidak ditemukan.');
    const password = hashPassword(passwordValid(req.body.newPassword));
    atomic(() => {
      db.prepare('UPDATE users SET password=? WHERE id=?').run(password, old.id);
      update('users', old.id, { ...old, mustChangePassword: true, updatedAt: now() });
      db.prepare('DELETE FROM sessions WHERE userId=?').run(old.id);
      audit(req.user.id, 'password.reset', 'user', old.id);
    });
    res.json({ ok: true });
  });

  const attendanceReportAccess = viewer => privileged(viewer) || Boolean(viewer?.coordinatorProgramIds?.length);
  app.get('/api/attendance/summary', auth, (req, res) => {
    if (!attendanceReportAccess(req.user)) fail(403, 'Rekap kehadiran hanya tersedia untuk BPH, superadmin, dan koordinator program kerja.');
    res.json(attendanceSummary(req.query, req.user));
  });
  app.get('/api/export/attendance-summary', auth, async (req, res) => {
    if (!attendanceReportAccess(req.user)) fail(403, 'Export rekap kehadiran hanya tersedia untuk BPH, superadmin, dan koordinator program kerja.');
    const report = attendanceSummary(req.query, req.user);
    const rows = report.members.map((member, index) => ({
      no: index + 1,
      name: member.name,
      username: member.username,
      role: member.role,
      division: member.division || '-',
      eligible: member.eligibleCount,
      assessed: member.assessedCount,
      hadir: member.counts.hadir,
      izin: member.counts.izin,
      sakit: member.counts.sakit,
      alpa: member.counts.alpa,
      pending: member.counts.pending,
      rejected: member.counts.rejected,
      open: member.counts.open,
      rate: member.attendanceRate === null ? '-' : `${member.attendanceRate}%`,
    }));
    await sendReport(res, 'xlsx', 'rekap-kehadiran-anggota', 'Rekap Kehadiran', [
      ['No.', 'no', 8], ['Nama', 'name', 35], ['Username', 'username', 24], ['Peran', 'role', 24], ['Divisi', 'division', 24],
      ['Kegiatan Wajib', 'eligible', 16], ['Sudah Dinilai', 'assessed', 16], ['Hadir', 'hadir', 12], ['Izin', 'izin', 12], ['Sakit', 'sakit', 12],
      ['Alpa', 'alpa', 12], ['Menunggu Review', 'pending', 18], ['Ditolak', 'rejected', 12], ['Belum Absen (Deadline Terbuka)', 'open', 28], ['Persentase Kehadiran', 'rate', 22],
    ], rows);
  });

  const exportFormat = req => choice(req.query.format || 'xlsx', ['xlsx', 'pdf'], 'Format');
  app.get('/api/export/attendance', auth, async (req, res) => {
    const format = exportFormat(req);
    const event = req.query.activityId ? activity(req.query.activityId) : null;
    let subjectId = req.query.userId ? integer(req.query.userId) : null;
    const wide = privileged(req.user) || (event && event.creatorId === req.user.id);
    if (!wide) {
      if (subjectId && subjectId !== req.user.id) fail(403, 'Hanya dapat mengunduh absensi sendiri.');
      subjectId = req.user.id;
    }
    if (subjectId && !user(subjectId)) fail(404, 'Pengguna tidak ditemukan.');
    const rows = [];
    const activities = event ? [event] : all('activities');
    for (const a of activities) {
      const submitted = db.prepare('SELECT id,data FROM attendance WHERE activityId=?').all(a.id).map(unpack);
      const ids = event ? [...new Set([...users().filter(u => eligible(u, a)).map(u => u.id), ...submitted.map(r => r.userId)])] : submitted.map(r => r.userId);
      for (const id of ids) {
        if (subjectId && id !== subjectId) continue;
        const row = submitted.find(r => r.userId === id);
        rows.push({ activity: a.title, user: user(id)?.name || row?.userName, kind: row?.kind || '-', status: row?.status || 'belum mengisi', confirmed: row?.status === 'approved' ? row.kind : '-', reason: row?.reason || '', submitted: wib(row?.submittedAt), reviewed: wib(row?.reviewedAt), reviewer: row?.reviewerId ? user(row.reviewerId)?.name : '', rejection: row?.rejectionReason || '' });
      }
    }
    await sendReport(res, format, 'rekap-absensi', 'Rekap Absensi', [['Kegiatan', 'activity', 35], ['Nama', 'user', 35], ['Pengajuan', 'kind'], ['Status Persetujuan', 'status'], ['Kehadiran Terverifikasi', 'confirmed'], ['Alasan', 'reason', 40], ['Dikirim (WIB)', 'submitted', 28], ['Ditinjau (WIB)', 'reviewed', 28], ['Peninjau', 'reviewer', 30], ['Alasan Penolakan', 'rejection', 40]], rows);
  });
  app.get('/api/export/finance', auth, async (req, res) => {
    const format = exportFormat(req);
    const filter = req.query.programId ? programId(req.query.programId) : null;
    const programs = programRows();
    const rows = activeTransactions().filter(t => !filter || t.programId === filter).map(t => ({ ...t, program: programs.find(p => p.id === t.programId)?.name || 'Umum', createdByName: user(t.createdBy)?.name || t.createdByName, updatedAt: wib(t.updatedAt) }));
    await sendReport(res, format, 'rekap-anggaran', 'Rekap Anggaran', [['Tanggal', 'date'], ['Jenis', 'type'], ['Judul', 'title', 40], ['Kategori', 'category'], ['Nominal (IDR)', 'amount'], ['Program', 'program', 35], ['Catatan', 'notes', 40], ['Diperbarui (WIB)', 'updatedAt', 28], ['Dicatat oleh', 'createdByName', 30]], rows);
  });

  // --- Rute IoT ---------------------------------------------------------
  // CRUD perangkat: superadmin/BPH (privileged) ATAU akun berperan 'iot'
  // (akun khusus portal vg.sulingkarya.site) yang mengelola.
  app.get('/api/iot/devices', auth, (req, res) => {
    if (!canManageIot(req.user)) fail(403, 'Hanya pengurus atau akun IoT yang dapat mengelola perangkat IoT.');
    res.json(db.prepare('SELECT id,data FROM iot_devices ORDER BY id').all().map(deviceView));
  });
  app.post('/api/iot/devices', auth, changedPassword, (req, res) => {
    if (!canManageIot(req.user)) fail(403, 'Hanya pengurus atau akun IoT yang dapat mengelola perangkat IoT.');
    const token = deviceToken();
    // Token juga disimpan plain text di kolom data (selain tokenHash untuk
    // lookup cepat saat device polling) supaya pengurus bisa melihatnya lagi
    // kapan saja lewat tombol "Lihat token", tidak hanya sekali saat dibuat.
    const data = { ...editableDevice(req.body, null), token, createdAt: now(), updatedAt: now(), lastSeenAt: null, lastReportedState: null };
    const result = atomic(() => {
      const inserted = db.prepare('INSERT INTO iot_devices(tokenHash,data) VALUES (?,?)').run(digest(token), JSON.stringify(data));
      return db.prepare('SELECT id,data FROM iot_devices WHERE id=?').get(Number(inserted.lastInsertRowid));
    });
    audit(req.user.id, 'iot_device.create', 'iot_device', Number(result.id), { name: data.name });
    res.json({ ...deviceView(result), token });
  });
  app.put('/api/iot/devices/:id', auth, changedPassword, (req, res) => {
    if (!canManageIot(req.user)) fail(403, 'Hanya pengurus atau akun IoT yang dapat mengelola perangkat IoT.');
    const row = iotDevice(req.params.id);
    const existing = JSON.parse(row.data);
    const data = { ...existing, ...editableDevice(req.body, existing), updatedAt: now() };
    db.prepare('UPDATE iot_devices SET data=? WHERE id=?').run(JSON.stringify(data), row.id);
    audit(req.user.id, 'iot_device.update', 'iot_device', Number(row.id), { mode: data.mode });
    res.json(deviceView({ id: row.id, data: JSON.stringify(data) }));
  });
  app.post('/api/iot/devices/:id/regenerate-token', auth, changedPassword, (req, res) => {
    if (!canManageIot(req.user)) fail(403, 'Hanya pengurus atau akun IoT yang dapat mengelola perangkat IoT.');
    const row = iotDevice(req.params.id);
    const existing = JSON.parse(row.data);
    const token = deviceToken();
    const data = { ...existing, token };
    db.prepare('UPDATE iot_devices SET tokenHash=?, data=? WHERE id=?').run(digest(token), JSON.stringify(data), row.id);
    audit(req.user.id, 'iot_device.regenerate_token', 'iot_device', Number(row.id), {});
    res.json({ ...deviceView({ id: row.id, data: JSON.stringify(data) }), token });
  });
  // Lihat ulang token perangkat (plain text, tersimpan di kolom data) --
  // dipakai tombol "Lihat token" di halaman web, tidak perlu regenerasi.
  app.get('/api/iot/devices/:id/token', auth, (req, res) => {
    if (!canManageIot(req.user)) fail(403, 'Hanya pengurus atau akun IoT yang dapat mengelola perangkat IoT.');
    const row = iotDevice(req.params.id);
    const data = JSON.parse(row.data);
    audit(req.user.id, 'iot_device.view_token', 'iot_device', Number(row.id), {});
    res.json({ token: data.token || null });
  });
  app.delete('/api/iot/devices/:id', auth, changedPassword, (req, res) => {
    if (!canManageIot(req.user)) fail(403, 'Hanya pengurus atau akun IoT yang dapat mengelola perangkat IoT.');
    const row = iotDevice(req.params.id);
    db.prepare('DELETE FROM iot_devices WHERE id=?').run(row.id);
    audit(req.user.id, 'iot_device.delete', 'iot_device', Number(row.id), {});
    res.json({ ok: true });
  });
  app.get('/api/iot/devices/:id/events', auth, (req, res) => {
    if (!canManageIot(req.user)) fail(403, 'Hanya pengurus atau akun IoT yang dapat mengelola perangkat IoT.');
    const row = iotDevice(req.params.id);
    const events = db.prepare('SELECT id,data,createdAt FROM iot_events WHERE deviceId=? ORDER BY id DESC LIMIT 50').all(row.id).map(e => ({ id: Number(e.id), ...JSON.parse(e.data), createdAt: e.createdAt }));
    res.json(events);
  });

  // Endpoint khusus firmware ESP32 -- auth via token perangkat (header
  // X-Device-Token), BUKAN sesi login seperti rute lain. Device polling
  // berkala ke sini membawa token-nya; server membalas state yang SEHARUSNYA
  // berlaku sekarang (dihitung dari mode tersimpan), device yang menerapkan.
  const iotDeviceLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: req => req.get('x-device-token') || ipKeyGenerator(req.ip), message: { error: 'Terlalu banyak permintaan.' } });
  const authDevice = (req, res, next) => {
    const token = req.get('x-device-token');
    if (typeof token !== 'string' || !token || token.length > 200) return res.status(401).json({ error: 'Token perangkat tidak valid.' });
    const row = db.prepare('SELECT id,data FROM iot_devices WHERE tokenHash=?').get(digest(token));
    if (!row) return res.status(401).json({ error: 'Token perangkat tidak dikenali.' });
    req.device = { id: Number(row.id), data: JSON.parse(row.data) };
    next();
  };
  app.get('/api/iot/command', iotDeviceLimiter, authDevice, (req, res) => {
    const { id, data } = req.device;
    const state = computeDeviceState(data);
    const updated = { ...data, lastSeenAt: now(), lastReportedState: state };
    db.prepare('UPDATE iot_devices SET data=? WHERE id=?').run(JSON.stringify(updated), id);
    res.json({ state, mode: data.mode, cycle: data.mode === 'cycle' ? data.cycle : undefined, pollIntervalSeconds: 5 });
  });
  app.post('/api/iot/report', iotDeviceLimiter, authDevice, (req, res) => {
    const { id, data } = req.device;
    const actualState = choice(req.body.state, ['on', 'off'], 'Status');
    db.prepare('UPDATE iot_devices SET data=? WHERE id=?').run(JSON.stringify({ ...data, lastSeenAt: now() }), id);
    db.prepare('INSERT INTO iot_events(deviceId,data,createdAt) VALUES (?,?,?)').run(id, JSON.stringify({ actualState }), now());
    res.json({ ok: true });
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));
  app.use(express.static(path.join(root, 'dist'), { index: false, dotfiles: 'deny' }));
  app.get('/{*path}', (req, res, next) => {
    if (!req.accepts('html')) return next();
    // Dua bundle frontend dari satu build Vite (lihat vite.config.js) --
    // portal IoT standalone mendapat index-iot.html di subdomainnya sendiri,
    // ruang tim utama tetap index.html di domain utama.
    const requestHost = (req.get('host') || '').split(':')[0].toLowerCase();
    const htmlFile = requestHost === iotPortalHost ? 'dist/index-iot.html' : 'dist/index.html';
    res.sendFile(path.join(root, htmlFile), error => { if (error) next(error); });
  });
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof multer.MulterError) return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'Ukuran berkas melampaui batas maksimal yang diizinkan.' : 'Jumlah berkas atau field unggahan tidak valid.' });
    const status = error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status === 500) console.error('Backend error:', error.code || error.name);
    res.status(status).json({ error: status === 500 ? 'Terjadi kesalahan internal.' : error.message });
  });
  return app;
}
