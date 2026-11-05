// Isolated UI check for documentation feature. Fresh temp DB, removed after.
import { chromium } from "@playwright/test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../server/app.mjs";
const dataDir = mkdtempSync(path.join(tmpdir(), "kknt-doc-"));
const origin = "http://127.0.0.1:4322";
const app = createApp({ dataDir, allowedOrigins: [origin] });
const server = await new Promise((r) => { const s = app.listen(4322, "127.0.0.1", () => r(s)); });
const browser = await chromium.launch({ headless: true });
const errors = [];
// tiny valid PNG
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
const pngPath = path.join(dataDir, "doc.png");
writeFileSync(pngPath, png);
const creds = Object.fromEntries(readFileSync(path.join(dataDir, "initial-credentials.csv"), "utf8").trim().split("\n").slice(1).map((l) => { const v = JSON.parse(`[${l}]`); return [v[1], v[2]]; }));
async function loginChangePw(page, username) {
  await page.goto(origin + "/login"); await page.waitForLoadState("networkidle");
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.locator("input[name=password]").fill(creds[username]);
  await page.getByRole("button", { name: "Masuk ruang tim" }).click();
  await page.waitForURL("**/app/pengaturan");
  const np = "DokUjiSandi12345";
  await page.getByLabel("Kata sandi saat ini").fill(creds[username]);
  await page.getByLabel("Kata sandi baru", { exact: false }).first().fill(np);
  await page.getByLabel("Konfirmasi kata sandi baru").fill(np);
  await page.getByRole("button", { name: "Perbarui kata sandi" }).click();
  await page.waitForTimeout(700);
}
try {
  // 1) Chair creates a rapat
  const chair = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  chair.on("pageerror", (e) => errors.push("chair: " + e.message));
  await loginChangePw(chair, "antarest.erland");
  await chair.goto(origin + "/kegiatan/baru"); await chair.waitForLoadState("networkidle");
  await chair.getByLabel("Nama kegiatan").fill("Rapat Dokumentasi");
  await chair.getByLabel("Deskripsi").fill("uji dokumentasi");
  await chair.getByLabel("Lokasi").fill("basecamp");
  const now = new Date();
  const wib = (d) => new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 16);
  await chair.getByLabel("Mulai (WIB)").fill(wib(new Date(now.getTime() - 3600000)));
  await chair.getByLabel("Selesai (WIB)").fill(wib(new Date(now.getTime() + 3600000)));
  await chair.getByRole("button", { name: "Terbitkan kegiatan" }).click();
  await chair.waitForURL(/\/kegiatan\/\d+$/);
  const url = chair.url();
  console.log("PASS chair created", url);

  // 2) PDD member (not a manager) opens it and uploads documentation
  const pdd = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  pdd.on("pageerror", (e) => errors.push("pdd: " + e.message));
  await loginChangePw(pdd, "rafaella.chika");
  await pdd.goto(url); await pdd.waitForLoadState("networkidle");
  // documentation section + upload form must be visible for PDD
  await pdd.getByRole("heading", { name: "Dokumentasi kegiatan" }).waitFor();
  await pdd.getByLabel(/Tambah foto dokumentasi/).setInputFiles(pngPath);
  await pdd.getByLabel("Keterangan (opsional)").fill("Foto rapat oleh PDD");
  await pdd.getByRole("button", { name: "Unggah dokumentasi" }).click();
  await pdd.waitForTimeout(1200);
  const imgCount = await pdd.locator(".doc-item img").count();
  if (imgCount < 1) throw new Error("documentation image not shown after upload");
  console.log("PASS PDD uploaded documentation, images shown:", imgCount);

  // 3) An outsider member (Divisi Acara) can VIEW but has no upload form
  const outsider = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  outsider.on("pageerror", (e) => errors.push("outsider: " + e.message));
  await loginChangePw(outsider, "astama.naufal");
  await outsider.goto(url); await outsider.waitForLoadState("networkidle");
  await outsider.getByRole("heading", { name: "Dokumentasi kegiatan" }).waitFor();
  const outsiderImgs = await outsider.locator(".doc-item img").count();
  const hasForm = await outsider.getByRole("button", { name: "Unggah dokumentasi" }).count();
  if (outsiderImgs < 1) throw new Error("outsider cannot see documentation");
  if (hasForm !== 0) throw new Error("outsider should NOT have upload form");
  console.log("PASS outsider views documentation, no upload form");

  if (errors.length) throw new Error("page errors: " + errors.join(" | "));
  console.log("PASS zero browser page errors");
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
  app.locals.close();
  rmSync(dataDir, { recursive: true, force: true });
}
