import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    proxy: { "/api": { target: "http://127.0.0.1:4311", changeOrigin: false } },
  },
  // Dua entry HTML dalam satu build: index.html (ruang tim utama) dan
  // index-iot.html (portal IoT standalone, lihat server/app.mjs untuk
  // pemilihan file berdasarkan Host header). Keduanya berbagi semua modul
  // (React, lib.jsx, styles.css, dst) lewat bundler yang sama.
  build: {
    outDir: "dist",
    rollupOptions: {
      input: {
        main: "index.html",
        iot: "index-iot.html",
      },
    },
  },
});
