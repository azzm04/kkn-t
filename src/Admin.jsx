import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Plus,
  Search,
  Pencil,
  KeyRound,
  ShieldCheck,
  Users as UsersIcon,
} from "lucide-react";
import {
  api,
  useAuth,
  useResource,
  Resource,
  PageHead,
  Button,
  ActionLink,
  Field,
  ErrorNotice,
  Success,
  Submit,
  useSubmit,
  Checks,
  Empty,
  initial,
} from "./lib";
import { AuditContent } from "./Finance";
export function Users() {
  const r = useResource("/users"),
    [search, setSearch] = useState(""),
    [role, setRole] = useState("");
  const list = (r.data || []).filter(
    (u) =>
      (!role || u.role === role) &&
      `${u.name} ${u.username}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <PageHead
        eyebrow="ADMINISTRASI TIM"
        title="Anggota & akses."
        description="Kelola akun, peran, dan keanggotaan program. Kata sandi anggota tidak dapat dilihat."
      >
        <ActionLink to="/app/pengguna/baru">
          <Plus size={18} /> Tambah anggota
        </ActionLink>
      </PageHead>
      <div className="filter-row">
        <label className="search-field">
          <Search size={18} />
          <span className="sr-only">Cari anggota</span>
          <input
            placeholder="Cari nama atau username…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="filter-select">
          <span className="sr-only">Filter peran</span>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">Semua peran</option>
            <option value="superadmin">Superadmin</option>
            <option value="bph">BPH</option>
            <option value="member">Anggota</option>
            <option value="iot">Akun IoT</option>
          </select>
        </label>
      </div>
      <Resource resource={r}>
        {list.length ? (
          <div className="users-list">
            {list.map((u) => (
              <article className="user-row panel" key={u.id}>
                <span className="avatar">{initial(u.name)}</span>
                <div className="user-main">
                  <h3>{u.name}</h3>
                  <p>
                    @{u.username} ·{" "}
                    {u.bphTitle || u.division || "Belum ada divisi"}
                  </p>
                </div>
                <div className="user-badges">
                  <span className="badge">
                    {u.role === "member"
                      ? "Anggota"
                      : u.role === "bph"
                        ? "BPH"
                        : u.role === "iot"
                          ? "Akun IoT"
                          : "Superadmin"}
                  </span>
                  <span
                    className={`badge ${u.active === false || u.active === 0 ? "rejected" : "approved"}`}
                  >
                    {u.active === false || u.active === 0
                      ? "Nonaktif"
                      : "Aktif"}
                  </span>
                </div>
                <Link
                  className="button secondary compact"
                  to={`/app/pengguna/${u.id}/edit`}
                >
                  <Pencil size={15} /> Kelola
                </Link>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            icon={UsersIcon}
            title="Anggota tidak ditemukan."
            text="Ubah kata kunci atau filter peran."
          />
        )}
      </Resource>
    </>
  );
}
export function UserEditor() {
  const { id } = useParams(),
    users = useResource(id ? "/users" : null),
    programs = useResource("/programs"),
    overview = useResource("/public/overview");
  const target = users.data?.find((u) => String(u.id) === id);
  return (
    <>
      <Link className="back-link" to="/app/pengguna">
        <ArrowLeft size={17} /> Daftar anggota
      </Link>
      <PageHead
        eyebrow="AKUN & KEANGGOTAAN"
        title={id ? "Kelola anggota." : "Anggota baru."}
        description="Peran pengurus dan koordinator program dikelola secara terpisah."
      />
      <Resource resource={users}>
        {!id || target ? (
          <UserForm
            user={target}
            programs={programs.data || []}
            divisions={overview.data?.divisions || []}
          />
        ) : (
          <Empty
            title="Akun tidak ditemukan."
            text="Kembali ke daftar anggota untuk memilih akun."
          />
        )}
      </Resource>
    </>
  );
}
function UserForm({ user: u, programs, divisions }) {
  const s = useSubmit(),
    nav = useNavigate(),
    [role, setRole] = useState(u?.role || "member"),
    [division, setDivision] = useState(u?.division || ""),
    [memberships, setMemberships] = useState(u?.programIds || []),
    [coordinators, setCoordinators] = useState(u?.coordinatorProgramIds || []);
  async function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    data.role = role;
    data.bphTitle = role === "bph" ? data.bphTitle : null;
    data.division = data.division || null;
    data.programIds = memberships;
    data.coordinatorProgramIds = coordinators;
    if (u) data.active = data.active === "on";
    await s.run(async () => {
      if (coordinators.some((id) => !memberships.includes(id)))
        throw Error(
          "Koordinator harus menjadi anggota program yang dikoordinasikan.",
        );
      await api(u ? `/users/${u.id}` : "/users", {
        method: u ? "PATCH" : "POST",
        body: data,
      });
      nav("/app/pengguna");
    });
  }
  return (
    <>
      <form className="panel form-stack editor-panel" onSubmit={submit}>
        <ErrorNotice message={s.error} />
        <Field
          label="Nama lengkap"
          name="name"
          required
          defaultValue={u?.name || ""}
        />
        <Field
          label="Username"
          name="username"
          required
          autoComplete="off"
          defaultValue={u?.username || ""}
          hint="Digunakan untuk masuk; bukan alamat email."
        />
        {!u && (
          <Field
            label="Kata sandi sementara"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            hint="Minimal 8 karakter. Sampaikan kepada anggota melalui saluran pribadi."
          />
        )}
        <div className="form-grid">
          <Field label="Peran akun">
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="member">Anggota</option>
              <option value="bph">Badan Pengurus Harian</option>
              <option value="superadmin">Superadmin</option>
              <option value="iot">Akun IoT (portal khusus)</option>
            </select>
          </Field>
          <Field label="Divisi">
            <select
              name="division"
              value={division}
              onChange={(e) => setDivision(e.target.value)}
            >
              <option value="">Tanpa divisi</option>
              {divisions.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </Field>
        </div>
        {role === "bph" && (
          <Field label="Jabatan BPH">
            <select name="bphTitle" required defaultValue={u?.bphTitle || ""}>
              <option value="">Pilih jabatan</option>
              {[
                "Ketua KKN",
                "Wakil Ketua KKN",
                "Sekretaris 1",
                "Sekretaris 2",
                "Bendahara 1",
                "Bendahara 2",
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
        )}
        <Checks
          label="Keanggotaan program"
          options={programs.map((p) => ({ value: p.id, label: p.name }))}
          value={memberships}
          onChange={setMemberships}
        />
        <Checks
          label="Koordinator program"
          options={programs.map((p) => ({ value: p.id, label: p.name }))}
          value={coordinators}
          onChange={setCoordinators}
        />
        {u && (
          <label className="check-item">
            <input
              name="active"
              type="checkbox"
              defaultChecked={u.active !== false && u.active !== 0}
            />
            Akun aktif — dapat masuk ke ruang tim
          </label>
        )}
        <div className="notice info">
          <ShieldCheck size={19} />
          <span>
            Superadmin terakhir tidak dapat dinonaktifkan atau diturunkan
            perannya. Koordinator hanya mengelola kegiatan programnya.
          </span>
        </div>
        <div className="form-actions">
          <Link className="button secondary" to="/app/pengguna">
            Batal
          </Link>
          <Submit busy={s.busy}>{u ? "Simpan anggota" : "Buat akun"}</Submit>
        </div>
      </form>
      {u && <PasswordReset user={u} />}
    </>
  );
}
function PasswordReset({ user }) {
  const s = useSubmit();
  return (
    <section className="panel editor-panel">
      <div className="panel-heading">
        <KeyRound size={21} />
        <h2>Atur ulang kata sandi</h2>
      </div>
      <p>
        Kata sandi lama tidak ditampilkan. Anggota wajib mengganti kata sandi
        sementara setelah masuk kembali.
      </p>
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          const el = e.currentTarget;
          const newPassword = new FormData(el).get("newPassword");
          s.run(async () => {
            await api(`/users/${user.id}/reset-password`, {
              method: "POST",
              body: { newPassword },
            });
            el.reset();
          }, "Kata sandi berhasil diatur ulang. Sampaikan kata sandi sementara melalui saluran pribadi.");
        }}
      >
        <ErrorNotice message={s.error} />
        <Success message={s.success} />
        <Field
          label="Kata sandi sementara baru"
          name="newPassword"
          type="password"
          minLength={8}
          autoComplete="new-password"
          required
        />
        <Submit busy={s.busy}>Atur ulang kata sandi</Submit>
      </form>
    </section>
  );
}
export function Settings() {
  const { user, setUser } = useAuth(),
    s = useSubmit();
  async function submit(e) {
    e.preventDefault();
    const el = e.currentTarget,
      data = Object.fromEntries(new FormData(el));
    if (data.newPassword !== data.confirmPassword) {
      s.setError("Konfirmasi kata sandi belum sama.");
      return;
    }
    await s.run(async () => {
      await api("/auth/password", {
        method: "POST",
        body: {
          currentPassword: data.currentPassword,
          newPassword: data.newPassword,
        },
      });
      setUser(await api("/auth/me"));
      el.reset();
    }, "Kata sandi berhasil diperbarui. Sesi pada perangkat lain sudah diakhiri.");
  }
  return (
    <>
      <PageHead
        eyebrow="PROFIL & KEAMANAN"
        title="Pengaturan akun."
        description="Jaga akses pribadi Anda agar ruang bersama tetap aman."
      />
      <div className="settings-grid">
        <section className="panel profile-panel">
          <div className="avatar large">{initial(user.name)}</div>
          <h2>{user.name}</h2>
          <p>@{user.username}</p>
          <span className="badge">{user.bphTitle || user.role}</span>
          <p className="muted">{user.division || "Badan Pengurus Harian"}</p>
          <p className="helper">
            Perubahan identitas, peran, dan keanggotaan dapat dilakukan oleh
            superadmin.
          </p>
        </section>
        <form className="panel form-stack" onSubmit={submit}>
          <h2>Ganti kata sandi</h2>
          {user.mustChangePassword && (
            <div className="notice info">
              Anda menggunakan kata sandi sementara. Buat kata sandi pribadi
              sebelum melanjutkan.
            </div>
          )}
          <ErrorNotice message={s.error} />
          <Success message={s.success} />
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
            hint="Minimal 8 karakter. Gunakan kata sandi unik yang tidak dipakai di layanan lain."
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
          <small className="helper">
            Perangkat lain akan keluar otomatis setelah perubahan.
          </small>
        </form>
      </div>
    </>
  );
}
export function Audit() {
  return (
    <>
      <PageHead
        eyebrow="JEJAK ADMINISTRASI"
        title="Log audit."
        description="Riwayat perubahan dan keputusan penting dalam ruang tim."
      />
      <section className="panel">
        <AuditContent />
      </section>
    </>
  );
}
