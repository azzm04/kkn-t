/*
  Firmware ESP32 - Pompa Vertical Garden (kknt-bima IoT)
  ========================================================

  Cara kerja: ESP32 TIDAK pernah menerima koneksi masuk (device ada di
  belakang NAT WiFi rumah/kos/kampus). Sebaliknya, device ini yang secara
  berkala (polling) menghubungi server di sulingkarya.site untuk bertanya
  "state apa yang seharusnya sekarang?" -- server menjawab berdasarkan mode
  yang diatur lewat halaman web (Perangkat IoT -> Atur).

  SEBELUM UPLOAD, ISI BAGIAN DI BAWAH SESUAI JENIS WIFI YANG DIPAKAI:
    0. USE_WPA2_ENTERPRISE -- true kalau WiFi-nya tipe kampus (harus isi
       username + password, mis. UNDIPConnect/eduroam). false kalau WiFi
       rumah/kos/hotspot HP biasa (cukup 1 password untuk semua orang).
    1. WIFI_SSID -- nama WiFi (SSID).
       - WPA2-Enterprise: isi EAP_IDENTITY / EAP_USERNAME / EAP_PASSWORD.
       - WiFi biasa: isi WIFI_PASSWORD.
    2. DEVICE_TOKEN -- token yang didapat SEKALI saat device dibuat/
       diregenerasi di halaman web (https://sulingkarya.site/app/iot).
       Token berbentuk "dev_xxxxxxxxxxxxx".
    3. RELAY_PIN -- pin GPIO yang terhubung ke modul relay.

  CATATAN PENTING soal WiFi kampus:
    - WPA2-Enterprise (UNDIPConnect/eduroam) BISA dipakai lewat kode ini
      (pakai ESP-IDF WPA2-Enterprise API, protokol PEAP/MSCHAPv2 -- yang
      paling umum dipakai kampus).
    - WiFi dengan CAPTIVE PORTAL (harus buka browser & klik "Setuju" dulu,
      tanpa login user/password) TETAP TIDAK BISA dipakai ESP32 -- beda
      kasus dari WPA2-Enterprise.

  WIRING (relay module aktif-LOW, umum dipakai untuk modul relay 1-channel):
    ESP32 GPIO (RELAY_PIN) -> IN  (modul relay)
    ESP32 5V/VIN           -> VCC (modul relay)
    ESP32 GND              -> GND (modul relay)
    Pompa air (via relay)  -> COM + NO (Normally Open) pada modul relay

  Kalau relay module kamu aktif-HIGH (menyala saat sinyal HIGH), balik nilai
  RELAY_ON_LEVEL / RELAY_OFF_LEVEL di bawah.

  Library yang dibutuhkan (install via Arduino Library Manager):
    - ArduinoJson (by Benoit Blanchon) -- untuk parse balasan JSON server.
  Board: "ESP32 Dev Module" (esp32 by Espressif Systems, via Boards Manager).
  esp_wpa2.h / esp_eap_client.h sudah bawaan core ESP32, tidak perlu
  diinstall terpisah.
*/

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

// Lapisan kompatibilitas WPA2-Enterprise: core ESP32 Arduino versi baru
// (3.x ke atas) memindahkan API ini dari esp_wpa2.h ke esp_eap_client.h
// dengan nama fungsi baru. Blok di bawah otomatis pakai yang tersedia,
// jadi kode ini tetap compile di core lama maupun baru tanpa diubah.
#if __has_include(<esp_eap_client.h>)
  #include <esp_eap_client.h>
  #define EAP_SET_IDENTITY(v) esp_eap_client_set_identity((const uint8_t*)(v), strlen(v))
  #define EAP_SET_USERNAME(v) esp_eap_client_set_username((const uint8_t*)(v), strlen(v))
  #define EAP_SET_PASSWORD(v) esp_eap_client_set_password((const uint8_t*)(v), strlen(v))
  #define EAP_ENABLE()        esp_wifi_sta_enterprise_enable()
#else
  #include <esp_wpa2.h>
  #define EAP_SET_IDENTITY(v) esp_wifi_sta_wpa2_ent_set_identity((const uint8_t*)(v), strlen(v))
  #define EAP_SET_USERNAME(v) esp_wifi_sta_wpa2_ent_set_username((const uint8_t*)(v), strlen(v))
  #define EAP_SET_PASSWORD(v) esp_wifi_sta_wpa2_ent_set_password((const uint8_t*)(v), strlen(v))
  #define EAP_ENABLE()        esp_wifi_sta_wpa2_ent_enable()
#endif

// ---------------------------------------------------------------------
// 0) TIPE WIFI
// ---------------------------------------------------------------------
// true  = WiFi kampus WPA2-Enterprise (UNDIPConnect/eduroam, minta username
//         & password saat connect dari HP/laptop).
// false = WiFi rumah/kos/hotspot HP biasa (cukup 1 password untuk semua).
#define USE_WPA2_ENTERPRISE true

// ---------------------------------------------------------------------
// 1) ISI WIFI
// ---------------------------------------------------------------------
const char* WIFI_SSID = "UNDIPConnect"; // ganti kalau nama SSID beda

// --- Dipakai HANYA jika USE_WPA2_ENTERPRISE = false ---
const char* WIFI_PASSWORD = "PASSWORD_WIFI_KAMU";

// --- Dipakai HANYA jika USE_WPA2_ENTERPRISE = true ---
// Identity & username biasanya SAMA, isi dengan NIM/username UNDIPConnect
// kamu (tanpa "@undip.ac.id" dulu -- kalau gagal connect, coba tambahkan
// domainnya, mis. "nim@students.undip.ac.id", sesuai aturan kampus).
const char* EAP_IDENTITY = "USERNAME_UNDIPCONNECT_KAMU";
const char* EAP_USERNAME = "USERNAME_UNDIPCONNECT_KAMU";
const char* EAP_PASSWORD = "PASSWORD_UNDIPCONNECT_KAMU";

// ---------------------------------------------------------------------
// 2) ISI TOKEN DEVICE (didapat dari halaman web, sekali tampil saat dibuat)
// ---------------------------------------------------------------------
const char* DEVICE_TOKEN = "dev_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXX";

// ---------------------------------------------------------------------
// 3) PIN RELAY
// ---------------------------------------------------------------------
const int RELAY_PIN = 26;          // ganti sesuai pin yang dipakai
const int RELAY_ON_LEVEL  = LOW;   // kebanyakan modul relay: aktif LOW
const int RELAY_OFF_LEVEL = HIGH;

// ---------------------------------------------------------------------
// Server (tidak perlu diubah, kecuali domain berganti)
// ---------------------------------------------------------------------
const char* SERVER_HOST = "sulingkarya.site";
const char* COMMAND_URL = "https://sulingkarya.site/api/iot/command";
const char* REPORT_URL  = "https://sulingkarya.site/api/iot/report";

// Interval polling default sebelum server memberi tahu nilai yang
// sebenarnya (field pollIntervalSeconds di balasan /api/iot/command).
unsigned long pollIntervalMs = 5000;
unsigned long lastPollAt = 0;
bool currentRelayState = false; // false = mati, true = menyala
bool lastReportedState = false;
bool everReported = false;

void setup() {
  Serial.begin(115200);
  delay(300);

  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, RELAY_OFF_LEVEL); // selalu mulai dalam kondisi mati, aman

  connectWifi();
}

void loop() {
  // Reconnect otomatis kalau WiFi putus.
  if (WiFi.status() != WL_CONNECTED) {
    connectWifi();
  }

  unsigned long now = millis();
  if (now - lastPollAt >= pollIntervalMs || lastPollAt == 0) {
    lastPollAt = now;
    pollCommand();
  }
}

void connectWifi() {
  Serial.printf("Menghubungkan ke WiFi \"%s\"...\n", WIFI_SSID);
  WiFi.disconnect(true);
  WiFi.mode(WIFI_STA);

#if USE_WPA2_ENTERPRISE
  Serial.println("Mode: WPA2-Enterprise (WiFi kampus)");
  EAP_SET_IDENTITY(EAP_IDENTITY);
  EAP_SET_USERNAME(EAP_USERNAME);
  EAP_SET_PASSWORD(EAP_PASSWORD);
  EAP_ENABLE();
  WiFi.begin(WIFI_SSID);
#else
  Serial.println("Mode: WiFi biasa (password tunggal)");
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
#endif

  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 20000) {
    delay(300);
    Serial.print(".");
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWiFi tersambung. IP: " + WiFi.localIP().toString());
  } else {
    Serial.println("\nGagal konek WiFi, akan dicoba lagi di loop berikutnya.");
  }
}

void applyRelayState(bool shouldBeOn) {
  if (shouldBeOn == currentRelayState) return; // tidak ada perubahan, tidak perlu toggle ulang
  currentRelayState = shouldBeOn;
  digitalWrite(RELAY_PIN, shouldBeOn ? RELAY_ON_LEVEL : RELAY_OFF_LEVEL);
  Serial.printf("Relay -> %s\n", shouldBeOn ? "MENYALA" : "MATI");
  reportState(shouldBeOn);
}

// Polling ke server: tanya state yang seharusnya berlaku sekarang.
void pollCommand() {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  http.begin(COMMAND_URL);
  http.addHeader("X-Device-Token", DEVICE_TOKEN);
  http.setTimeout(8000);

  int code = http.GET();
  if (code == 200) {
    String body = http.getString();
    JsonDocument doc; // ArduinoJson v7
    DeserializationError err = deserializeJson(doc, body);
    if (!err) {
      const char* state = doc["state"] | "off";
      bool shouldBeOn = strcmp(state, "on") == 0;
      applyRelayState(shouldBeOn);

      long serverPollSeconds = doc["pollIntervalSeconds"] | 5;
      if (serverPollSeconds >= 1 && serverPollSeconds <= 300) {
        pollIntervalMs = (unsigned long)serverPollSeconds * 1000UL;
      }
    } else {
      Serial.println("Gagal parse JSON dari server: " + String(err.c_str()));
    }
  } else if (code == 401) {
    Serial.println("Token device ditolak server (401) -- cek DEVICE_TOKEN.");
  } else {
    Serial.printf("Polling gagal, kode HTTP: %d\n", code);
  }
  http.end();
}

// Laporkan state aktual ke server (dicatat sebagai riwayat/log, bisa
// dilihat admin di halaman web). Dipanggil setiap kali relay BERUBAH,
// bukan setiap polling, supaya tidak membanjiri server.
void reportState(bool isOn) {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  http.begin(REPORT_URL);
  http.addHeader("X-Device-Token", DEVICE_TOKEN);
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(8000);

  String payload = String("{\"state\":\"") + (isOn ? "on" : "off") + "\"}";
  int code = http.POST(payload);
  if (code != 200) {
    Serial.printf("Gagal lapor state, kode HTTP: %d\n", code);
  }
  http.end();
}
