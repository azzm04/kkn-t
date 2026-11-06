// Integration smoke test: real Express API + Chromium, isolated disposable data.
// Run after npm run build: node src/frontend-smoke.mjs
import { chromium, expect } from "@playwright/test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../server/app.mjs";
const dataDir = mkdtempSync(path.join(tmpdir(), "kknt-ui-"));
const origin = "http://127.0.0.1:4315";
const app = createApp({ dataDir, allowedOrigins: [origin] });
const server = await new Promise((resolve) => {
  const s = app.listen(4315, "127.0.0.1", () => resolve(s));
});
const browser = await chromium.launch({ headless: true });
const errors = [];
const page = await browser.newPage({
  viewport: { width: 1440, height: 1000 },
  timezoneId: "America/New_York",
});
page.setDefaultTimeout(12000);
page.on("pageerror", (e) => errors.push(e.message));
const check = (label) => console.log(`PASS ${label}`);
const goto = async (route) => {
  await page.goto(origin + route);
  await page.waitForLoadState("networkidle");
};
const noOverflow = async () =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
const wib = (d) =>
  new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 16);
try {
  await goto("/");
  await expect(page.locator(".public-stat strong")).toHaveText([
    "30",
    "7",
    "4",
  ]);
  await expect(
    page.getByRole("heading", { name: "Cerita kita akan segera dimulai." }),
  ).toBeVisible();
  await noOverflow();
  await page.screenshot({
    path: "/tmp/kknt-frontend-desktop.png",
    fullPage: true,
  });
  check("public landing real roster 30/7/4 and honest empty state");
  for (const route of ["/struktur", "/proker", "/kegiatan", "/login"]) {
    await goto(route);
    await noOverflow();
  }
  await goto("/struktur");
  await expect(page.locator(".person-card")).toHaveCount(30);
  await goto("/proker");
  await expect(page.locator(".program-card")).toHaveCount(7);
  await page.locator("summary").first().click();
  await expect(page.locator(".member-list").first()).toBeVisible();
  check("organization 30 members; 7 program cards and disclosure");
  await page.setViewportSize({ width: 375, height: 812 });
  await goto("/");
  await noOverflow();
  await page.screenshot({
    path: "/tmp/kknt-frontend-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Buka navigasi" }).click();
  await expect(page.locator("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).not.toBeVisible();
  for (const route of ["/struktur", "/proker", "/kegiatan", "/login"]) {
    await goto(route);
    await noOverflow();
  }
  check("375px public routes: no overflow; native drawer Escape");
  await page.setViewportSize({ width: 1440, height: 1000 });
  const credentials = readFileSync(
    path.join(dataDir, "initial-credentials.csv"),
    "utf8",
  )
    .split("\n")
    .find((l) => l.includes("azzam.syaiful"))
    .match(/"([^"]*)"/g)
    .map((s) => s.slice(1, -1));
  await goto("/login");
  await page.getByLabel("Username", { exact: true }).fill(credentials[1]);
  await page.locator("input[name=password]").fill(credentials[2]);
  await page.getByRole("button", { name: "Masuk ruang tim" }).click();
  await page.waitForURL("**/app/pengaturan");
  const nextPassword = randomBytes(24).toString("base64url");
  await page.getByLabel("Kata sandi saat ini").fill(credentials[2]);
  await page
    .getByLabel("Kata sandi baru", { exact: false })
    .first()
    .fill(nextPassword);
  await page.getByLabel("Konfirmasi kata sandi baru").fill(nextPassword);
  await page.getByRole("button", { name: "Perbarui kata sandi" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Kata sandi berhasil diperbarui",
  );
  check("real login and mandatory password change");
  await goto("/app");
  await expect(
    page.getByRole("heading", { name: "Halo, Azzam." }),
  ).toBeVisible();
  await page.screenshot({
    path: "/tmp/kknt-frontend-dashboard.png",
    fullPage: true,
  });
  await goto("/kegiatan/baru");
  await expect(page.getByLabel("Deskripsi", { exact: true })).toHaveCount(0);
  await page
    .getByLabel("Nama kegiatan")
    .fill("Uji integrasi frontend — hanya database sementara");
  await page
    .getByLabel("Lokasi", { exact: true })
    .fill("Lingkungan pengujian lokal");
  const starts = new Date(Date.now() - 3600000),
    ends = new Date(Date.now() - 1800000);
  await page.getByLabel("Mulai (WIB)").fill(wib(starts));
  await page.getByLabel("Selesai (WIB)").fill(wib(ends));
  await page.getByLabel("Sasaran peserta").selectOption("members");
  await page.getByRole("checkbox", { name: "Azzam Syaiful Islam" }).check();
  await page.getByRole("button", { name: "Terbitkan kegiatan" }).click();
  await page.waitForURL(/\/kegiatan\/\d+$/);
  const activityPath = new URL(page.url()).pathname;
  const actual = await (
    await page.request.get(
      origin + "/api" + activityPath.replace("/kegiatan/", "/activities/"),
    )
  ).json();
  expect(actual.startsAt.slice(0, 16)).toBe(starts.toISOString().slice(0, 16));
  await expect(
    page.getByRole("heading", {
      name: "Uji integrasi frontend — hanya database sementara",
    }),
  ).toBeVisible();
  check(
    "activity create with named manual target; WIB correct in New York browser timezone",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await goto("/app");
  const notificationButton = page.getByRole("button", {
    name: /^Notifikasi/,
  });
  await expect(notificationButton.locator(".notification-badge")).toHaveText("1");
  await notificationButton.click();
  const notificationPanel = page.getByRole("dialog", { name: "Notifikasi" });
  await expect(notificationPanel).toContainText(
    "Uji integrasi frontend — hanya database sementara",
  );
  await noOverflow();
  await page.waitForTimeout(220);
  await page.screenshot({ path: "/tmp/kknt-notification-mobile.png" });
  await notificationPanel
    .locator(".notification-item")
    .filter({ hasText: "Uji integrasi frontend" })
    .click();
  await page.waitForURL(origin + activityPath);
  await page.setViewportSize({ width: 1440, height: 1000 });
  check("notification badge, popover and activity deep-link");
  await page.getByRole("link", { name: "Sunting", exact: true }).click();
  await page
    .getByLabel("Catatan / notulensi")
    .fill("Notulensi pengujian tersimpan.");
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await page.waitForURL(origin + activityPath);
  await expect(
    page.getByText("Notulensi pengujian tersimpan.", { exact: true }),
  ).toBeVisible();
  check("activity edit / meeting notes");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII=",
    "base64",
  );
  await page.locator("input[name=photo]").setInputFiles({
    name: "test-fixture.png",
    mimeType: "image/png",
    buffer: png,
  });
  await page.getByRole("button", { name: "Kirim kehadiran" }).click();
  await expect(page.locator(".review-card")).toHaveCount(1);
  await expect(page.locator(".evidence-photo")).toBeVisible();
  await page
    .getByLabel("Alasan override review sendiri (wajib)")
    .fill("Verifikasi superadmin untuk pengujian alur.");
  await page.getByRole("button", { name: "Simpan review" }).click();
  await expect(page.locator(".review-card .badge.approved")).toHaveText(
    "Disetujui",
  );
  check(
    "photo attendance upload, private review photo, self-review override reason",
  );
  await goto("/app/rekap-kehadiran");
  await expect(page.getByRole("heading", { name: "Rekap kehadiran." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Terapkan" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reset" })).toHaveCount(0);
  await page.getByPlaceholder("Nama atau username").fill("azzam.syaiful");
  await expect(page.locator(".attendance-member")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Reset" })).toBeVisible();
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.locator(".attendance-member")).toHaveCount(30);
  await expect(page.getByRole("button", { name: "Reset" })).toHaveCount(0);
  await page.screenshot({ path: "/tmp/kknt-attendance-report-desktop.png", fullPage: false });
  const attendanceMember = page.locator(".attendance-member").filter({
    hasText: "Azzam Syaiful Islam",
  });
  await expect(attendanceMember.locator(".attendance-rate-block strong")).toHaveText("100%");
  await expect(attendanceMember.locator("[role=progressbar]")).toHaveAttribute("aria-valuenow", "100");
  await attendanceMember.locator("summary").click();
  await expect(attendanceMember.locator(".attendance-history-row")).toContainText(
    "Uji integrasi frontend",
  );
  const attendanceDownload = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export Excel" }).click();
  const attendanceFile = await attendanceDownload;
  expect(attendanceFile.suggestedFilename()).toMatch(/rekap-kehadiran-anggota\.xlsx$/);
  check("BPH attendance progress, member history and Excel export");
  await goto("/app/anggaran/baru");
  await page.getByLabel("Judul transaksi").fill("Transaksi uji UI sementara");
  await page.getByLabel("Nominal (Rp)").fill("125000");
  await page.getByLabel("Kategori", { exact: true }).fill("Pengujian");
  await page.getByLabel("Tanggal transaksi").fill("2026-11-05");
  await page.locator("input[name=receipts]").setInputFiles({
    name: "bukti-test.png",
    mimeType: "image/png",
    buffer: png,
  });
  await page.getByRole("button", { name: "Publikasikan transaksi" }).click();
  await page.waitForURL("**/app/anggaran");
  await expect(
    page.getByRole("heading", { name: "Transaksi uji UI sementara" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "bukti-test.png" }),
  ).toBeVisible();
  await page
    .locator(".transaction")
    .getByRole("link", { name: "Sunting" })
    .click();
  await page.getByLabel("Nominal (Rp)").fill("150000");
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await page.waitForURL("**/app/anggaran");
  await expect(page.locator(".transaction-end strong")).toContainText(
    "150.000",
  );
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Excel", exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
  check("finance create/edit, receipt retained, Excel export download");
  await goto("/app/pengguna/baru");
  await page.getByLabel("Nama lengkap").fill("Akun Uji Frontend");
  await page.getByLabel("Username").fill("uji.frontend");
  await page
    .getByLabel("Kata sandi sementara")
    .fill(randomBytes(24).toString("base64url"));
  await page
    .getByRole("group", { name: "Keanggotaan program", exact: true })
    .getByRole("checkbox")
    .first()
    .check();
  await page
    .getByRole("group", { name: "Koordinator program", exact: true })
    .getByRole("checkbox")
    .first()
    .check();
  await page.getByRole("button", { name: "Buat akun" }).click();
  await page.waitForURL("**/app/pengguna");
  await expect(
    page.getByRole("heading", { name: "Akun Uji Frontend" }),
  ).toBeVisible();
  const testUser = page
    .locator(".user-row")
    .filter({ hasText: "Akun Uji Frontend" });
  await testUser.getByRole("link", { name: "Kelola" }).click();
  await page.getByLabel("Nama lengkap").fill("Akun Uji Frontend Diubah");
  await page.getByRole("checkbox", { name: "Akun aktif" }).uncheck();
  await page.getByRole("button", { name: "Simpan anggota" }).click();
  await page.waitForURL("**/app/pengguna");
  await expect(
    page.locator(".user-row").filter({ hasText: "Akun Uji Frontend Diubah" }),
  ).toContainText("Nonaktif");
  check("user create, membership/coordinator, edit and deactivate");
  await page
    .locator(".user-row")
    .filter({ hasText: "Akun Uji Frontend Diubah" })
    .getByRole("link", { name: "Kelola" })
    .click();
  await page
    .getByLabel("Kata sandi sementara baru")
    .fill(randomBytes(24).toString("base64url"));
  await page
    .getByRole("button", { name: "Atur ulang kata sandi", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Kata sandi berhasil diatur ulang",
  );
  check("user password reset without plaintext display");
  await goto("/app/anggaran");
  const pdfDownload = page.waitForEvent("download");
  await page.getByRole("link", { name: "PDF", exact: true }).click();
  expect((await pdfDownload).suggestedFilename()).toMatch(/\.pdf$/);
  await page
    .locator(".transaction")
    .getByRole("link", { name: "Sunting" })
    .click();
  await page.getByRole("checkbox", { name: "Hapus bukti-test.png" }).check();
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await page.waitForURL("**/app/anggaran");
  await expect(page.getByRole("link", { name: "bukti-test.png" })).toHaveCount(
    0,
  );
  check("PDF export and explicit receipt removal");
  const lateResponse = await page.request.post(origin + "/api/activities", {
    data: {
      ...actual,
      title: "Uji override terlambat",
      targetType: "all",
      targetIds: [],
      startsAt: new Date(Date.now() - 96 * 3600000).toISOString(),
      endsAt: new Date(Date.now() - 72 * 3600000).toISOString(),
    },
  });
  expect(lateResponse.ok()).toBe(true);
  const late = await lateResponse.json();
  await goto("/kegiatan/" + late.id);
  await expect(
    page.getByText("Batas waktu pengiriman telah berakhir.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "Override untuk peserta" }).check();
  await page
    .getByLabel("Peserta yang diwakili")
    .selectOption({ label: "Antarest Erland Prasetyo" });
  await page
    .getByLabel("Alasan override", { exact: false })
    .fill("Koreksi terlambat untuk uji integrasi.");
  await page.getByLabel("Keterangan kehadiran").selectOption("izin");
  await page.getByLabel("Alasan ketidakhadiran").fill("Izin untuk pengujian.");
  await page.getByRole("button", { name: "Kirim kehadiran" }).click();
  await expect(page.locator(".review-card .badge.izin")).toHaveText("Izin");
  await page.getByLabel("Keputusan review").selectOption("rejected");
  await page
    .locator(".review-form textarea")
    .fill("Perlu alasan lebih lengkap.");
  await page.getByRole("button", { name: "Simpan review" }).click();
  await expect(page.locator(".review-card .badge.rejected")).toHaveText(
    "Ditolak",
  );
  check("late superadmin override, absence reason, review rejection");
  await page.setViewportSize({ width: 375, height: 812 });
  for (const route of [
    "/app",
    "/app/absensi",
    "/app/rekap-kehadiran",
    "/app/anggaran",
    "/app/anggaran/baru",
    "/app/pengguna",
    "/app/pengaturan",
    "/app/audit",
    activityPath,
    activityPath + "/edit",
  ]) {
    await goto(route);
    await noOverflow();
    if (route === "/app/rekap-kehadiran")
      await page.screenshot({ path: "/tmp/kknt-attendance-report-mobile.png", fullPage: false });
  }
  await goto("/app");
  await page.getByRole("button", { name: "Buka navigasi" }).click();
  await expect(page.locator("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).not.toBeVisible();
  await page.screenshot({
    path: "/tmp/kknt-frontend-dashboard-mobile.png",
    fullPage: true,
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await page.evaluate(
      () =>
        getComputedStyle(document.querySelector(".button")).transitionDuration,
    ),
  ).toBe("0s");
  check(
    "375px authenticated routes no overflow; dashboard drawer and reduced motion",
  );
  expect(errors).toEqual([]);
  check("zero browser page errors");
  console.log(
    "Screenshots: /tmp/kknt-frontend-{desktop,mobile,dashboard,dashboard-mobile}.png",
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  app.locals.close();
  rmSync(dataDir, { recursive: true, force: true });
}
