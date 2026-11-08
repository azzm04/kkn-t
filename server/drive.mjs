// Integrasi Google Drive untuk dokumentasi kegiatan.
// File foto/video dokumentasi TIDAK disimpan di server (database/disk) — hanya
// diteruskan (stream) dari form upload langsung ke Google Drive via service
// account, lalu server hanya menyimpan metadata kecil (fileId Drive, nama,
// mime, ukuran). Saat diminta lihat/download, server mengambil ulang dari
// Drive on-the-fly dan meneruskannya ke browser tanpa menulis ke disk.
import { google } from 'googleapis';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function createDrive({
  keyFilePath = process.env.GOOGLE_DRIVE_KEY_FILE || path.join(root, 'secrets/google-drive-service-account.json'),
  rootFolderId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID,
} = {}) {
  const enabled = Boolean(rootFolderId) && existsSync(keyFilePath);
  if (!enabled) {
    // Integrasi tidak dikonfigurasi (mis. di lingkungan test/dev tanpa credential) —
    // panggilan apa pun langsung gagal rapi, pemanggil (app.mjs) harus mengecek `enabled` dulu.
    return { enabled: false };
  }
  const credentials = JSON.parse(readFileSync(keyFilePath, 'utf8'));
  const auth = new google.auth.GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/drive'] });
  const drive = google.drive({ version: 'v3', auth });
  // Nama folder per kegiatan disanitasi: Drive mengizinkan hampir semua karakter,
  // tapi kita hindari karakter kontrol/garis miring agar tetap rapi dan portabel.
  const sanitizeFolderName = name => name.replace(/[\x00-\x1f\\/]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Kegiatan';

  // Cache folder kegiatan->Drive folderId agar tidak search-API berulang kali
  // untuk upload beruntun dalam waktu singkat (bukan persisten lintas-restart —
  // pemanggil tetap menyimpan folderId final di database sebagai source of truth).
  const folderCache = new Map();

  async function findOrCreateActivityFolder(activityId, folderName) {
    if (folderCache.has(activityId)) return folderCache.get(activityId);
    const safeName = sanitizeFolderName(folderName);
    const escaped = safeName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const query = `'${rootFolderId}' in parents and name='${escaped}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
    const existing = await drive.files.list({ q: query, fields: 'files(id,name)', pageSize: 1 });
    let folderId;
    if (existing.data.files?.length) {
      folderId = existing.data.files[0].id;
    } else {
      const created = await drive.files.create({
        requestBody: { name: safeName, mimeType: 'application/vnd.google-apps.folder', parents: [rootFolderId] },
        fields: 'id',
      });
      folderId = created.data.id;
    }
    folderCache.set(activityId, folderId);
    return folderId;
  }

  async function uploadFile({ activityId, folderName, name, mime, buffer }) {
    const folderId = await findOrCreateActivityFolder(activityId, folderName);
    const response = await drive.files.create({
      requestBody: { name, parents: [folderId] },
      media: { mimeType: mime, body: Readable.from(buffer) },
      fields: 'id,size',
    });
    return { fileId: response.data.id, folderId };
  }

  async function streamFile(fileId, res) {
    const response = await drive.files.get({ fileId, alt: 'media' }, { responseType: 'stream' });
    await new Promise((resolve, reject) => {
      response.data.on('end', resolve).on('error', reject).pipe(res);
    });
  }

  async function deleteFile(fileId) {
    // Hapus lewat trash, bukan permanent delete — service account tetap bisa
    // di-restore manual lewat Drive kalau terjadi kesalahan penghapusan.
    await drive.files.update({ fileId, requestBody: { trashed: true } }).catch(() => {});
  }

  return { enabled: true, uploadFile, streamFile, deleteFile };
}
