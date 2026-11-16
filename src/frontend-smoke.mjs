// Integration smoke test: real Express API + Chromium, isolated disposable data.
// Run after npm run build: node src/frontend-smoke.mjs
import { chromium, expect } from "@playwright/test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { createApp } from "../server/app.mjs";
const dataDir = mkdtempSync(path.join(tmpdir(), "kknt-ui-"));
const origin = "http://127.0.0.1:4315";
// Fake Google Drive in-memory: smoke test ini tidak punya credential nyata,
// tapi tetap menjalankan kontrak upload/stream/delete yang sama.
function createFakeDrive() {
  const files = new Map();
  let nextId = 1;
  return {
    enabled: true,
    files,
    async uploadFile({ activityId, folderName, name, mime, buffer }) {
      const fileId = `fake-${nextId++}`;
      const folderId = `folder-${activityId}`;
      files.set(fileId, { activityId, folderId, folderName, name, mime, buffer });
      return { fileId, folderId };
    },
    async streamFile(fileId, res, range) {
      const file = files.get(fileId);
      if (!file) throw new Error("not found");
      res.set("Accept-Ranges", "bytes");
      if (range) {
        const match = /bytes=(\d+)-(\d+)?/.exec(range);
        const start = Number(match[1]);
        const end = match[2] ? Number(match[2]) : file.buffer.length - 1;
        res.status(206);
        res.set("Content-Range", `bytes ${start}-${end}/${file.buffer.length}`);
        res.set("Content-Length", String(end - start + 1));
        res.end(file.buffer.subarray(start, end + 1));
        return;
      }
      res.end(file.buffer);
    },
    async deleteFile(fileId) { files.delete(fileId); },
    async deleteFileAndEmptyFolder(fileId, folderId) { files.delete(fileId); },
  };
}
const app = createApp({ dataDir, allowedOrigins: [origin], drive: createFakeDrive() });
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
page.on("pageerror", (e) => { errors.push(e.message); console.log("PAGEERROR:", e.message); });
page.on("console", (msg) => {
  if (msg.type() === "error") console.log("CONSOLE ERROR:", msg.text());
});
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
  await noOverflow();
  await page.screenshot({
    path: "/tmp/kknt-frontend-desktop.png",
    fullPage: true,
  });
  check("public landing real roster 30/7/4 and honest empty state");
  for (const route of ["/struktur", "/proker", "/login"]) {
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
  await goto("/halaman-tidak-ada-beneran");
  await expect(page.locator(".not-found-number")).toHaveText("404");
  await expect(
    page.getByRole("heading", { name: "Sepertinya salah jalan." }),
  ).toBeVisible();
  await noOverflow();
  await page.screenshot({ path: "/tmp/kknt-not-found.png", fullPage: true });
  check("branded 404 page shows on unknown public route, no overflow");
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
  for (const route of ["/struktur", "/proker", "/login"]) {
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
  const sidebarToggle = page.getByRole("button", { name: "Ciutkan sidebar" });
  const sidebarBefore = await page.locator(".app-sidebar").boundingBox();
  await sidebarToggle.click();
  await expect(
    page.getByRole("button", { name: "Lebarkan sidebar" }),
  ).toBeVisible();
  await page.waitForFunction(
    (before) =>
      document.querySelector(".app-sidebar").getBoundingClientRect().width <
      before * 0.5,
    sidebarBefore.width,
  );
  const sidebarAfter = await page.locator(".app-sidebar").boundingBox();
  expect(sidebarAfter.width).toBeLessThan(sidebarBefore.width * 0.5);
  await expect(
    page.locator(".app-sidebar .sidebar-nav-label", { hasText: "Kegiatan" }),
  ).not.toBeVisible();
  await expect(
    page.locator(".app-sidebar").getByRole("link", { name: /^Kegiatan$/ }),
  ).toHaveAttribute("title", "Kegiatan");
  await noOverflow();
  await page.screenshot({ path: "/tmp/kknt-sidebar-collapsed.png" });
  await goto("/app");
  const stillCollapsed = await page.locator(".app-sidebar.is-collapsed").count();
  expect(stillCollapsed).toBe(1);
  await page.getByRole("button", { name: "Lebarkan sidebar" }).click();
  await expect(
    page.getByRole("button", { name: "Ciutkan sidebar" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 820, height: 1100 });
  await noOverflow();
  const tabletToggleBox = await page
    .locator(".sidebar-collapse-toggle")
    .boundingBox();
  const tabletBrandBox = await page
    .locator(".sidebar-head .brand")
    .boundingBox();
  expect(tabletToggleBox.x).toBeGreaterThanOrEqual(
    tabletBrandBox.x + tabletBrandBox.width,
  );
  await page.screenshot({ path: "/tmp/kknt-sidebar-tablet-head.png" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  check("tablet sidebar header: collapse toggle doesn't crowd the logo");
  check("sidebar collapse toggle persists across reload and restores labels");

  // Bottom tab bar: 375px mobile viewport, sidebar hidden, 4 tabs + "Lainnya" drawer trigger.
  await page.setViewportSize({ width: 375, height: 812 });
  await goto("/app");
  await expect(page.locator(".app-sidebar")).not.toBeVisible();
  const bottomBar = page.locator(".bottom-tab-bar");
  await expect(bottomBar).toBeVisible();
  const tabItems = bottomBar.locator(".bottom-tab-item");
  await expect(tabItems).toHaveCount(5);
  await expect(
    bottomBar.getByRole("link", { name: /^Ringkasan$/ }),
  ).toHaveClass(/active/);
  await noOverflow();
  await page.screenshot({ path: "/tmp/kknt-bottom-tab-bar.png" });
  // "Lainnya" opens the same drawer/SidebarContent used elsewhere, with items
  // not present as a main tab (e.g. Program kerja, Pengaturan).
  await page.getByRole("button", { name: "Lainnya" }).click();
  await expect(
    page.getByRole("dialog", { name: "Navigasi" }),
  ).toBeVisible();
  await expect(
    page.locator(".mobile-drawer").getByRole("link", { name: /^Program kerja$/ }),
  ).toBeVisible();
  await page.screenshot({ path: "/tmp/kknt-bottom-tab-more-drawer.png" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Navigasi" })).not.toBeVisible();
  // Tapping a main tab navigates and doesn't leave the drawer open.
  await bottomBar.getByRole("link", { name: /^Kegiatan$/ }).click();
  await expect(page).toHaveURL(/\/app\/kegiatan$/);
  await noOverflow();
  check("mobile bottom tab bar: 4 tabs + Lainnya drawer, no overflow, navigates");
  await page.setViewportSize({ width: 1440, height: 1000 });

  await goto("/app/kegiatan/baru");
  await expect(page.getByLabel("Deskripsi", { exact: true })).toHaveCount(0);
  // BPH/superadmin: field "Program kerja" hanya relevan untuk jenis "Program kerja".
  const programField = page.getByRole("combobox", {
    name: "Program kerja",
    exact: true,
  });
  await expect(programField).toHaveCount(0);
  await page.getByLabel("Jenis kegiatan").selectOption("proker");
  await expect(programField).toBeVisible();
  await page.getByLabel("Jenis kegiatan").selectOption("rapat");
  await expect(programField).toHaveCount(0);
  check("program kerja field only shown when activity type is proker (BPH/admin)");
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
  await page.getByLabel("Sasaran peserta").selectOption("division");
  const divisionTargets = page.getByRole("group", { name: "Pilih divisi" });
  await expect(divisionTargets.getByRole("checkbox", { name: "BPH", exact: true })).toBeVisible();
  await expect(divisionTargets.getByRole("checkbox", { name: "Koordinator · MD 2 (Kolam ikan)", exact: true })).toBeVisible();
  await expect(divisionTargets.getByRole("checkbox")).toHaveCount(12);
  await page.getByLabel("Sasaran peserta").selectOption("members");
  await page.getByRole("checkbox", { name: "Azzam Syaiful Islam" }).check();
  await page.getByRole("button", { name: "Terbitkan kegiatan" }).click();
  await page.waitForURL(/\/app\/kegiatan\/\d+$/);
  const activityPath = new URL(page.url()).pathname;
  const actual = await (
    await page.request.get(
      origin + "/api" + activityPath.replace("/app/kegiatan/", "/activities/"),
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
  // Regresi: lokasi berupa URL panjang tanpa spasi (mis. link Teams) tidak
  // boleh mendorong .activity-arrow keluar dari batas .activity-card.
  await goto("/app/kegiatan/baru");
  await page.getByLabel("Nama kegiatan").fill("Rapat uji URL lokasi panjang");
  await page
    .getByLabel("Lokasi", { exact: true })
    .fill(
      "https://teams.microsoft.com/meet/4821244625414409?p=HgpWJAqBAr4m2MIrgCpanjangsekaliuntukujicoba",
    );
  await page.getByLabel("Mulai (WIB)").fill(wib(starts));
  await page.getByLabel("Selesai (WIB)").fill(wib(ends));
  await page.getByLabel("Sasaran peserta").selectOption("members");
  await page.getByRole("checkbox", { name: "Azzam Syaiful Islam" }).check();
  await page.getByRole("button", { name: "Terbitkan kegiatan" }).click();
  await page.waitForURL(/\/app\/kegiatan\/\d+$/);
  await goto("/app/kegiatan");
  const longLocationCard = page
    .locator(".activity-card")
    .filter({ hasText: "Rapat uji URL lokasi panjang" });
  await expect(longLocationCard).toBeVisible();
  const cardBox = await longLocationCard.boundingBox();
  const arrowBox = await longLocationCard.locator(".activity-arrow").boundingBox();
  expect(arrowBox.x + arrowBox.width).toBeLessThanOrEqual(cardBox.x + cardBox.width + 1);
  await noOverflow();
  check("long unbroken location URL stays inside the activity card, arrow not pushed out");
  await goto(activityPath);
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
  // Buat satu kegiatan "Program kerja" tambahan untuk menguji filter program kerja di daftar.
  await goto("/app/kegiatan/baru");
  await page.getByLabel("Jenis kegiatan").selectOption("proker");
  await page
    .getByRole("combobox", { name: "Program kerja", exact: true })
    .selectOption({ label: "MD 1 (Sumurboto)" });
  await page
    .getByLabel("Nama kegiatan")
    .fill("Uji filter program kerja — hanya database sementara");
  await page
    .getByLabel("Lokasi", { exact: true })
    .fill("Lingkungan pengujian lokal");
  await page.getByLabel("Mulai (WIB)").fill(wib(starts));
  await page.getByLabel("Selesai (WIB)").fill(wib(ends));
  await page.getByRole("button", { name: "Terbitkan kegiatan" }).click();
  await page.waitForURL(/\/app\/kegiatan\/\d+$/);
  await goto("/app/kegiatan");
  await page
    .getByRole("combobox", { name: "Program kerja", exact: true })
    .selectOption({ label: "MD 1 (Sumurboto)" });
  await expect(
    page.getByRole("heading", {
      name: "Uji filter program kerja — hanya database sementara",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Uji integrasi frontend — hanya database sementara",
    }),
  ).toHaveCount(0);
  await expect(
    page.locator(".activity-card .activity-program-tag", {
      hasText: "MD 1 (Sumurboto)",
    }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Program kerja", exact: true })
    .selectOption({ label: "Semua program kerja" });
  await expect(
    page.getByRole("heading", {
      name: "Uji integrasi frontend — hanya database sementara",
    }),
  ).toBeVisible();
  check("activity list has a program kerja filter that scopes results");
  await goto("/app/kegiatan");
  const docLink = page.getByRole("link", { name: "Dokumentasi kegiatan" });
  await expect(docLink).toBeVisible();
  await expect(docLink).toHaveAttribute(
    "href",
    "https://drive.google.com/drive/folders/1NEYyvB8wphw16_5Y7GaQ56VncK6ywn_q",
  );
  await expect(docLink).toHaveAttribute("target", "_blank");
  check("activity list has documentation drive link, opens in new tab");
  await page.screenshot({ path: "/tmp/kknt-activity-list-program-filter.png" });
  await goto(activityPath);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII=",
    "base64",
  );
  // Pilih 4 file dulu, cek preview thumbnail muncul untuk tiap file, lalu
  // batalkan 1 (via tombol X per item) sebelum submit — regresi bug "ngga
  // bisa preview/hapus file sebelum upload, dropzone-nya kaku".
  await page.locator('input[name="photos"]').setInputFiles([
    { name: "doc-1.png", mimeType: "image/png", buffer: png },
    { name: "doc-2.png", mimeType: "image/png", buffer: png },
    { name: "doc-3.png", mimeType: "image/png", buffer: png },
    { name: "doc-to-cancel.png", mimeType: "image/png", buffer: png },
  ]);
  await expect(page.locator(".doc-pending-item")).toHaveCount(4);
  await page.waitForFunction(() => {
    const imgs = document.querySelectorAll(".doc-pending-item img");
    return imgs.length === 4 && Array.from(imgs).every((img) => img.complete && img.naturalWidth > 0);
  });
  await page.screenshot({ path: "/tmp/kknt-doc-pending-preview.png", fullPage: true });
  await page
    .locator(".doc-pending-item", { hasText: "doc-to-cancel.png" })
    .getByRole("button", { name: /Batalkan/ })
    .click();
  await expect(page.locator(".doc-pending-item")).toHaveCount(3);
  await expect(page.locator(".doc-pending-item", { hasText: "doc-to-cancel.png" })).toHaveCount(0);
  check("documentation upload shows per-file preview and allows cancelling one before submit");
  await page.screenshot({ path: "/tmp/kknt-doc-dropzone-filled.png", fullPage: true });
  await page.getByRole("button", { name: "Unggah dokumentasi" }).click();
  await expect(page.locator(".doc-item")).toHaveCount(3);
  // Pastikan thumbnail benar-benar ter-load (bukan broken image) sebelum screenshot/measure.
  await page.waitForFunction(() => {
    const imgs = document.querySelectorAll(".doc-item img");
    if (imgs.length !== 3) return false;
    return Array.from(imgs).every((img) => img.complete && img.naturalWidth > 0);
  });
  await noOverflow();
  await page.screenshot({ path: "/tmp/kknt-doc-grid-desktop.png" });
  const detailGridBox = await page.locator(".detail-grid").boundingBox();
  const fullWidthBox = await page.locator(".full-width-section").boundingBox();
  expect(fullWidthBox.width).toBeGreaterThan(detailGridBox.width * 0.95);
  const desktopThumbBox = await page
    .locator(".doc-item")
    .first()
    .locator(".photo-viewer-thumb")
    .boundingBox();
  expect(desktopThumbBox.width).toBeGreaterThan(fullWidthBox.width * 0.4);
  expect(desktopThumbBox.width).toBeLessThan(fullWidthBox.width * 0.52);
  // Upload video juga: thumbnail-nya harus seukuran thumbnail foto (bukan
  // melebar sesuai dimensi asli video), dan videonya harus benar bisa diputar
  // (regresi bug: CSS lupa target <video>, endpoint lupa dukung HTTP Range).
  // Fixture video MP4 valid (bukan byte sintetis) agar browser benar memuat metadata.
  const mp4 = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "tests", "fixtures", "sample.mp4"));
  await page
    .locator('input[name="photos"]')
    .setInputFiles([{ name: "doc-video.mp4", mimeType: "video/mp4", buffer: mp4 }]);
  await page.getByRole("button", { name: "Unggah dokumentasi" }).click();
  await expect(page.locator(".doc-item")).toHaveCount(4);
  const videoThumbBox = await page
    .locator(".doc-item")
    .first()
    .locator(".photo-viewer-thumb")
    .boundingBox();
  // Thumbnail video harus proporsional sama dengan thumbnail foto, tidak
  // melebar/menggelembung sesuai dimensi asli video.
  expect(Math.abs(videoThumbBox.width - desktopThumbBox.width)).toBeLessThan(5);
  expect(Math.abs(videoThumbBox.height - desktopThumbBox.height)).toBeLessThan(5);
  await page
    .locator(".doc-item")
    .first()
    .getByRole("button", { name: "Lihat Foto" })
    .click();
  const videoModal = page.getByRole("dialog");
  await expect(videoModal.locator("video.evidence-photo")).toBeVisible();
  await page.waitForFunction(() => {
    const video = document.querySelector("video.evidence-photo");
    return video && video.readyState >= 2; // HAVE_CURRENT_DATA: metadata+data termuat
  });
  await page.screenshot({ path: "/tmp/kknt-doc-video-modal.png" });
  await page.keyboard.press("Escape");
  await page.screenshot({ path: "/tmp/kknt-doc-grid-with-video.png" });
  check("video documentation thumbnail sized correctly and playable (Range support)");
  await page.setViewportSize({ width: 768, height: 1024 });
  await noOverflow();
  const docGridBox = await page.locator(".doc-grid").boundingBox();
  const firstThumbBox = await page
    .locator(".doc-item")
    .first()
    .locator(".photo-viewer-thumb")
    .boundingBox();
  expect(firstThumbBox.width).toBeLessThan(docGridBox.width * 0.6);
  await page.screenshot({ path: "/tmp/kknt-doc-grid-tablet.png" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  check("activity documentation panel spans full width on tablet/desktop");
  await page.locator("input[name=photo]").setInputFiles({
    name: "test-fixture.png",
    mimeType: "image/png",
    buffer: png,
  });
  // Foto bukti kehadiran juga harus dapat preview + tombol batal, sama seperti dokumentasi.
  await expect(page.locator(".attendance-photo-picker .doc-pending-item")).toHaveCount(1);
  await page.waitForFunction(() => {
    const img = document.querySelector(".attendance-photo-picker img");
    return img && img.complete && img.naturalWidth > 0;
  });
  await expect(page.locator(".attendance-photo-picker")).toContainText("test-fixture.png");
  await page.screenshot({ path: "/tmp/kknt-attendance-photo-picker.png", fullPage: true });
  check("attendance proof photo shows preview with filename before submit");
  await page.getByRole("button", { name: "Kirim kehadiran" }).click();
  await expect(page.locator(".review-card")).toHaveCount(1);
  // Azzam adalah pembuat kegiatan ini, jadi kehadirannya sendiri otomatis disetujui
  // (tanpa langkah review manual) — lihat server/app.mjs autoApprove di endpoint attendance.
  await expect(page.locator(".review-card .badge.approved")).toHaveText(
    "Disetujui",
  );
  await expect(
    page.locator(".review-card").getByRole("button", { name: "Simpan review" }),
  ).toHaveCount(0);
  check("creator's own attendance auto-approved without manual review step");
  const photoButton = page
    .locator(".review-card")
    .getByRole("button", { name: "Lihat Foto" });
  await expect(photoButton).toBeVisible();
  await expect(page.locator(".evidence-photo")).toHaveCount(0);
  await photoButton.click();
  const photoDialog = page.getByRole("dialog", { name: /Azzam Syaiful Islam/ });
  await expect(photoDialog).toBeVisible();
  await expect(photoDialog.locator(".evidence-photo")).toBeVisible();
  await page.screenshot({ path: "/tmp/kknt-attendance-photo-modal-desktop.png" });
  await page.keyboard.press("Escape");
  await expect(photoDialog).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await photoButton.click();
  const mobilePhotoDialog = page.getByRole("dialog", {
    name: /Azzam Syaiful Islam/,
  });
  await expect(mobilePhotoDialog).toBeVisible();
  const mobilePhotoBox = await mobilePhotoDialog.boundingBox();
  expect(Math.abs(mobilePhotoBox.y + mobilePhotoBox.height / 2 - 844 / 2)).toBeLessThan(3);
  await expect(
    mobilePhotoDialog.getByRole("link", { name: "Unduh foto" }),
  ).toBeVisible();
  await noOverflow();
  await page.screenshot({ path: "/tmp/kknt-attendance-photo-modal-mobile.png" });
  const photoDownload = page.waitForEvent("download");
  await mobilePhotoDialog.getByRole("link", { name: "Unduh foto" }).click();
  expect((await photoDownload).suggestedFilename()).toMatch(/test-fixture\.png$/);
  await page.getByRole("button", { name: "Tutup foto" }).click();
  await expect(page.getByRole("dialog", { name: /Azzam Syaiful Islam/ })).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 1000 });
  check(
    "photo attendance upload, private review photo, auto-approved for creator",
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
  await expect(
    attendanceMember.locator(".attendance-history-row", {
      hasText: "Uji integrasi frontend",
    }),
  ).toBeVisible();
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
  // Bukti transaksi juga harus dapat preview + tombol batal sebelum submit (komponen reusable).
  await expect(page.locator(".editor-panel .doc-pending-item")).toHaveCount(1);
  await expect(page.locator(".editor-panel .doc-pending-item")).toContainText("bukti-test.png");
  check("transaction proof shows preview with filename before submit");
  await page.screenshot({ path: "/tmp/kknt-transaction-receipt-preview.png", fullPage: true });
  await page.getByRole("button", { name: "Publikasikan transaksi" }).click();
  await page.waitForURL("**/app/anggaran");
  await expect(
    page.getByRole("heading", { name: "Transaksi uji UI sementara" }),
  ).toBeVisible();
  const financeTransaction = page
    .locator(".transaction")
    .filter({ hasText: "Transaksi uji UI sementara" });
  const receiptPhotoButton = financeTransaction.getByRole("button", {
    name: /Lihat Foto/,
  });
  await expect(receiptPhotoButton).toBeVisible();
  await expect(financeTransaction).not.toContainText("bukti-test.png");
  await receiptPhotoButton.click();
  const receiptDialog = page.getByRole("dialog", {
    name: "Transaksi uji UI sementara",
  });
  await expect(receiptDialog).toBeVisible();
  await expect(receiptDialog.locator(".evidence-photo")).toBeVisible();
  await expect(
    receiptDialog.getByRole("link", { name: "Unduh foto" }),
  ).toBeVisible();
  await page.screenshot({ path: "/tmp/kknt-finance-receipt-modal.png" });
  await page.getByRole("button", { name: "Tutup foto" }).click();
  await expect(receiptDialog).toHaveCount(0);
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
  const financeAudit = page.locator(".audit-disclosure").filter({ hasText: "Riwayat perubahan keuangan" });
  await financeAudit.locator("summary").click();
  const latestAudit = financeAudit.locator(".audit-row").first();
  await expect(latestAudit.locator(".audit-action")).toHaveText("Transaksi diperbarui");
  await expect(latestAudit.locator("h3")).toHaveText("Transaksi uji UI sementara");
  await expect(latestAudit.locator(".audit-change")).toBeVisible();
  await expect(financeAudit.locator("pre")).toHaveCount(0);
  await expect(financeAudit).not.toContainText("finance.update");
  await page.screenshot({ path: "/tmp/kknt-finance-audit-friendly.png", fullPage: true });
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
  await expect(page.locator(".existing-receipts .doc-pending-item")).toHaveCount(1);
  await page.screenshot({ path: "/tmp/kknt-transaction-receipt-edit.png", fullPage: true });
  await page.getByRole("button", { name: "Hapus bukti-test.png" }).click();
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await page.waitForURL("**/app/anggaran");
  await expect(
    page
      .locator(".transaction")
      .filter({ hasText: "Transaksi uji UI sementara" })
      .getByRole("button", { name: /Lihat Foto/ }),
  ).toHaveCount(0);
  check("PDF export and explicit receipt removal");
  const transactionCard = page.locator(".transaction").filter({ hasText: "Transaksi uji UI sementara" });
  await transactionCard.getByRole("button", { name: "Hapus" }).click();
  await page.getByRole("button", { name: "Ya, pindahkan" }).click();
  await expect(page.getByRole("heading", { name: "Transaksi uji UI sementara" })).toHaveCount(0);
  await page.locator(".finance-trash summary").click();
  const trashRow = page.locator(".trash-row").filter({ hasText: "Transaksi uji UI sementara" });
  await expect(trashRow).toBeVisible();
  await trashRow.getByRole("button", { name: "Pulihkan" }).click();
  await expect(page.getByRole("heading", { name: "Transaksi uji UI sementara" })).toBeVisible();
  await page.locator(".transaction").filter({ hasText: "Transaksi uji UI sementara" }).getByRole("button", { name: "Hapus" }).click();
  await page.getByRole("button", { name: "Ya, pindahkan" }).click();
  const trashPanel = page.locator(".finance-trash");
  if (!(await trashPanel.evaluate((element) => element.open))) {
    await trashPanel.locator("summary").click();
  }
  const deletedRow = page.locator(".trash-row").filter({ hasText: "Transaksi uji UI sementara" });
  await deletedRow.getByRole("button", { name: "Hapus permanen" }).click();
  await page.getByRole("button", { name: "Ya, hapus permanen" }).click();
  await expect(deletedRow).toHaveCount(0);
  await expect(page.locator(".finance-trash summary")).toContainText("(0)");
  check("finance soft delete, restore and permanent delete UI");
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
  await goto("/app/kegiatan/" + late.id);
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
  await page
    .locator("form.attendance-form")
    .getByLabel("Keterangan kehadiran", { exact: false })
    .selectOption("izin");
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
  await page.evaluate(() =>
    localStorage.setItem("kknt-sidebar-collapsed", "1"),
  );
  await goto("/app");
  await noOverflow();
  const mobileMainBox = await page.locator(".app-main").boundingBox();
  expect(mobileMainBox.x).toBeLessThan(2);
  expect(mobileMainBox.width).toBeGreaterThan(370);
  await expect(page.locator(".app-sidebar")).toBeHidden();
  check("desktop sidebar-collapsed state doesn't shift mobile layout");
  await page.evaluate(() =>
    localStorage.setItem("kknt-sidebar-collapsed", "0"),
  );
  for (const route of [
    "/app",
    "/app/kegiatan",
    "/app/proker",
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
  await page.getByRole("button", { name: "Lainnya" }).click();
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

  const coordinatorCredentials = readFileSync(
    path.join(dataDir, "initial-credentials.csv"),
    "utf8",
  )
    .split("\n")
    .find((line) => line.includes("chiko.oriza"))
    .match(/"([^"]*)"/g)
    .map((value) => value.slice(1, -1));
  const coordinatorContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    timezoneId: "Asia/Jakarta",
  });
  const coordinatorPage = await coordinatorContext.newPage();
  coordinatorPage.setDefaultTimeout(12000);
  coordinatorPage.on("pageerror", (error) => errors.push(error.message));
  await coordinatorPage.goto(origin + "/login");
  await coordinatorPage.getByLabel("Username", { exact: true }).fill(coordinatorCredentials[1]);
  await coordinatorPage.locator("input[name=password]").fill(coordinatorCredentials[2]);
  await coordinatorPage.getByRole("button", { name: "Masuk ruang tim" }).click();
  await coordinatorPage.waitForURL("**/app/pengaturan");
  const coordinatorPassword = randomBytes(24).toString("base64url");
  await coordinatorPage.getByLabel("Kata sandi saat ini").fill(coordinatorCredentials[2]);
  await coordinatorPage.getByLabel("Kata sandi baru", { exact: false }).first().fill(coordinatorPassword);
  await coordinatorPage.getByLabel("Konfirmasi kata sandi baru").fill(coordinatorPassword);
  await coordinatorPage.getByRole("button", { name: "Perbarui kata sandi" }).click();
  await coordinatorPage.goto(origin + "/app/kegiatan/baru");
  // Koordinator wajib selalu pilih program (menentukan hak kelola di backend),
  // bahkan untuk jenis "Rapat" — field tidak boleh hilang untuk mereka.
  await expect(
    coordinatorPage.getByRole("combobox", { name: "Program kerja", exact: true }),
  ).toBeVisible();
  // Buat kegiatan proker atas nama koordinator, lalu uji auto-approve diri sendiri
  // dan daftar "belum mengisi kehadiran" untuk sisa anggota program.
  await coordinatorPage.getByLabel("Jenis kegiatan").selectOption("proker");
  await coordinatorPage
    .getByRole("combobox", { name: "Program kerja", exact: true })
    .selectOption({ label: "MD 2 (Kolam ikan)" });
  await coordinatorPage
    .getByLabel("Nama kegiatan")
    .fill("Uji notSubmitted koordinator — hanya database sementara");
  await coordinatorPage
    .getByLabel("Lokasi", { exact: true })
    .fill("Lingkungan pengujian lokal");
  const coordinatorStarts = new Date(Date.now() - 3600000),
    coordinatorEnds = new Date(Date.now() - 1800000);
  await coordinatorPage.getByLabel("Mulai (WIB)").fill(wib(coordinatorStarts));
  await coordinatorPage.getByLabel("Selesai (WIB)").fill(wib(coordinatorEnds));
  await coordinatorPage.getByRole("button", { name: "Terbitkan kegiatan" }).click();
  await coordinatorPage.waitForURL(/\/app\/kegiatan\/\d+$/);
  await coordinatorPage.locator('input[name=photo]').setInputFiles({
    name: "coordinator-fixture.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await coordinatorPage.getByRole("button", { name: "Kirim kehadiran" }).click();
  await expect(
    coordinatorPage.locator(".review-card .badge.approved"),
  ).toHaveText("Disetujui");
  await expect(
    coordinatorPage.getByRole("heading", { name: "Belum mengisi kehadiran." }),
  ).toBeVisible();
  const notSubmittedItems = coordinatorPage.locator(".not-submitted-item");
  const notSubmittedCount = await notSubmittedItems.count();
  // Target default kegiatan baru adalah "Seluruh anggota", jadi yang belum mengisi
  // mencakup semua 30 anggota aktif dikurangi koordinator yang sudah auto-approved.
  expect(notSubmittedCount).toBe(29);
  await expect(
    notSubmittedItems.filter({ hasText: "Chiko Oriza Destano" }),
  ).toHaveCount(0);
  await coordinatorPage.screenshot({ path: "/tmp/kknt-not-submitted-list.png", fullPage: true });
  check(
    "coordinator auto-approved on own attendance; sees not-submitted participant list",
  );
  // Koordinator menandai satu peserta langsung (dropdown + tombol "Tandai", tanpa foto).
  const firstNotSubmitted = notSubmittedItems.first();
  const firstName = (
    await firstNotSubmitted.locator(".mark-attendance-person span").textContent()
  ).trim();
  await firstNotSubmitted.locator("select").selectOption("izin");
  await firstNotSubmitted.getByRole("button", { name: "Tandai" }).click();
  await expect(coordinatorPage.getByText(`${firstName} ditandai Izin.`)).toBeVisible();
  await expect(
    coordinatorPage.locator(".not-submitted-item").filter({ hasText: firstName }),
  ).toHaveCount(0);
  await expect(coordinatorPage.locator(".not-submitted-item")).toHaveCount(
    notSubmittedCount - 1,
  );
  check("coordinator marks one participant's attendance directly without a photo");
  // Tombol "Tandai semua Hadir" menandai seluruh sisa peserta sekaligus.
  await coordinatorPage
    .getByRole("button", { name: "Tandai semua Hadir" })
    .click();
  await expect(
    coordinatorPage.getByText(
      "Semua peserta yang belum mengisi ditandai Hadir.",
    ),
  ).toBeVisible();
  await expect(
    coordinatorPage.getByText("Semua peserta sudah mengisi."),
  ).toBeVisible();
  await expect(coordinatorPage.locator(".not-submitted-item")).toHaveCount(0);
  await coordinatorPage.screenshot({
    path: "/tmp/kknt-mark-attendance-all-done.png",
    fullPage: true,
  });
  check("coordinator marks all remaining participants attended with one click");
  await coordinatorPage.goto(origin + "/app/rekap-kehadiran");
  await expect(coordinatorPage.getByRole("heading", { name: "Rekap kehadiran." })).toBeVisible();
  await expect(coordinatorPage.getByText("Cakupan anggota:", { exact: false })).toContainText("MD 2 (Kolam ikan)");
  const coordinatorMemberCount = await coordinatorPage.locator(".attendance-member").count();
  expect(coordinatorMemberCount).toBeGreaterThan(0);
  expect(coordinatorMemberCount).toBeLessThan(30);
  await coordinatorPage.getByLabel("Jenis kegiatan").selectOption("proker");
  await coordinatorPage.getByLabel("Dari tanggal").fill("2020-01-01");
  await coordinatorPage.getByLabel("Sampai tanggal").fill("2099-12-31");
  const exportLink = coordinatorPage.getByRole("link", { name: "Export Excel" });
  await expect(exportLink).toHaveAttribute("href", /type=proker.*from=2020-01-01.*to=2099-12-31/);
  const coordinatorDownload = coordinatorPage.waitForEvent("download");
  await exportLink.click();
  expect((await coordinatorDownload).suggestedFilename()).toMatch(/rekap-kehadiran-anggota\.xlsx$/);
  await coordinatorContext.close();
  check("coordinator attendance report is program-scoped with filters and export");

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
