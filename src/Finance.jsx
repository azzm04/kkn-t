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
                        {t.files?.map((f) => (
                          <a
                            key={f.id}
                            href={`/api/files/${f.id}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <Paperclip size={14} /> {f.name}
                          </a>
                        ))}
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
                        <Link
                          className="button secondary compact"
                          to={`/app/anggaran/${t.id}/edit`}
                        >
                          <Pencil size={15} /> Sunting
                        </Link>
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
            <FinanceAudit />
          </>
        )}
      </Resource>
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
export function AuditContent({ finance = false }) {
  const r = useResource(finance ? "/finance/audit" : "/audit");
  return (
    <Resource resource={r}>
      {r.data?.length ? (
        <div className="audit-list">
          {r.data.map((a, i) => (
            <div className="audit-row" key={a.id || i}>
              <div>
                <strong>{a.action || a.event || "Perubahan"}</strong>
                <p>
                  {a.actorName || a.userName || "Sistem"}
                  {a.entityType ? ` · ${a.entityType}` : ""}
                  {a.entityId ? ` #${a.entityId}` : ""}
                </p>
                {a.details && (
                  <pre>
                    {typeof a.details === "object"
                      ? JSON.stringify(a.details, null, 2)
                      : a.details}
                  </pre>
                )}
              </div>
              <small>{dateTime(a.createdAt || a.timestamp)}</small>
            </div>
          ))}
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
        <div className="existing-files">
          {t.files.map((f) => (
            <label className="check-item" key={f.id}>
              <input
                type="checkbox"
                checked={removed.includes(f.id)}
                onChange={(e) =>
                  setRemoved(
                    e.target.checked
                      ? [...removed, f.id]
                      : removed.filter((id) => id !== f.id),
                  )
                }
              />
              <span>
                Hapus{" "}
                <a href={`/api/files/${f.id}`} target="_blank" rel="noreferrer">
                  {f.name}
                </a>
              </span>
            </label>
          ))}
        </div>
      )}
      <Field
        label="Tambahkan bukti (opsional)"
        hint="Maksimal 3 bukti total. JPG, PNG, atau PDF, maksimal 5 MB per file. Bukti lama tetap tersimpan kecuali ditandai hapus."
      >
        <input
          type="file"
          name="receipts"
          multiple
          accept="image/jpeg,image/png,application/pdf"
        />
      </Field>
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
