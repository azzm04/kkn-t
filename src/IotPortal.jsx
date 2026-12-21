import React, { useEffect, useState } from "react";
import { Droplets, LockKeyhole, LogOut, Eye, EyeOff, KeyRound } from "lucide-react";
import {
  api,
  ErrorNotice,
  Success,
  Field,
  Submit,
  useSubmit,
  Loading,
  Resource,
  useResource,
  Empty,
} from "./lib";
import { IotDevicesPanel } from "./Iot";

// Portal standalone khusus IoT, dibangun & dilayani terpisah dari aplikasi
// utama (lihat vite.config.js build.rollupOptions.input dan server/app.mjs
// blok static-serving berbasis Host header). Login di sini HANYA menerima
// akun berperan 'iot' (lihat /api/auth/login di server) -- akun BPH/member
// biasa ditolak meski kredensialnya benar, dan sebaliknya.
function PortalLogin({ onLoggedIn }) {
  const s = useSubmit();
  const [show, setShow] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    await s.run(async () => {
      const u = await api("/auth/login", { method: "POST", body });
      onLoggedIn(u);
    });
  }
  return (
    <div className="iot-portal-login">
      <div className="panel form-stack iot-portal-login-card">
        <span className="iot-portal-topbar-brand">
          <Droplets size={22} aria-hidden="true" /> Portal IoT
        </span>
        <p className="muted">Vertical Garden — Suling Karya</p>
        <form onSubmit={submit} className="form-stack">
          <ErrorNotice message={s.error} />
          <Field
            label="Username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck="false"
            required
            placeholder="Username akun IoT"
          />
          <Field label="Kata sandi">
            <div className="password-input">
              <input
                type={show ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                required
                placeholder="Kata sandi"
              />
              <button
                type="button"
                aria-label={show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                onClick={() => setShow((v) => !v)}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>
          <Submit busy={s.busy}>Masuk</Submit>
        </form>
      </div>
    </div>
  );
}

function PortalShell({ user, onLogout, children }) {
  return (
    <div className="iot-portal-shell">
      <header className="iot-portal-topbar">
        <span className="iot-portal-topbar-brand">
          <Droplets size={22} aria-hidden="true" /> Portal IoT
        </span>
        <div className="iot-device-actions">
          <span className="muted">{user.name}</span>
          <button type="button" className="button secondary compact" onClick={onLogout}>
            <LogOut size={15} /> Keluar
          </button>
        </div>
      </header>
      <main className="iot-portal-main">{children}</main>
    </div>
  );
}

// Wajib ganti kata sandi sementara sebelum bisa pakai portal (sama seperti
// alur di ruang tim utama) -- portal ini tidak punya halaman "Pengaturan"
// terpisah, cukup satu form ganti sandi yang memblokir akses sampai selesai.
function MustChangePassword({ onDone }) {
  const s = useSubmit();
  async function submit(e) {
    e.preventDefault();
    const el = e.currentTarget;
    const data = Object.fromEntries(new FormData(el));
    if (data.newPassword !== data.confirmPassword) {
      s.setError("Konfirmasi kata sandi belum sama.");
      return;
    }
    await s.run(async () => {
      await api("/auth/password", {
        method: "POST",
        body: { currentPassword: data.currentPassword, newPassword: data.newPassword },
      });
      onDone(await api("/auth/me"));
    });
  }
  return (
    <div className="iot-portal-login">
      <form onSubmit={submit} className="panel form-stack iot-portal-login-card">
        <span className="iot-portal-topbar-brand">
          <KeyRound size={22} aria-hidden="true" /> Ganti kata sandi
        </span>
        <p className="muted">
          Akun ini masih memakai kata sandi sementara. Buat kata sandi pribadi
          sebelum melanjutkan ke portal.
        </p>
        <ErrorNotice message={s.error} />
        <Field
          label="Kata sandi saat ini"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
        <Field
          label="Kata sandi baru"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
        <Field
          label="Konfirmasi kata sandi baru"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
        <Submit busy={s.busy}>Perbarui kata sandi</Submit>
      </form>
    </div>
  );
}

export function IotPortalApp() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api("/auth/me")
      .then(setUser)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function logout() {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
    }
  }

  if (loading) return <Loading />;
  if (!user) return <PortalLogin onLoggedIn={setUser} />;
  if (user.mustChangePassword) return <MustChangePassword onDone={setUser} />;
  return (
    <PortalShell user={user} onLogout={logout}>
      <IotDevicesPanel />
    </PortalShell>
  );
}
