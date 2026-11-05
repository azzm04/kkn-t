// Isolated UI check for delete feature. Fresh temp DB, removed after. Does not touch live data.
import { chromium } from "@playwright/test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../server/app.mjs";
const dataDir = mkdtempSync(path.join(tmpdir(), "kknt-del-"));
const origin = "http://127.0.0.1:4319";
const app = createApp({ dataDir, allowedOrigins: [origin] });
const server = await new Promise((r) => { const s = app.listen(4319, "127.0.0.1", () => r(s)); });
const browser = await chromium.launch({ headless: true });
const errors = [];
try {
  const creds = readFileSync(path.join(dataDir, "initial-credentials.csv"), "utf8")
    .split("\n").find((l) => l.includes("azzam.syaiful")).match(/"([^"]*)"/g).map((s) => s.slice(1, -1));
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(e.message));
  const goto = async (r) => { await page.goto(origin + r); await page.waitForLoadState("networkidle"); };
  // login + forced password change
  await goto("/login");
  await page.getByLabel("Username", { exact: true }).fill(creds[1]);
  await page.locator("input[name=password]").fill(creds[2]);
  await page.getByRole("button", { name: "Masuk ruang tim" }).click();
  await page.waitForURL("**/app/pengaturan");
  const np = "GantiSandiUji12345";
  await page.getByLabel("Kata sandi saat ini").fill(creds[2]);
  await page.getByLabel("Kata sandi baru", { exact: false }).first().fill(np);
  await page.getByLabel("Konfirmasi kata sandi baru").fill(np);
  await page.getByRole("button", { name: "Perbarui kata sandi" }).click();
  await page.waitForTimeout(800);
  // create an activity
  await goto("/kegiatan/baru");
  await page.getByLabel("Nama kegiatan").fill("Kegiatan Uji Hapus");
  await page.getByLabel("Deskripsi").fill("untuk uji hapus");
  await page.getByLabel("Lokasi").fill("basecamp");
  const now = new Date();
  const wib = (d) => new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 16);
  await page.getByLabel("Mulai (WIB)").fill(wib(new Date(now.getTime() - 3600000)));
  await page.getByLabel("Selesai (WIB)").fill(wib(new Date(now.getTime() + 3600000)));
  await page.getByRole("button", { name: "Terbitkan kegiatan" }).click();
  await page.waitForURL(/\/kegiatan\/\d+$/);
  const url = page.url();
  console.log("PASS created activity", url);
  // delete button present, opens modal, cancel then confirm
  await page.getByRole("button", { name: "Hapus", exact: true }).click();
  await page.getByRole("dialog", { name: "Konfirmasi hapus kegiatan" }).waitFor();
  await page.getByRole("button", { name: "Batal" }).click();
  await page.waitForTimeout(300);
  if (await page.getByRole("dialog").isVisible()) throw new Error("modal did not close on Batal");
  console.log("PASS confirm modal opens and cancels");
  await page.getByRole("button", { name: "Hapus", exact: true }).click();
  await page.getByRole("button", { name: "Ya, hapus" }).click();
  await page.waitForURL("**/kegiatan");
  console.log("PASS delete confirmed, redirected to /kegiatan");
  // verify gone via API
  const remaining = await page.evaluate(() => fetch("/api/activities").then((r) => r.json()));
  if (remaining.length !== 0) throw new Error("activity still present after delete");
  console.log("PASS activity removed; list empty");
  if (errors.length) throw new Error("page errors: " + errors.join("; "));
  console.log("PASS zero browser page errors");
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
  app.locals.close();
  rmSync(dataDir, { recursive: true, force: true });
}
