import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  Component,
} from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  NavLink,
  Outlet,
  Navigate,
  useLocation,
} from "react-router-dom";
import {
  Menu,
  X,
  ArrowUpRight,
  LayoutDashboard,
  ClipboardCheck,
  ChartNoAxesColumnIncreasing,
  Wallet,
  Users,
  Settings,
  LogOut,
  CalendarDays,
  Sprout,
  FileClock,
  ArrowLeft,
  Leaf,
  PanelLeftClose,
  PanelLeftOpen,
  MoreHorizontal,
  Droplets,
} from "lucide-react";
import {
  Auth,
  api,
  Logo,
  Button,
  Loading,
  ErrorNotice,
  useAuth,
  initial,
  Empty,
  ActionLink,
} from "./lib";
import { Landing, Programs, Organization } from "./Public";
import { Activities, ActivityDetail, ActivityEditor } from "./Activities";
import { Dashboard, MyAttendance, Login } from "./Workspace";
import { Finance, FinanceEditor } from "./Finance";
import { NotificationCenter } from "./Notifications";
import { AttendanceReport } from "./AttendanceReport";
import { IotDevices } from "./Iot";
import {
  Users as UserList,
  UserEditor,
  Settings as AccountSettings,
  Audit,
} from "./Admin";

function RouteFocus() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    const titleMap = {
      "/": "Beranda",
      "/struktur": "Struktur tim",
      "/proker": "Program kerja",
      "/login": "Masuk",
      "/app": "Ruang tim",
      "/app/kegiatan": "Kegiatan",
      "/app/proker": "Program kerja",
      "/app/absensi": "Kehadiran saya",
      "/app/rekap-kehadiran": "Rekap kehadiran",
      "/app/anggaran": "Keuangan",
      "/app/iot": "Perangkat IoT",
      "/app/pengguna": "Anggota & akses",
      "/app/pengaturan": "Pengaturan",
    };
    document.title = `${titleMap[pathname] || "Ruang kolaborasi"} · Suling Karya`;
  }, [pathname]);
  return null;
}
function useDrawerState() {
  const ref = useRef(),
    timerRef = useRef(),
    [isOpen, setIsOpen] = useState(false),
    location = useLocation();

  const close = useCallback(() => {
    const dialog = ref.current;
    if (!dialog?.open || dialog.classList.contains("is-closing")) return;
    window.clearTimeout(timerRef.current);
    dialog.classList.remove("is-open");
    dialog.classList.add("is-closing");
    setIsOpen(false);
    const reduced = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    timerRef.current = window.setTimeout(
      () => {
        dialog.close();
        dialog.classList.remove("is-closing");
      },
      reduced ? 0 : 300,
    );
  }, []);

  const open = () => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    window.clearTimeout(timerRef.current);
    dialog.classList.remove("is-closing", "is-open");
    dialog.showModal();
    setIsOpen(true);
    // Paksa browser membaca posisi awal di luar layar sebelum transisi dimulai.
    void dialog.offsetWidth;
    dialog.classList.add("is-open");
  };

  useEffect(() => {
    close();
  }, [location.pathname, close]);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  return { ref, isOpen, open, close };
}
function DrawerDialog({ state, children }) {
  return (
    <dialog
      ref={state.ref}
      aria-label="Navigasi"
      className="mobile-drawer"
      onCancel={(e) => {
        e.preventDefault();
        state.close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) state.close();
      }}
      onClose={() => {
        state.ref.current?.classList.remove("is-open", "is-closing");
      }}
    >
      <div className="drawer-inner">
        <div className="drawer-heading">
          <Logo />
          <button
            className="icon-button"
            aria-label="Tutup navigasi"
            onClick={state.close}
          >
            <X size={23} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Drawer({ children, buttonLabel = "Buka navigasi", trigger }) {
  const state = useDrawerState();
  return (
    <>
      {trigger ? (
        trigger({ open: state.open, isOpen: state.isOpen })
      ) : (
        <button
          className="icon-button mobile-menu-button"
          aria-label={buttonLabel}
          aria-expanded={state.isOpen}
          onClick={state.open}
        >
          <Menu size={22} />
        </button>
      )}
      <DrawerDialog state={state}>{children}</DrawerDialog>
    </>
  );
}
function PublicLinks() {
  const { user } = useAuth();
  return (
    <>
      <NavLink to="/" end>
        Beranda
      </NavLink>
      <NavLink to="/struktur">Struktur tim</NavLink>
      <NavLink to="/proker">Program kerja</NavLink>
      <Link className="button nav-login" to={user ? "/app" : "/login"}>
        {user ? "Ruang tim" : "Masuk anggota"}
        <ArrowUpRight size={16} />
      </Link>
    </>
  );
}
function PublicLayout() {
  return (
    <>
      <a className="skip-link" href="#main">
        Lewati ke konten
      </a>
      <header className="public-header">
        <div className="wrap header-inner">
          <Logo />
          <nav className="public-nav" aria-label="Navigasi utama">
            <PublicLinks />
          </nav>
          <Drawer>
            <nav className="drawer-nav" aria-label="Navigasi seluler">
              <PublicLinks />
            </nav>
          </Drawer>
        </div>
      </header>
      <main id="main">
        <Outlet />
      </main>
      <footer className="public-footer">
        <div className="wrap footer-top">
          <div>
            <Logo />
            <p>
              Merawat kebersamaan.
              <br />
              Menggerakkan pengabdian.
            </p>
          </div>
          <div className="footer-links">
            <Link to="/struktur">Struktur tim</Link>
            <Link to="/proker">Program kerja</Link>
            <Link to="/app">
              Ruang anggota <ArrowUpRight size={15} />
            </Link>
          </div>
          <span className="footer-symbol">
            <Sprout size={50} strokeWidth={1} />
          </span>
        </div>
        <div className="wrap footer-bottom">
          <span>Suling Karya</span>
          <span>Dibangun untuk berkolaborasi, bertumbuh bersama.</span>
          <span>RUANG BERSAMA, CERITA KITA.</span>
        </div>
      </footer>
    </>
  );
}
function Protected({ admin = false, bph = false, attendanceReport = false }) {
  const { user, loading } = useAuth(),
    location = useLocation();
  if (loading) return <Loading />;
  if (!user)
    return (
      <Navigate
        replace
        to={`/login?next=${encodeURIComponent(location.pathname)}`}
      />
    );
  if (user.mustChangePassword && location.pathname !== "/app/pengaturan")
    return <Navigate replace to="/app/pengaturan" />;
  if (admin && user.role !== "superadmin")
    return (
      <Empty
        title="Ruang khusus superadmin."
        text="Akun Anda tidak memiliki akses untuk mengelola anggota."
      >
        <ActionLink to="/app">Kembali ke ringkasan</ActionLink>
      </Empty>
    );
  if (bph && !["superadmin", "bph"].includes(user.role))
    return (
      <Empty
        title="Ruang khusus BPH."
        text="Rekap seluruh anggota hanya tersedia untuk BPH dan superadmin."
      >
        <ActionLink to="/app">Kembali ke ringkasan</ActionLink>
      </Empty>
    );
  if (
    attendanceReport &&
    !["superadmin", "bph"].includes(user.role) &&
    !user.coordinatorProgramIds?.length
  )
    return (
      <Empty
        title="Akses rekap kehadiran terbatas."
        text="Halaman ini hanya tersedia untuk BPH, superadmin, dan koordinator program kerja."
      >
        <ActionLink to="/app">Kembali ke ringkasan</ActionLink>
      </Empty>
    );
  return <Outlet />;
}
function SidebarContent({ collapsed = false }) {
  const { user, setUser } = useAuth(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const items = [
    [LayoutDashboard, "Ringkasan", "/app"],
    [CalendarDays, "Kegiatan", "/app/kegiatan"],
    [ClipboardCheck, "Kehadiran saya", "/app/absensi"],
    [Wallet, "Keuangan", "/app/anggaran"],
    [Sprout, "Program kerja", "/app/proker"],
  ];
  async function logout() {
    setBusy(true);
    setError("");
    try {
      await api("/auth/logout", { method: "POST" });
      setUser(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="sidebar-label sidebar-nav-label">RUANG TIM</div>
      <nav className="sidebar-nav" aria-label="Navigasi ruang tim">
        {items.map(([Icon, label, path]) => (
          <NavLink
            end={path === "/app"}
            to={path}
            key={path}
            title={collapsed ? label : undefined}
          >
            <Icon size={19} />
            <span className="sidebar-nav-label">{label}</span>
          </NavLink>
        ))}
        {(["superadmin", "bph"].includes(user.role) ||
          user.coordinatorProgramIds?.length > 0) && (
          <NavLink
            to="/app/rekap-kehadiran"
            title={collapsed ? "Rekap kehadiran" : undefined}
          >
            <ChartNoAxesColumnIncreasing size={19} />
            <span className="sidebar-nav-label">Rekap kehadiran</span>
          </NavLink>
        )}
        {["superadmin", "bph"].includes(user.role) && (
          <NavLink to="/app/iot" title={collapsed ? "Perangkat IoT" : undefined}>
            <Droplets size={19} />
            <span className="sidebar-nav-label">Perangkat IoT</span>
          </NavLink>
        )}
        {user.role === "superadmin" && (
          <>
            <div className="sidebar-label sidebar-nav-label">ADMINISTRASI</div>
            <NavLink to="/app/pengguna" title={collapsed ? "Anggota & akses" : undefined}>
              <Users size={19} />
              <span className="sidebar-nav-label">Anggota & akses</span>
            </NavLink>
            <NavLink to="/app/audit" title={collapsed ? "Log audit" : undefined}>
              <FileClock size={19} />
              <span className="sidebar-nav-label">Log audit</span>
            </NavLink>
          </>
        )}
        <NavLink to="/app/pengaturan" title={collapsed ? "Pengaturan" : undefined}>
          <Settings size={19} />
          <span className="sidebar-nav-label">Pengaturan</span>
        </NavLink>
      </nav>
      <div className="sidebar-bottom">
        <Link
          className="back-to-site"
          to="/"
          title={collapsed ? "Ke halaman publik" : undefined}
        >
          <ArrowLeft size={17} />{" "}
          <span className="sidebar-nav-label">Ke halaman publik</span>
        </Link>
        <div className="sidebar-user">
          <span className="avatar">{initial(user.name)}</span>
          <div className="sidebar-nav-label sidebar-user-info">
            <strong>{user.name}</strong>
            <small>
              {user.bphTitle ||
                (user.role === "superadmin"
                  ? "Superadmin"
                  : user.role === "bph"
                    ? "Pengurus"
                    : "Anggota tim")}
            </small>
          </div>
        </div>
        <ErrorNotice message={error} />
        <button
          className="logout-button"
          onClick={logout}
          disabled={busy}
          title={collapsed ? "Keluar akun" : undefined}
        >
          <LogOut size={18} />
          <span className="sidebar-nav-label">
            {busy ? "Keluar…" : "Keluar akun"}
          </span>
        </button>
      </div>
    </>
  );
}
function BottomTabBar({ onMoreClick, moreOpen }) {
  const tabs = [
    [LayoutDashboard, "Ringkasan", "/app", true],
    [CalendarDays, "Kegiatan", "/app/kegiatan"],
    [ClipboardCheck, "Kehadiran", "/app/absensi"],
    [Wallet, "Keuangan", "/app/anggaran"],
  ];
  return (
    <nav className="bottom-tab-bar" aria-label="Navigasi utama seluler">
      {tabs.map(([Icon, label, path, end]) => (
        <NavLink
          end={end}
          to={path}
          key={path}
          className={({ isActive }) =>
            `bottom-tab-item${isActive ? " active" : ""}`
          }
        >
          <Icon size={21} />
          <span>{label}</span>
        </NavLink>
      ))}
      <button
        type="button"
        className="bottom-tab-item bottom-tab-more"
        aria-expanded={moreOpen}
        onClick={onMoreClick}
      >
        <MoreHorizontal size={21} />
        <span>Lainnya</span>
      </button>
    </nav>
  );
}
function AppLayout() {
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem("kknt-sidebar-collapsed") === "1",
  );
  useEffect(() => {
    localStorage.setItem("kknt-sidebar-collapsed", collapsed ? "1" : "0");
  }, [collapsed]);
  const drawer = useDrawerState();
  return (
    <div className={`app-shell ${collapsed ? "sidebar-is-collapsed" : ""}`}>
      <a className="skip-link" href="#workspace-main">
        Lewati ke konten
      </a>
      <aside className={`app-sidebar ${collapsed ? "is-collapsed" : ""}`}>
        <div className="sidebar-head">
          <Logo compact={collapsed} />
          <button
            type="button"
            className="sidebar-collapse-toggle"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Lebarkan sidebar" : "Ciutkan sidebar"}
            title={collapsed ? "Lebarkan sidebar" : "Ciutkan sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <PanelLeftClose size={18} />
            )}
          </button>
        </div>
        <SidebarContent collapsed={collapsed} />
      </aside>
      <div className="app-main">
        <header className="app-topbar">
          <div className="app-topbar-start">
            <button
              className="icon-button mobile-menu-button"
              aria-label="Buka navigasi"
              aria-expanded={drawer.isOpen}
              onClick={drawer.open}
            >
              <Menu size={22} />
            </button>
            <span className="topbar-breadcrumb">
              Ruang anggota <span>/</span> Suling Karya
            </span>
          </div>
          <NotificationCenter />
        </header>
        <main className="workspace-content" id="workspace-main">
          <Outlet />
        </main>
        <footer className="workspace-footer">
          <Leaf size={14} /> Suling Karya{" "}
          <span>Kolaborasi yang tertata. Pengabdian yang bermakna.</span>
        </footer>
      </div>
      <BottomTabBar onMoreClick={drawer.open} moreOpen={drawer.isOpen} />
      <DrawerDialog state={drawer}>
        <SidebarContent />
      </DrawerDialog>
    </div>
  );
}
class ErrorBoundary extends Component {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch(e) {
    console.error("UI render error", e);
  }
  render() {
    return this.state.error ? (
      <div className="wrap page-public">
        <Empty
          title="Halaman belum dapat ditampilkan."
          text="Muat ulang halaman untuk mencoba kembali. Perubahan yang belum dikirim tidak tersimpan."
        >
          <Button onClick={() => location.reload()}>Muat ulang</Button>
        </Empty>
      </div>
    ) : (
      this.props.children
    );
  }
}
export default function App() {
  const [user, setUser] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    api("/auth/me")
      .then(setUser)
      .catch((e) => {
        if (e.status !== 401) setError(e.message);
      })
      .finally(() => setLoading(false));
  }, []);
  return (
    <ErrorBoundary>
      <Auth.Provider value={{ user, setUser, loading }}>
        <BrowserRouter>
          <RouteFocus />
          {error && (
            <div className="connection-warning">
              <ErrorNotice message={`Koneksi akun belum tersedia: ${error}`} />
              <Button
                variant="secondary compact"
                onClick={() => window.location.reload()}
              >
                Coba lagi
              </Button>
            </div>
          )}
          <Routes>
            <Route element={<PublicLayout />}>
              <Route index element={<Landing />} />
              <Route path="struktur" element={<Organization />} />
              <Route path="proker" element={<Programs />} />
              <Route
                path="*"
                element={
                  <div className="wrap page-public not-found-page">
                    <span className="eyebrow">Halaman tidak ditemukan</span>
                    <p className="not-found-number" aria-hidden="true">
                      404
                    </p>
                    <h1>Sepertinya salah jalan.</h1>
                    <p className="not-found-text">
                      Halaman yang dicari tidak tersedia, mungkin tautannya
                      keliru atau sudah dipindahkan. Mari kembali ke ruang
                      bersama.
                    </p>
                    <ActionLink to="/">Ke beranda</ActionLink>
                  </div>
                }
              />
            </Route>
            <Route path="login" element={<Login />} />
            <Route element={<Protected />}>
              <Route path="app" element={<AppLayout />}>
                <Route index element={<Dashboard />} />
                <Route path="kegiatan" element={<Activities />} />
                <Route path="kegiatan/:id" element={<ActivityDetail />} />
                <Route path="kegiatan/baru" element={<ActivityEditor />} />
                <Route path="kegiatan/:id/edit" element={<ActivityEditor />} />
                <Route path="proker" element={<Programs embedded />} />
                <Route path="absensi" element={<MyAttendance />} />
                <Route element={<Protected attendanceReport />}>
                  <Route path="rekap-kehadiran" element={<AttendanceReport />} />
                </Route>
                <Route path="anggaran" element={<Finance />} />
                <Route path="anggaran/baru" element={<FinanceEditor />} />
                <Route path="anggaran/:id/edit" element={<FinanceEditor />} />
                <Route element={<Protected bph />}>
                  <Route path="iot" element={<IotDevices />} />
                </Route>
                <Route path="pengaturan" element={<AccountSettings />} />
                <Route element={<Protected admin />}>
                  <Route path="pengguna" element={<UserList />} />
                  <Route path="pengguna/baru" element={<UserEditor />} />
                  <Route path="pengguna/:id/edit" element={<UserEditor />} />
                  <Route path="audit" element={<Audit />} />
                </Route>
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
      </Auth.Provider>
    </ErrorBoundary>
  );
}
