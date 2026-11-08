import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  Plus,
  Pencil,
  Paperclip,
  Search,
  FileText,
  Trash2,
  RotateCcw,
  LoaderCircle,
  CalendarDays,
  ClipboardCheck,
  KeyRound,
  UserCog,
  X,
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
  ProgramSelect,
  Empty,
  Status,
  ExportLinks,
  money,
  shortDate,
  dateTime,
  Button,
  PhotoViewer,
  FilePicker,
} from "./lib";

export function Finance() {
  const r = useResource("/finance"),
    programs = useResource("/programs"),
    [search, setSearch] = useState(""),
    [program, setProgram] = useState(""),
    [type, setType] = useState("");
  const transactions = (r.data?.transactions || []).filter(
    (t) =>
      (!program || String(t.programId) === program) &&
      (!type || t.type === type) &&
      `${t.title} ${t.category}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <PageHead
        eyebrow="TRANSPARAN & TERDOKUMENTASI"
        title="Buku keuangan."
        description="Catatan pemasukan, pengeluaran, dan bukti transaksi tim."
      >
        {r.data?.canManage && (
          <ActionLink to="/app/anggaran/baru">
            <Plus size={18} /> Catat transaksi
          </ActionLink>
        )}
      </PageHead>
      <Resource resource={r}>
        {r.data && (
          <>
            <div className="metric-grid">
              <div className="metric-card green">
                <span>
                  <Wallet size={20} /> Saldo saat ini
                </span>
                <strong>{money(r.data.balance)}</strong>
                <small>Seluruh transaksi tercatat</small>
              </div>
              <div className="metric-card">
                <span>
                  <ArrowDownLeft size={20} /> Total pemasukan
                </span>
                <strong>{money(r.data.income)}</strong>
                <small>Dana masuk</small>
              </div>
              <div className="metric-card">
                <span>
                  <ArrowUpRight size={20} /> Total pengeluaran
                </span>
                <strong>{money(r.data.expense)}</strong>
                <small>Dana yang digunakan</small>
              </div>
            </div>
            <div className="section-heading finance-heading">
              <h2>Riwayat transaksi</h2>
              <ExportLinks
                kind="finance"
                query={program ? `&programId=${program}` : ""}
              />
            </div>
            <div className="filter-row">
              <label className="search-field">
                <Search size={18} />
                <span className="sr-only">Cari transaksi</span>
                <input
                  placeholder="Cari transaksi…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <label className="filter-select">
                <span className="sr-only">Filter program</span>
                <select
                  value={program}
                  onChange={(e) => setProgram(e.target.value)}
                >
                  <option value="">Semua program</option>
                  {programs.data?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="filter-select">
                <span className="sr-only">Jenis transaksi</span>
                <select value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="">Semua jenis</option>
                  <option value="income">Pemasukan</option>
                  <option value="expense">Pengeluaran</option>
                </select>
              </label>
            </div>
            {transactions.length ? (
              <div className="transactions">
                {transactions.map((t) => (
                  <article className="transaction panel" key={t.id}>
                    <div className={`transaction-icon ${t.type}`}>
                      {t.type === "income" ? (
                        <ArrowDownLeft size={23} />
                      ) : (
                        <ArrowUpRight size={23} />
                      )}
                    </div>
                    <div className="transaction-main">
                      <div className="transaction-title">
                        <h3>{t.title}</h3>
                        <Status value={t.type} />
                      </div>
                      <p className="muted">
                        {shortDate(`${t.date}T00:00:00+07:00`)} ·{" "}
                        {t.category || "Tanpa kategori"} ·{" "}
                        {programs.data?.find((p) => p.id === t.programId)
                          ?.name || "Umum"}
                      </p>
                      {t.notes && <p className="prose">{t.notes}</p>}
                      <div className="receipt-list">
                        {t.files?.map((f, index) =>
                          f.mime === "application/pdf" ? (
                            <a
                              key={f.id}
                              href={`/api/files/${f.id}`}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Buka PDF bukti ${index + 1}: ${t.title}`}
                            >
                              <FileText size={14} /> Buka PDF
                            </a>
                          ) : (
                            <PhotoViewer
                              key={f.id}
                              src={`/api/files/${f.id}`}
                              title={t.title}
                              eyebrow="BUKTI TRANSAKSI"
                              alt={`Bukti transaksi ${t.title}`}
                              ariaLabel={`Lihat Foto bukti ${index + 1}: ${t.title}`}
                              className="receipt-thumb"
                              thumbnail
                            />
                          ),
                        )}
                      </div>
                      <small className="muted">
                        Oleh {t.createdByName} · Diperbarui{" "}
                        {dateTime(t.updatedAt)}
                      </small>
                    </div>
                    <div className="transaction-end">
                      <strong
                        className={t.type === "income" ? "text-green" : ""}
                      >
                        {t.type === "income" ? "+" : "−"} {money(t.amount)}
                      </strong>
                      {r.data.canManage && (
                        <div className="transaction-actions">
                          <Link
                            className="button secondary compact"
                            to={`/app/anggaran/${t.id}/edit`}
                          >
                            <Pencil size={15} /> Sunting
                          </Link>
                          <DeleteTransaction transaction={t} reload={r.reload} />
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <Empty
                icon={Wallet}
                title={
                  search || program || type
                    ? "Transaksi belum ditemukan."
                    : "Buku keuangan masih kosong."
                }
                text={
                  search || program || type
                    ? "Ubah pencarian atau filter untuk melihat transaksi lainnya."
                    : "Pemasukan dan pengeluaran akan muncul setelah dicatat bendahara. Tidak ada nominal perkiraan."
                }
              />
            )}
            {r.data.canManage && (
              <FinanceTrash
                transactions={r.data.deletedTransactions || []}
                reload={r.reload}
              />
            )}
            <FinanceAudit />
          </>
        )}
      </Resource>
    </>
  );
}
function DeleteTransaction({ transaction: t, reload }) {
  const [open, setOpen] = useState(false);
  const s = useSubmit();
  async function remove() {
    const ok = await s.run(
      () => api(`/finance/${t.id}`, { method: "DELETE" }),
      "Transaksi dipindahkan ke sampah.",
    );
    if (ok) {
      setOpen(false);
      reload();
    }
  }
  return (
    <>
      <Button variant="danger compact" onClick={() => setOpen(true)}>
        <Trash2 size={15} /> Hapus
      </Button>
      {open && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi hapus transaksi"
          onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <div className="modal">
            <h2>Pindahkan transaksi ke sampah?</h2>
            <p className="prose">
              <strong>{t.title}</strong> tidak lagi dihitung dalam saldo dan
              laporan, tetapi masih dapat dipulihkan.
            </p>
            <ErrorNotice message={s.error} />
            <div className="modal-actions">
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Batal
              </Button>
              <Button variant="danger" disabled={s.busy} onClick={remove}>
                {s.busy ? (
                  <><LoaderCircle size={18} className="spin" /> Menghapus…</>
                ) : (
                  "Ya, pindahkan"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
function FinanceTrash({ transactions, reload }) {
  const s = useSubmit();
  const [permanent, setPermanent] = useState(null);
  async function restore(t) {
    const ok = await s.run(
      () => api(`/finance/${t.id}/restore`, { method: "POST" }),
      "Transaksi berhasil dipulihkan.",
    );
    if (ok) reload();
  }
  async function removePermanent() {
    const ok = await s.run(
      () => api(`/finance/${permanent.id}/permanent`, { method: "DELETE" }),
      "Transaksi dihapus permanen.",
    );
    if (ok) {
      setPermanent(null);
      reload();
    }
  }
  return (
    <>
      <details className="panel audit-disclosure finance-trash">
        <summary>
          <Trash2 size={18} /> Sampah transaksi ({transactions.length})
        </summary>
        {transactions.length ? (
          <div className="trash-list">
            {transactions.map((t) => (
              <div className="trash-row" key={t.id}>
                <div>
                  <strong>{t.title}</strong>
                  <p className="muted">
                    {t.type === "income" ? "Pemasukan" : "Pengeluaran"} · {money(t.amount)}
                  </p>
                  <small className="muted">
                    Dihapus {dateTime(t.deletedAt)} oleh {t.deletedByName || "pengelola"}
                  </small>
                </div>
                <div className="trash-actions">
                  <Button
                    variant="ghost compact"
                    disabled={s.busy}
                    onClick={() => restore(t)}
                  >
                    <RotateCcw size={15} /> Pulihkan
                  </Button>
                  <Button
                    variant="danger compact"
                    disabled={s.busy}
                    onClick={() => setPermanent(t)}
                  >
                    <Trash2 size={15} /> Hapus permanen
                  </Button>
                </div>
              </div>
            ))}
            <ErrorNotice message={s.error} />
          </div>
        ) : (
          <Empty title="Sampah kosong." text="Transaksi yang dihapus akan tampil di sini." />
        )}
      </details>
      {permanent && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi hapus permanen transaksi"
          onClick={(e) => e.target === e.currentTarget && setPermanent(null)}
        >
          <div className="modal">
            <h2>Hapus permanen?</h2>
            <p className="prose">
              Transaksi <strong>{permanent.title}</strong> beserta semua bukti
              akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.
            </p>
            <ErrorNotice message={s.error} />
            <div className="modal-actions">
              <Button variant="ghost" onClick={() => setPermanent(null)}>
                Batal
              </Button>
              <Button variant="danger" disabled={s.busy} onClick={removePermanent}>
                {s.busy ? (
                  <><LoaderCircle size={18} className="spin" /> Menghapus…</>
                ) : (
                  "Ya, hapus permanen"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
function FinanceAudit() {
  const { user } = useAuth();
  if (!["superadmin", "bph"].includes(user.role)) return null;
  return (
    <details className="panel audit-disclosure">
      <summary>
        <FileText size={18} /> Riwayat perubahan keuangan
      </summary>
      <AuditContent finance />
    </details>
  );
}
const auditActions = {
  "finance.create": { label: "Transaksi dibuat", verb: "mencatat transaksi baru", tone: "success", icon: Plus },
  "finance.update": { label: "Transaksi diperbarui", verb: "memperbarui transaksi", tone: "info", icon: Pencil },
  "finance.soft_delete": { label: "Dipindahkan ke sampah", verb: "memindahkan transaksi ke sampah", tone: "warning", icon: Trash2 },
  "finance.restore": { label: "Transaksi dipulihkan", verb: "memulihkan transaksi", tone: "success", icon: RotateCcw },
  "finance.hard_delete": { label: "Dihapus permanen", verb: "menghapus transaksi secara permanen", tone: "danger", icon: Trash2 },
  "activity.create": { label: "Kegiatan dibuat", verb: "membuat kegiatan baru", tone: "success", icon: CalendarDays },
  "activity.update": { label: "Kegiatan diperbarui", verb: "memperbarui kegiatan", tone: "info", icon: CalendarDays },
  "activity.delete": { label: "Kegiatan dihapus", verb: "menghapus kegiatan", tone: "danger", icon: Trash2 },
  "attendance.submit": { label: "Absensi dikirim", verb: "mengirim absensi", tone: "success", icon: ClipboardCheck },
  "attendance.resubmit": { label: "Absensi dikirim ulang", verb: "mengirim ulang absensi", tone: "info", icon: ClipboardCheck },
  "attendance.override": { label: "Absensi dibantu admin", verb: "mencatat absensi atas nama anggota", tone: "warning", icon: ClipboardCheck },
  "attendance.review": { label: "Absensi ditinjau", verb: "meninjau absensi", tone: "info", icon: ClipboardCheck },
  "attendance.review.override": { label: "Review admin", verb: "meninjau absensi dengan kewenangan admin", tone: "warning", icon: ClipboardCheck },
  "documentation.add": { label: "Dokumentasi ditambahkan", verb: "menambahkan dokumentasi", tone: "success", icon: Paperclip },
  "documentation.delete": { label: "Dokumentasi dihapus", verb: "menghapus dokumentasi", tone: "danger", icon: Trash2 },
  "user.create": { label: "Akun dibuat", verb: "membuat akun anggota", tone: "success", icon: UserCog },
  "user.update": { label: "Akun diperbarui", verb: "memperbarui data anggota", tone: "info", icon: UserCog },
  "password.change": { label: "Kata sandi diubah", verb: "mengubah kata sandi akun", tone: "info", icon: KeyRound },
  "password.reset": { label: "Kata sandi direset", verb: "mereset kata sandi anggota", tone: "warning", icon: KeyRound },
};
const auditFields = {
  finance: ["title", "type", "amount", "category", "date", "programId", "notes", "files"],
  activity: ["title", "type", "programId", "location", "startsAt", "endsAt", "targetType", "targetIds", "notes"],
  user: ["name", "username", "role", "bphTitle", "division", "active", "programIds", "coordinatorProgramIds"],
  attendance: ["kind", "status", "reason", "rejectionReason", "overrideReason"],
};
const auditFieldLabels = {
  title: "Judul",
  type: "Jenis",
  amount: "Nominal",
  category: "Kategori",
  date: "Tanggal transaksi",
  programId: "Program kerja",
  notes: "Catatan",
  files: "Bukti transaksi",
  location: "Lokasi",
  startsAt: "Mulai",
  endsAt: "Selesai",
  targetType: "Sasaran peserta",
  targetIds: "Target terpilih",
  name: "Nama",
  username: "Username",
  role: "Peran",
  bphTitle: "Jabatan BPH",
  division: "Divisi",
  active: "Status akun",
  programIds: "Keanggotaan program",
  coordinatorProgramIds: "Koordinator program",
  kind: "Kehadiran",
  status: "Status",
  reason: "Alasan",
  rejectionReason: "Alasan penolakan",
  overrideReason: "Alasan bantuan admin",
  count: "Jumlah dokumentasi",
};
const auditTypeLabels = {
  income: "Pemasukan",
  expense: "Pengeluaran",
  rapat: "Rapat",
  proker: "Program kerja",
  hadir: "Hadir",
  izin: "Izin",
  sakit: "Sakit",
  pending: "Menunggu review",
  approved: "Disetujui",
  rejected: "Ditolak",
  superadmin: "Superadmin",
  bph: "BPH",
  member: "Anggota",
  all: "Seluruh anggota",
  division: "Divisi tertentu",
  program: "Anggota program tertentu",
  members: "Anggota terpilih",
};
function auditSnapshots(audit) {
  const details = audit.details && typeof audit.details === "object" ? audit.details : {};
  return {
    details,
    before: details.before && typeof details.before === "object" ? details.before : null,
    after: details.after && typeof details.after === "object" ? details.after : null,
  };
}
function auditProgramName(id, programs) {
  return programs.find((program) => Number(program.id) === Number(id))?.name || "Program tidak tersedia";
}
function auditValue(field, value, programs, snapshot = {}) {
  if (value === null || value === undefined || value === "") return "Kosong";
  if (field === "amount") return money(value);
  if (field === "date") return shortDate(`${value}T00:00:00+07:00`);
  if (["startsAt", "endsAt", "createdAt", "updatedAt", "deletedAt"].includes(field)) return dateTime(value);
  if (field === "programId") return auditProgramName(value, programs);
  if (["programIds", "coordinatorProgramIds"].includes(field)) {
    return value.length ? value.map((id) => auditProgramName(id, programs)).join(", ") : "Tidak ada";
  }
  if (field === "files") return value.length ? value.map((file) => file.name).join(", ") : "Tidak ada bukti";
  if (field === "active") return value ? "Aktif" : "Nonaktif";
  if (field === "targetIds") {
    if (!Array.isArray(value) || !value.length) return "Tidak ada";
    if (snapshot.targetType === "program") return value.map((id) => auditProgramName(id, programs)).join(", ");
    if (snapshot.targetType === "members") return `${value.length} anggota dipilih`;
    return value.map((target) => {
      if (target === "__bph__") return "BPH";
      if (String(target).startsWith("__coordinator_program__:")) return `Koordinator · ${auditProgramName(String(target).split(":")[1], programs)}`;
      return target;
    }).join(", ");
  }
  if (field === "count") return `${value} foto`;
  if (auditTypeLabels[value]) return auditTypeLabels[value];
  if (Array.isArray(value)) return value.length ? value.join(", ") : "Tidak ada";
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (typeof value === "object") return "Detail tersimpan";
  const text = String(value);
  return text.length > 180 ? `${text.slice(0, 177)}…` : text;
}
function auditSubject(audit) {
  const { details, before, after } = auditSnapshots(audit);
  const snapshot = after || before || details.activity || details.previous || details;
  if (audit.action === "documentation.add" && details.count) return `${details.count} foto dokumentasi`;
  if (snapshot?.title) return snapshot.title;
  if (snapshot?.name) return snapshot.name;
  if (snapshot?.userName) return `Absensi ${snapshot.userName}`;
  return { finance: "Catatan keuangan", activity: "Kegiatan", attendance: "Absensi anggota", user: "Akun anggota" }[audit.entityType] || "Perubahan sistem";
}
function AuditDetails({ audit, programs }) {
  const { details, before, after } = auditSnapshots(audit);
  const fields = auditFields[audit.entityType] || [];
  if (audit.action?.endsWith(".update") && before && after) {
    const changes = fields.filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]));
    if (!changes.length) return null;
    return (
      <div className="audit-changes" aria-label="Rincian perubahan">
        {changes.map((field) => (
          <div className="audit-change" key={field}>
            <span>{auditFieldLabels[field] || field}</span>
            <div>
              <del>{auditValue(field, before[field], programs, before)}</del>
              <span aria-hidden="true">→</span>
              <ins>{auditValue(field, after[field], programs, after)}</ins>
            </div>
          </div>
        ))}
      </div>
    );
  }
  const snapshot = after || before || details.activity || (audit.entityType === "user" ? details : null);
  const factSource = snapshot || details;
  const factFields = snapshot
    ? fields.filter((field) => !["title", "name"].includes(field) && factSource[field] !== undefined && factSource[field] !== null && factSource[field] !== "")
    : ["kind", "status", "reason", "rejectionReason", "overrideReason", "count"].filter((field) => factSource[field] !== undefined && factSource[field] !== null && factSource[field] !== "");
  if (!factFields.length) return null;
  return (
    <dl className="audit-facts">
      {factFields.map((field) => (
        <div className="audit-fact" key={field}>
          <dt>{auditFieldLabels[field] || field}</dt>
          <dd>{auditValue(field, factSource[field], programs, factSource)}</dd>
        </div>
      ))}
    </dl>
  );
}
export function AuditContent({ finance = false }) {
  const r = useResource(finance ? "/finance/audit" : "/audit");
  const programs = useResource("/programs");
  return (
    <Resource resource={r}>
      {r.data?.length ? (
        <div className="audit-list">
          {r.data.map((a) => {
            const action = auditActions[a.action] || { label: "Perubahan tercatat", verb: "melakukan perubahan", tone: "neutral", icon: FileText };
            const Icon = action.icon;
            return (
              <article className={`audit-row ${action.tone}`} key={a.id}>
                <div className="audit-icon" aria-hidden="true"><Icon size={19} /></div>
                <div className="audit-content">
                  <div className="audit-heading">
                    <span className="audit-action">{action.label}</span>
                    <time dateTime={a.createdAt || a.timestamp}>{dateTime(a.createdAt || a.timestamp)}</time>
                  </div>
                  <h3>{auditSubject(a)}</h3>
                  <p className="audit-byline"><strong>{a.actorName || a.userName || "Sistem"}</strong> {action.verb}.</p>
                  <AuditDetails audit={a} programs={programs.data || []} />
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty
          title="Belum ada perubahan tercatat."
          text="Jejak aktivitas akan tampil setelah ada perubahan data."
        />
      )}
    </Resource>
  );
}
export function FinanceEditor() {
  const { id } = useParams(),
    r = useResource("/finance"),
    programs = useResource("/programs");
  return (
    <>
      <Link className="back-link" to="/app/anggaran">
        <ArrowLeft size={17} /> Buku keuangan
      </Link>
      <PageHead
        eyebrow="CATATAN KEUANGAN"
        title={id ? "Sunting transaksi." : "Catat transaksi."}
        description="Transaksi langsung dipublikasikan kepada anggota. Pastikan nominal dan bukti sudah sesuai."
      />
      <Resource resource={r}>
        {r.data?.canManage ? (
          !id || r.data.transactions.some((t) => String(t.id) === id) ? (
            <FinanceForm
              transaction={r.data.transactions.find((t) => String(t.id) === id)}
              programs={programs.data || []}
            />
          ) : (
            <Empty
              title="Transaksi tidak ditemukan."
              text="Kembali ke buku keuangan untuk memilih transaksi."
            />
          )
        ) : (
          <Empty
            title="Akses kelola terbatas."
            text="Hanya bendahara dan superadmin yang dapat mengubah catatan keuangan."
          />
        )}
      </Resource>
    </>
  );
}
function FinanceForm({ transaction: t, programs }) {
  const s = useSubmit(),
    nav = useNavigate(),
    [type, setType] = useState(t?.type || "expense"),
    [program, setProgram] = useState(t?.programId ?? ""),
    [removed, setRemoved] = useState([]);
  async function submit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    data.set("type", type);
    data.set("removeFileIds", JSON.stringify(removed));
    const files = data.getAll("receipts").filter((f) => f.size);
    if (files.length + (t?.files?.length || 0) - removed.length > 3) {
      s.setError(
        "Maksimal 3 bukti total. Hapus bukti lama atau kurangi file baru.",
      );
      return;
    }
    for (const f of files) {
      if (f.size > 5 * 1024 * 1024) {
        s.setError(`File ${f.name} melebihi batas 5 MB.`);
        return;
      }
    }
    await s.run(async () => {
      await api(t ? `/finance/${t.id}` : "/finance", {
        method: t ? "PATCH" : "POST",
        body: data,
      });
      nav("/app/anggaran");
    });
  }
  return (
    <form className="panel form-stack editor-panel" onSubmit={submit}>
      <ErrorNotice message={s.error} />
      <Field label="Jenis transaksi">
        <select
          name="type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="expense">Pengeluaran</option>
          <option value="income">Pemasukan</option>
        </select>
      </Field>
      <Field
        label="Judul transaksi"
        name="title"
        defaultValue={t?.title || ""}
        required
        maxLength={200}
      />
      <div className="form-grid">
        <Field
          label="Nominal (Rp)"
          name="amount"
          type="number"
          min="1"
          step="1"
          max="9007199254740991"
          defaultValue={t?.amount || ""}
          required
          hint="Rupiah penuh, tanpa titik atau koma."
        />
        <Field
          label="Tanggal transaksi"
          name="date"
          type="date"
          defaultValue={
            t?.date ||
            new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" })
          }
          required
        />
      </div>
      <div className="form-grid">
        <Field
          label="Kategori"
          name="category"
          defaultValue={t?.category || ""}
          required
          placeholder="Contoh: konsumsi, perlengkapan"
        />
        <Field label="Program kerja">
          <select
            name="programId"
            value={program}
            onChange={(e) => setProgram(e.target.value)}
          >
            <option value="">Umum / tanpa program</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Catatan">
        <textarea name="notes" rows={4} defaultValue={t?.notes || ""} />
      </Field>
      <div className="form-divider" />
      <h3>Bukti transaksi</h3>
      {!!t?.files?.length && (
        <div className="doc-pending-grid existing-receipts">
          {t.files.map((f) => {
            const isImage = f.mime?.startsWith("image/");
            const marked = removed.includes(f.id);
            return (
              <div
                className={`doc-pending-item${marked ? " doc-pending-item-removed" : ""}`}
                key={f.id}
              >
                {isImage ? (
                  <PhotoViewer
                    className="doc-thumb"
                    src={`/api/files/${f.id}`}
                    alt={f.name}
                    title={f.name}
                    eyebrow="BUKTI TRANSAKSI"
                    buttonLabel="Lihat Bukti"
                    thumbnail
                  />
                ) : (
                  <a
                    className="doc-pending-file-icon"
                    href={`/api/files/${f.id}`}
                    target="_blank"
                    rel="noreferrer"
                    title={f.name}
                  >
                    <FileText size={28} aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  className={`doc-pending-remove${marked ? " doc-pending-remove-active" : ""}`}
                  onClick={() =>
                    setRemoved(
                      marked
                        ? removed.filter((id) => id !== f.id)
                        : [...removed, f.id],
                    )
                  }
                  aria-label={marked ? `Batalkan penghapusan ${f.name}` : `Hapus ${f.name}`}
                  title={marked ? `Batalkan penghapusan ${f.name}` : `Hapus ${f.name}`}
                >
                  <X size={14} aria-hidden="true" />
                </button>
                <span className="doc-pending-name">
                  {marked ? "Akan dihapus: " : ""}
                  {f.name}
                </span>
              </div>
            );
          })}
        </div>
      )}
      <FilePicker
        label="Tambahkan bukti (opsional)"
        hint="Maksimal 3 bukti total. JPG, PNG, atau PDF, maksimal 5 MB per file. Bukti lama tetap tersimpan kecuali ditandai hapus."
        name="receipts"
        accept="image/jpeg,image/png,application/pdf"
        multiple
        maxSizeBytes={5 * 1024 * 1024}
        maxSizeLabel="5 MB"
      />
      <div className="notice info">
        Perubahan nominal, keterangan, dan bukti akan masuk riwayat audit.
      </div>
      <div className="form-actions">
        <Link className="button secondary" to="/app/anggaran">
          Batal
        </Link>
        <Submit busy={s.busy}>
          {t ? "Simpan perubahan" : "Publikasikan transaksi"}
        </Submit>
      </div>
    </form>
  );
}
