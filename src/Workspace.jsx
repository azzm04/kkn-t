import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  ShieldCheck,
  Sprout,
  Plus,
  Search,
  LockKeyhole,
  ArrowLeft,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  api,
  useAuth,
  useResource,
  Resource,
  PageHead,
  ActionLink,
  Field,
  ErrorNotice,
  Submit,
  useSubmit,
  Empty,
  Status,
  ExportLinks,
  shortDate,
  dateTime,
  canCreate,
  Logo,
} from "./lib";
import { ActivityCards, Botanical } from "./Public";
export function Dashboard() {
  const { user } = useAuth(),
    r = useResource("/attendance/mine"),
    activities = useResource("/activities");
  return (
    <>
      <PageHead
        eyebrow="RUANG KOLABORASI KKNT PAK BIMA"
        title={`Halo, ${user.name.split(" ")[0]}.`}
        description="Setiap langkah berarti. Mari lanjutkan perjalanan bersama hari ini."
      >
        <ActionLink variant="secondary" to="/app/kegiatan">
          Jelajahi kegiatan
        </ActionLink>
      </PageHead>
      <section className="dashboard-banner">
        <div>
          <span className="eyebrow">SATU TIM. SATU SEMANGAT.</span>
          <h2>Hal baik tumbuh dari keterlibatan.</h2>
          <p>
            Catat kehadiran, ikuti perkembangan program,
            <br className="desktop-only" /> dan tetap terhubung dengan tim.
          </p>
          <ActionLink variant="light" to="/app/absensi">
            Lihat kehadiran saya
          </ActionLink>
        </div>
        <Sprout
          className="banner-sprout"
          size={190}
          strokeWidth={1}
          aria-hidden="true"
        />
      </section>
      <Resource resource={r}>
        {r.data && (
          <div className="metric-grid dashboard-metrics">
            <div className="metric-card">
              <span>
                <ClipboardCheck size={20} /> Kiriman saya
              </span>
              <strong>
                {r.data.length}
                <small> kiriman</small>
              </strong>
            </div>
            <div className="metric-card">
              <span>
                <Clock3 size={20} /> Menunggu review
              </span>
              <strong>
                {r.data.filter((a) => a.status === "pending").length}
                <small> kiriman</small>
              </strong>
            </div>
            <div className="metric-card">
              <span>
                <ShieldCheck size={20} /> Hadir disetujui
              </span>
              <strong>
                {
                  r.data.filter(
                    (a) => a.status === "approved" && a.kind === "hadir",
                  ).length
                }
                <small> kegiatan</small>
              </strong>
            </div>
          </div>
        )}
      </Resource>
      <div className="section-heading">
        <div>
          <span className="eyebrow">TERHUBUNG DENGAN TIM</span>
          <h2>Agenda bersama</h2>
        </div>
        {canCreate(user) && (
          <ActionLink to="/app/kegiatan/baru" variant="secondary">
            <Plus size={17} /> Buat kegiatan
          </ActionLink>
        )}
      </div>
      <Resource resource={activities}>
        {activities.data?.length ? (
          <ActivityCards activities={activities.data.slice(0, 4)} />
        ) : (
          <Empty
            icon={CalendarDays}
            title="Belum ada agenda yang dipublikasikan."
            text="Kegiatan tim akan tersedia di sini setelah dibuat oleh pengurus atau koordinator program."
          />
        )}
      </Resource>
      <div className="quick-links">
        <Link to="/app/proker">
          <Sprout size={24} />
          <div>
            <h3>Program kerja</h3>
            <p>Temukan tim dan peran Anda</p>
          </div>
          <ArrowUpRight size={21} />
        </Link>
        <Link to="/app/anggaran">
          <ShieldCheck size={24} />
          <div>
            <h3>Keuangan terbuka</h3>
            <p>Pantau penggunaan dana bersama</p>
          </div>
          <ArrowUpRight size={21} />
        </Link>
      </div>
    </>
  );
}
export function MyAttendance() {
  const { user } = useAuth(),
    r = useResource("/attendance/mine"),
    [status, setStatus] = useState("");
  const items = (r.data || []).filter((a) => !status || a.status === status);
  return (
    <>
      <PageHead
        eyebrow="CATATAN KETERLIBATAN"
        title="Kehadiran saya."
        description="Pantau kiriman kehadiran, izin, sakit, dan hasil review pengelola."
      >
        <ExportLinks kind="attendance" query={`&userId=${user.id}`} />
      </PageHead>
      <div className="filter-row">
        <label className="filter-select">
          <span className="sr-only">Status review</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Semua status</option>
            <option value="pending">Menunggu review</option>
            <option value="approved">Disetujui</option>
            <option value="rejected">Ditolak</option>
          </select>
        </label>
        <ActionLink variant="secondary" to="/app/kegiatan">
          Cari kegiatan
        </ActionLink>
      </div>
      <Resource resource={r}>
        {items.length ? (
          <div className="attendance-list">
            {items.map((a) => (
              <article className="panel attendance-row" key={a.id}>
                <div className="attendance-row-body">
                  <div className="status-pair">
                    <Status value={a.kind} />
                    <Status value={a.status} />
                  </div>
                  <h3>
                    <Link to={`/app/kegiatan/${a.activityId}`}>
                      {a.activityTitle || `Kegiatan #${a.activityId}`}
                    </Link>
                  </h3>
                  <p className="muted">Dikirim {dateTime(a.submittedAt)}</p>
                  {a.reason && <p className="prose">{a.reason}</p>}
                  {a.rejectionReason && (
                    <p className="notice error">{a.rejectionReason}</p>
                  )}
                </div>
                <ActionLink
                  variant="secondary compact"
                  to={`/app/kegiatan/${a.activityId}`}
                >
                  Detail
                </ActionLink>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            icon={ClipboardCheck}
            title={
              status
                ? "Tidak ada kiriman dengan status ini."
                : "Belum ada kehadiran yang dikirim."
            }
            text="Pilih kegiatan yang Anda ikuti untuk mengirim foto kehadiran atau alasan ketidakhadiran."
          >
            <ActionLink to="/app/kegiatan" variant="secondary">
              Lihat kegiatan
            </ActionLink>
          </Empty>
        )}
      </Resource>
    </>
  );
}
export function Login() {
  const { user, setUser } = useAuth(),
    [params] = useSearchParams(),
    nav = useNavigate(),
    s = useSubmit(),
    [show, setShow] = useState(false);
  const next = params.get("next");
  const destination =
    next?.startsWith("/") && !next.startsWith("//") ? next : "/app";
  async function submit(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    await s.run(async () => {
      const u = await api("/auth/login", { method: "POST", body });
      setUser(u);
      nav(u.mustChangePassword ? "/app/pengaturan" : destination, {
        replace: true,
      });
    });
  }
  return (
    <div className="login-page">
      <div className="login-art">
        <Logo />
        <div>
          <span className="eyebrow">SELAMAT DATANG KEMBALI</span>
          <h1>
            Tempat ide
            <br />
            bertemu aksi.
          </h1>
          <p>
            Ruang kecil untuk kolaborasi
            <br />
            dan pengabdian yang berarti.
          </p>
        </div>
        <Botanical small />
        <span className="login-art-footer">
          KKNT PAK BIMA · BERTUMBUH BERSAMA
        </span>
      </div>
      <main className="login-main">
        <Link className="back-link" to="/">
          <ArrowLeft size={17} /> Kembali ke beranda
        </Link>
        <div className="login-box">
          <span className="login-icon">
            <LockKeyhole size={24} />
          </span>
          <span className="eyebrow">RUANG ANGGOTA</span>
          <h2>Masuk, lalu bergerak.</h2>
          <p>Gunakan akun yang diberikan oleh pengurus tim.</p>
          {user ? (
            <div className="panel">
              <p>
                Anda sudah masuk sebagai <strong>{user.name}</strong>.
              </p>
              <ActionLink
                to={user.mustChangePassword ? "/app/pengaturan" : "/app"}
              >
                Buka ruang tim
              </ActionLink>
            </div>
          ) : (
            <form onSubmit={submit} className="form-stack">
              <ErrorNotice message={s.error} />
              <Field
                label="Username"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck="false"
                required
                placeholder="Username Anda"
              />
              <Field label="Kata sandi">
                <div className="password-input">
                  <input
                    type={show ? "text" : "password"}
                    name="password"
                    autoComplete="current-password"
                    required
                    placeholder="Kata sandi Anda"
                  />
                  <button
                    type="button"
                    aria-label={
                      show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
                    }
                    onClick={() => setShow((v) => !v)}
                  >
                    {show ? <EyeOff size={19} /> : <Eye size={19} />}
                  </button>
                </div>
              </Field>
              <Submit busy={s.busy}>
                Masuk ruang tim <ArrowUpRight size={18} />
              </Submit>
            </form>
          )}
          <div className="login-help">
            <ShieldCheck size={19} />
            <p>
              Belum punya akun atau lupa kata sandi?
              <br />
              <strong>Hubungi superadmin tim.</strong> Tidak ada pendaftaran
              publik.
            </p>
          </div>
        </div>
        <small className="login-footer">
          Satu tim, beragam peran. Satu semangat pengabdian.
        </small>
      </main>
    </div>
  );
}
