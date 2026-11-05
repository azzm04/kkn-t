# KKNT Pak Bima

Portal KKN hijau-krem: React + Vite, Express, SQLite persisten. Data awal berasal dari Excel pengguna: 30 anggota, 4 divisi, 7 proker. Kegiatan dan transaksi awal kosong; tidak ada data operasional rekaan.

## Lokal
Node.js 24 diperlukan untuk `node:sqlite`.

```sh
npm ci
npm run build
npm test
npm start
```

Aplikasi default di http://127.0.0.1:4311. Jangan expose login HTTP ke internet. Untuk akses dari komputer sendiri gunakan SSH tunnel:

```sh
ssh -L 4311:127.0.0.1:4311 jasa-raharja@HOST_VPS
```

Lalu buka http://localhost:4311. Ganti HOST_VPS dengan host SSH yang biasa digunakan. Tidak ada perubahan pada Nginx/SIGAP/domain yang dilakukan oleh project ini.

## Akun
Roster otomatis membuat akun saat database pertama kali diinisialisasi, nama pengguna berdasarkan dua kata awal nama. Superadmin: `azzam.syaiful`. Password acak awal disimpan dalam file privat `data/runtime/initial-credentials.csv` (izin 0600); jangan commit, publikasikan, atau kirim file seluruh akun ke grup. Distribusikan masing-masing akun secara privat lalu wajib ganti password. Superadmin hanya dapat RESET, tidak membaca password terbaru. File bootstrap bukan sinkronisasi password; hapus secara aman setelah distribusi selesai.

## Privasi
Publik hanya profil/struktur/proker/kegiatan. Anggaran dan bukti transaksi wajib login. Pengajuan absensi anggota hanya milik sendiri, bukti tidak berada di folder static. Pengelola berwenang dapat melakukan review sesuai scope. Tidak ada GPS. Hadir wajib JPG/PNG <=5 MiB, izin/sakit wajib alasan. Deadline dari waktu selesai +48 jam, override superadmin wajib alasan. Transaksi maksimal 3 bukti masing-masing <=5 MiB.

## Dokumen
- `SPEC.md`: kebutuhan dan kontrak API.
- `design-system/kknt-bima/MASTER.md`: hasil kurasi UI UX Pro Max.
- `data/roster.json`: data sumber deduplikasi. Angelica pada MD3 terdaftar sebagai koor dan anggota, dipetakan satu keanggotaan.

## Deployment dan backup
Docker/Compose disediakan sebagai opsi, bukan otomatis deploy. Gunakan reverse proxy HTTPS dan secure session cookie sebelum production. Atur origin sesuai domain; `client_max_body_size 20M` di blok Nginx HTTPS bila nanti dipasang agar 3 bukti file bisa diterima. Hanya bind host loopback, jangan ganggu layanan VPS lain.

Bukti file tersimpan sebagai BLOB dalam DB SQLite yang sama (bukan folder publik). Backup menggunakan SQLite online backup atau hentikan penulisan sebentar; jangan menyalin file DB aktif sendirian tanpa memperhitungkan WAL. Simpan cadangan terenkripsi di lokasi terpisah. Data runtime tidak termasuk source archive.
