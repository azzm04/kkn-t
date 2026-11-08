import { DatabaseSync } from 'node:sqlite';
import { scryptSync, randomBytes } from 'node:crypto';

const dbPath = process.env.DB_PATH || '/app/data/runtime/kknt.sqlite';
const newPassword = process.argv[2];
if (!newPassword) {
  console.error('Usage: node reset-all-passwords.mjs <newPassword>');
  process.exit(1);
}

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

const db = new DatabaseSync(dbPath);
const users = db.prepare('SELECT id, data FROM users').all();
const hashed = hashPassword(newPassword);

db.exec('BEGIN IMMEDIATE');
try {
  for (const row of users) {
    const data = JSON.parse(row.data);
    data.mustChangePassword = true;
    data.updatedAt = new Date().toISOString();
    db.prepare('UPDATE users SET password=?, data=? WHERE id=?').run(hashed, JSON.stringify(data), row.id);
  }
  db.exec('COMMIT');
} catch (e) {
  db.exec('ROLLBACK');
  throw e;
}

console.log(`Reset password for ${users.length} users.`);
