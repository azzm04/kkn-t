import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

export const now = () => new Date().toISOString();
export const digest = value => createHash('sha256').update(value).digest('hex');
export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
export function checkPassword(password, encoded) {
  const [salt, hash] = encoded.split(':');
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}
export function openStore(dataDir, rosterPath) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  chmodSync(dataDir, 0o700);
  const dbPath = path.join(dataDir, 'kknt.sqlite');
  const db = new DatabaseSync(dbPath);
  chmodSync(dbPath, 0o600);
  // Migrasi: skema documentation lama (foto disimpan sebagai BLOB via FK files.fileId,
  // lalu interim sebelum driveFolderId ada) diganti jadi skema penuh Drive. Tabel lama
  // selalu kosong di semua instalasi yang pernah berjalan sampai migrasi ini dibuat,
  // jadi drop aman tanpa kehilangan data nyata — bukan migrasi data, hanya penggantian skema kosong.
  const hasLegacyFileId = db.prepare("SELECT 1 FROM pragma_table_info('documentation') WHERE name='fileId'").get();
  const hasDriveFolderId = db.prepare("SELECT 1 FROM pragma_table_info('documentation') WHERE name='driveFolderId'").get();
  const tableExists = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='documentation'").get();
  if (tableExists && (hasLegacyFileId || !hasDriveFolderId)) {
    const count = db.prepare('SELECT COUNT(*) n FROM documentation').get().n;
    if (count === 0) db.exec('DROP TABLE documentation');
    // else: ada data lama dari instalasi yang sempat dipakai sebelum migrasi ini —
    // tidak didrop otomatis, biarkan gagal terlihat jelas daripada diam-diam kehilangan data.
  }
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, password TEXT NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS programs(id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS activities(id INTEGER PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS attendance(id INTEGER PRIMARY KEY, activityId INTEGER NOT NULL REFERENCES activities(id), userId INTEGER NOT NULL REFERENCES users(id), data TEXT NOT NULL, UNIQUE(activityId,userId));
    CREATE TABLE IF NOT EXISTS transactions(id INTEGER PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY, userId INTEGER NOT NULL REFERENCES users(id), activityId INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE, data TEXT NOT NULL, readAt TEXT);
    CREATE TABLE IF NOT EXISTS documentation(id INTEGER PRIMARY KEY, activityId INTEGER NOT NULL REFERENCES activities(id), driveFileId TEXT NOT NULL, driveFolderId TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS files(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, entityId INTEGER NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, bytes BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, userId INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, actorId INTEGER REFERENCES users(id), action TEXT NOT NULL, entityType TEXT NOT NULL, entityId INTEGER, details TEXT NOT NULL, createdAt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS iot_devices(id INTEGER PRIMARY KEY, tokenHash TEXT NOT NULL UNIQUE, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS iot_events(id INTEGER PRIMARY KEY, deviceId INTEGER NOT NULL REFERENCES iot_devices(id) ON DELETE CASCADE, data TEXT NOT NULL, createdAt TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS attendance_user ON attendance(userId);
    CREATE INDEX IF NOT EXISTS notifications_user_created ON notifications(userId,id DESC);
    CREATE INDEX IF NOT EXISTS notifications_unread ON notifications(userId,readAt);
    CREATE INDEX IF NOT EXISTS documentation_activity ON documentation(activityId);
    CREATE INDEX IF NOT EXISTS files_entity ON files(kind,entityId);
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
    CREATE INDEX IF NOT EXISTS iot_events_device_created ON iot_events(deviceId,id DESC);`);
  const atomic = fn => { db.exec('BEGIN IMMEDIATE'); try { const value = fn(); db.exec('COMMIT'); return value; } catch (error) { db.exec('ROLLBACK'); throw error; } };
  if (!db.prepare("SELECT value FROM metadata WHERE key='bootstrapped'").get()) {
    const roster = JSON.parse(readFileSync(rosterPath, 'utf8'));
    const credentials = [];
    atomic(() => {
      for (const p of roster.programs) db.prepare('INSERT INTO programs(id,name) VALUES (?,?)').run(p.id, p.name);
      for (const source of roster.users) {
        const password = randomBytes(18).toString('base64url');
        const user = { ...source, active: true, mustChangePassword: true, createdAt: now(), updatedAt: now() };
        db.prepare('INSERT INTO users(username,password,data) VALUES (?,?,?)').run(user.username, hashPassword(password), JSON.stringify(user));
        credentials.push([user.name, user.username, password]);
      }
      const csv = [['name', 'username', 'temporaryPassword'], ...credentials].map(row => row.map(v => `"${v.replaceAll('"', '""')}"`).join(',')).join('\n') + '\n';
      // Exclusive creation avoids overwriting the only copy of bootstrap credentials.
      writeFileSync(path.join(dataDir, 'initial-credentials.csv'), csv, { flag: 'wx', mode: 0o600 });
      db.prepare("INSERT INTO metadata(key,value) VALUES ('bootstrapped',?)").run(now());
    });
  }
  const unpack = row => row ? { ...JSON.parse(row.data), id: Number(row.id) } : null;
  const user = id => unpack(db.prepare('SELECT id,data FROM users WHERE id=?').get(id));
  const users = () => db.prepare('SELECT id,data FROM users ORDER BY id').all().map(unpack);
  const get = (table, id) => unpack(db.prepare(`SELECT id,data FROM ${table} WHERE id=?`).get(id));
  const all = table => db.prepare(`SELECT id,data FROM ${table} ORDER BY id DESC`).all().map(unpack);
  const insert = (table, value) => {
    const result = db.prepare(`INSERT INTO ${table}(data) VALUES (?)`).run(JSON.stringify(value));
    return get(table, Number(result.lastInsertRowid));
  };
  const update = (table, id, value) => { db.prepare(`UPDATE ${table} SET data=? WHERE id=?`).run(JSON.stringify(value), id); return get(table, id); };
  const audit = (actorId, action, entityType, entityId, details = {}) => db.prepare('INSERT INTO audit(actorId,action,entityType,entityId,details,createdAt) VALUES (?,?,?,?,?,?)').run(actorId, action, entityType, entityId, JSON.stringify(details), now());
  return { db, atomic, user, users, get, all, insert, update, audit, unpack };
}
