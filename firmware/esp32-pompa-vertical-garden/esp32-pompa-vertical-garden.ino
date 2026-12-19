/*
  Firmware ESP32 - Pompa Vertical Garden (kknt-bima IoT)
  ========================================================

  Cara kerja: ESP32 TIDAK pernah menerima koneksi masuk (device ada di
  belakang NAT WiFi rumah/kos). Sebaliknya, device ini yang secara berkala
  (polling) menghubungi server di sulingkarya.site untuk bertanya "state
  apa yang seharusnya sekarang?" -- server menjawab berdasarkan mode yang
  diatur lewat halaman web (Perangkat IoT -> Atur).

  SEBELUM UPLOAD, ISI 3 HAL INI:
    1. WIFI_SSID / WIFI_PASSWORD -- WiFi tempat ESP32 akan terhubung.
    2. DEVICE_TOKEN -- token yang didapat SEKALI saat device dibuat/
       diregenerasi di halaman web (https://sulingkarya.site/app/iot).
       Token berbentuk "dev_xxxxxxxxxxxxx".
    3. RELAY_PIN -- pin GPIO yang terhubung ke modul relay.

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
*/

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

// ---------------------------------------------------------------------
// 1) ISI WIFI
// ---------------------------------------------------------------------
const char* WIFI_SSID     = "NAMA_WIFI_KAMU";
const char* WIFI_PASSWORD = "PASSWORD_WIFI_KAMU";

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
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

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
