# Firmware ESP32 — Pompa Vertical Garden

## Alur singkat

1. Buat perangkat di web: login sebagai BPH/superadmin → **Perangkat IoT** →
   **Tambah perangkat**. Beri nama, pilih mode awal (boleh "Mati terus" dulu).
2. Setelah disimpan, **token perangkat muncul SEKALI** (`dev_xxxxx...`). Catat
   sekarang — kalau hilang, harus klik "Buat ulang token" (token lama langsung
   mati).
3. Buka `esp32-pompa-vertical-garden.ino` di Arduino IDE, isi bagian yang
   ditandai di paling atas file:
   - `USE_WPA2_ENTERPRISE` — `true` kalau pakai WiFi kampus (UNDIPConnect/
     eduroam, minta username+password saat connect dari HP). `false` kalau
     pakai WiFi rumah/kos/hotspot HP biasa (1 password untuk semua orang).
   - Kalau `true`: isi `WIFI_SSID`, `EAP_IDENTITY`/`EAP_USERNAME` (biasanya
     NIM/username UNDIPConnect kamu), `EAP_PASSWORD`.
   - Kalau `false`: isi `WIFI_SSID` / `WIFI_PASSWORD` biasa.
   - `DEVICE_TOKEN` (dari langkah 2)
   - `RELAY_PIN` (sesuaikan wiring)
4. Install library **ArduinoJson** (by Benoit Blanchon) lewat Library Manager.
5. Pilih board **ESP32 Dev Module**, upload.
6. Buka Serial Monitor (115200 baud) — harus muncul "WiFi tersambung" lalu
   polling berkala ke server.
7. Di halaman web, device akan muncul **Online** dalam ~5–10 detik setelah
   firmware mulai polling, dan status MENYALA/MATI mengikuti mode yang diatur.

## Wiring relay (modul relay 1-channel, aktif-LOW — paling umum)

```
ESP32 GPIO26  ----> IN   (modul relay)
ESP32 5V/VIN  ----> VCC  (modul relay)
ESP32 GND     ----> GND  (modul relay)
Pompa + PSU   ----> COM + NO (Normally Open) di sisi output relay
```

Kalau modul relay kamu ternyata aktif-HIGH (nyala saat sinyal HIGH, bukan
LOW), tukar nilai `RELAY_ON_LEVEL`/`RELAY_OFF_LEVEL` di kode.

## Cara kerja mode (diatur dari web, bukan dari firmware)

- **Mati terus** — relay selalu OFF.
- **Nyala terus** — relay selalu ON.
- **Siklus berulang** — nyala X detik, mati Y detik, berulang terus menerus
  selama mode ini aktif (misal nyala 10 detik tiap 1 jam → onSeconds=10,
  offSeconds=3590).
- **Jadwal jam** — nyala otomatis di rentang jam tertentu (WIB), bisa lebih
  dari satu rentang per hari (misal 06:00–06:15 dan 17:00–17:15).

Firmware TIDAK perlu diubah untuk mengganti mode — cukup atur ulang lewat
halaman web, device akan mengikuti dalam satu siklus polling (±5 detik).

## WiFi kampus (WPA2-Enterprise / UNDIPConnect, eduroam)

Firmware ini sudah mendukung WPA2-Enterprise (protokol PEAP/MSCHAPv2, yang
paling umum dipakai kampus). Set `USE_WPA2_ENTERPRISE = true` dan isi
`EAP_IDENTITY`/`EAP_USERNAME`/`EAP_PASSWORD` dengan kredensial UNDIPConnect
kamu (biasanya sama dengan identity & username).

Kalau gagal connect dengan username polos, coba tambahkan domain kampus,
misalnya `nim@students.undip.ac.id`, sesuai aturan WiFi kampus.

**Catatan penting:** ini HANYA berlaku untuk WiFi yang minta username+
password (WPA2-Enterprise). Kalau WiFi kampus justru pakai **captive
portal** (connect tanpa password, tapi harus buka browser & klik "Setuju"
dulu), ESP32 tetap TIDAK BISA dipakai dengan skema apa pun — harus pakai
WiFi lain (hotspot HP, atau WiFi rumah/kos dengan password tunggal).

## Troubleshooting

- **Device selalu "Offline" di web** → ESP32 belum berhasil polling. Cek
  Serial Monitor: WiFi konek? Token benar (401 = token salah/kedaluwarsa)?
- **WPA2-Enterprise gagal connect terus** → cek lagi username/password di
  Serial Monitor (biasanya kelihatan error auth), coba format username
  dengan/tanpa domain kampus, pastikan `USE_WPA2_ENTERPRISE` benar `true`.
- **Relay menyala terbalik (ON saat seharusnya OFF)** → tukar
  `RELAY_ON_LEVEL`/`RELAY_OFF_LEVEL`.
- **Status di web benar tapi pompa tidak menyala** → cek wiring relay/catu
  daya pompa, bukan masalah software.
