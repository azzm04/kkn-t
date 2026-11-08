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
  clientFilePath = process.env.GOOGLE_OAUTH_CLIENT_FILE || path.join(root, 'secrets/google-oauth-client.json'),
  tokenFilePath = process.env.GOOGLE_OAUTH_TOKEN_FILE || path.join(root, 'secrets/google-oauth-token.json'),
  rootFolderId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID,
} = {}) {
  const enabled = Boolean(rootFolderId) && existsSync(clientFilePath) && existsSync(tokenFilePath);
  if (!enabled) {
    // Integrasi tidak dikonfigurasi (mis. di lingkungan test/dev tanpa credential) —
    // panggilan apa pun langsung gagal rapi, pemanggil (app.mjs) harus mengecek `enabled` dulu.
    return { enabled: false };
  }
  // OAuth2 atas nama akun Google pemilik folder (bukan service account — service
  // account tidak punya kuota penyimpanan sendiri untuk membuat file baru).
  const { client_id, client_secret } = JSON.parse(readFileSync(clientFilePath, 'utf8'));
  const { refresh_token } = JSON.parse(readFileSync(tokenFilePath, 'utf8'));
  const auth = new google.auth.OAuth2(client_id, client_secret);
  auth.setCredentials({ refresh_token });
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

  async function streamFile(fileId, res, range) {
    // HTTP Range diperlukan browser (khususnya di HP) untuk memutar video —
    // tanpa ini banyak browser mobile menolak memainkan video sama sekali.
    const options = range ? { headers: { Range: range } } : {};
    const response = await drive.files.get({ fileId, alt: 'media' }, { responseType: 'stream', ...options });
    res.set('Accept-Ranges', 'bytes');
    if (range && response.status === 206) {
      res.status(206);
      const contentRange = response.headers.get('content-range');
      const contentLength = response.headers.get('content-length');
      if (contentRange) res.set('Content-Range', contentRange);
      if (contentLength) res.set('Content-Length', contentLength);
    }
    await new Promise((resolve, reject) => {
      response.data.on('end', resolve).on('error', reject).pipe(res);
    });
  }

  async function deleteFile(fileId) {
    // Hapus lewat trash, bukan permanent delete — tetap bisa di-restore
    // manual lewat Drive kalau terjadi kesalahan penghapusan.
    await drive.files.update({ fileId, requestBody: { trashed: true } }).catch(() => {});
  }

  // Hapus file dokumentasi, lalu kalau itu file TERAKHIR di folder kegiatannya,
  // folder yang jadi kosong itu ikut dihapus juga (bukan ditinggal nganggur).
  async function deleteFileAndEmptyFolder(fileId, folderId, activityId) {
    await deleteFile(fileId);
    folderCache.delete(activityId); // cache folderId lama bisa jadi folder yang baru saja dihapus
    try {
      const remaining = await drive.files.list({ q: `'${folderId}' in parents and trashed=false`, fields: 'files(id)', pageSize: 1 });
      if (!remaining.data.files?.length) await drive.files.update({ fileId: folderId, requestBody: { trashed: true } });
    } catch {
      // Gagal cek/hapus folder kosong bukan error fatal — foto sudah terhapus,
      // folder nganggur paling buruk dibersihkan manual nanti.
    }
  }

  return { enabled: true, uploadFile, streamFile, deleteFile, deleteFileAndEmptyFolder };
}
