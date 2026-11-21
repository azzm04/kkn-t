import React, { createContext, useContext, useEffect, useState, forwardRef, useImperativeHandle } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  LoaderCircle,
  AlertCircle,
  Inbox,
  Download,
  CheckCircle2,
  Eye,
  X,
  UploadCloud,
  FileText,
} from "lucide-react";
import logoMark from "./assets/logo-mark.png";

export async function api(path, options = {}) {
  const isForm = options.body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(!isForm && options.body
        ? { "Content-Type": "application/json" }
        : {}),
      ...options.headers,
    },
    body: options.body && !isForm ? JSON.stringify(options.body) : options.body,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(
      data?.error || "Verubahan belum berhasil. Silakan coba lagi.",
    );
    error.status = response.status;
    throw error;
  }
  return data;
}
export const Auth = createContext(null);
export const useAuth = () => useContext(Auth);
export function useResource(path) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    if (!path) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    api(path)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [path, version]);
  return { data, error, loading, reload: () => setVersion((v) => v + 1) };
}
export const money = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value || 0);
export const dateTime = (value) =>
  value
    ? new Intl.DateTimeFormat("id-ID", {
        dateStyle: "long",
        timeStyle: "short",
        timeZone: "Asia/Jakarta",
      }).format(new Date(value)) + " WIB"
    : "Belum ditentukan";
export const shortDate = (value) =>
  value
    ? new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Jakarta",
      }).format(new Date(value))
    : "—";
export function localWIB(value) {
  if (!value) return "";
  const d = new Date(new Date(value).getTime() + 7 * 3600000);
  return d.toISOString().slice(0, 16);
}
export const fromWIB = (value) => new Date(`${value}:00+07:00`).toISOString();
export const canCreate = (user) =>
  !!user &&
  (["superadmin", "bph"].includes(user.role) ||
    !!user.coordinatorProgramIds?.length);
export const initial = (name) =>
  (name || "?")
    .split(" ")
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
export function Logo({ light = false, compact = false }) {
  return (
    <Link
      className={`brand ${light ? "brand-light" : ""} ${compact ? "brand-compact" : ""}`}
      to="/"
      aria-label="Suling Karya — beranda"
    >
      <span className="brand-mark">
        <img src={logoMark} alt="" />
      </span>
      <span className="brand-label">
        Suling <b>Karya</b>
        <small>BERTUMBUH BERSAMA</small>
      </span>
    </Link>
  );
}
export function Button({ children, variant = "", className = "", ...props }) {
  return (
    <button className={`button ${variant} ${className}`} {...props}>
      {children}
    </button>
  );
}
export function PhotoViewer({
  src,
  title,
  alt,
  eyebrow = "FOTO",
  buttonLabel = "Lihat Foto",
  ariaLabel,
  className = "",
  thumbnail = false,
  isVideo = false,
}) {
  const [open, setOpen] = useState(false);
  const closeButton = React.useRef(null);
  const triggerButton = React.useRef(null);
  const titleId = React.useId();

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);
    closeButton.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
      triggerButton.current?.focus();
    };
  }, [open]);

  return (
    <>
      {thumbnail ? (
        <button
          ref={triggerButton}
          type="button"
          className={`photo-viewer-thumb ${className}`}
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-label={ariaLabel || buttonLabel}
        >
          {isVideo ? (
            <video src={src} muted preload="metadata" />
          ) : (
            <img src={src} alt={alt} loading="lazy" />
          )}
          <span className="photo-viewer-thumb-overlay">
            <Eye size={16} aria-hidden="true" /> {buttonLabel}
          </span>
        </button>
      ) : (
        <button
          ref={triggerButton}
          type="button"
          className={`button secondary photo-viewer-trigger ${className}`}
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-label={ariaLabel || buttonLabel}
        >
          <Eye size={17} aria-hidden="true" /> {buttonLabel}
        </button>
      )}
      {open && (
        <div
          className="photo-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <section
            className="photo-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
          >
            <header className="photo-modal-header">
              <div>
                <span className="eyebrow">{eyebrow}</span>
                <h2 id={titleId}>{title}</h2>
              </div>
              <div className="photo-modal-actions">
                <a
                  className="photo-modal-download"
                  href={src}
                  download
                  aria-label="Unduh foto"
                  title="Unduh foto"
                >
                  <Download size={20} aria-hidden="true" />
                </a>
                <button
                  ref={closeButton}
                  type="button"
                  className="photo-modal-close"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup foto"
                  title="Tutup foto"
                >
                  <X size={22} aria-hidden="true" />
                </button>
              </div>
            </header>
            <div className="photo-modal-canvas">
              {isVideo ? (
                <video className="evidence-photo" src={src} controls autoPlay />
              ) : (
                <img className="evidence-photo" src={src} alt={alt} />
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
export function ActionLink({ children, to, variant = "", ...props }) {
  return (
    <Link className={`button ${variant}`} to={to} {...props}>
      {children}
      <ArrowUpRight size={17} aria-hidden="true" />
    </Link>
  );
}
export function ErrorNotice({ message }) {
  return message ? (
    <div className="notice error" role="alert">
      <AlertCircle size={19} aria-hidden="true" />
      <span>{message}</span>
    </div>
  ) : null;
}
export function Success({ message }) {
  return message ? (
    <div className="notice success" role="status">
      <CheckCircle2 size={19} aria-hidden="true" />
      <span>{message}</span>
    </div>
  ) : null;
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" size={24} aria-hidden="true" /> Memuat
      ruang bersama…
    </div>
  );
}
export function Resource({ resource, children }) {
  if (resource.loading && !resource.data) return <Loading />;
  if (resource.error)
    return (
      <>
        <ErrorNotice message={resource.error} />
        <Button variant="secondary" onClick={resource.reload}>
          Coba lagi
        </Button>
      </>
    );
  return children;
}
export function Empty({
  title = "Belum ada kegiatan.",
  text = "Setiap perjalanan dimulai dari langkah pertama. Agenda yang dipublikasikan akan tampil di sini.",
  children,
  icon: Icon = Inbox,
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon size={30} strokeWidth={1.4} aria-hidden="true" />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
  );
}
export function PageHead({ eyebrow, title, description, children }) {
  return (
    <header className="page-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </header>
  );
}
export function Field({ label, hint, children, ...props }) {
  return (
    <label className={`field ${props.className || ""}`}>
      <span>{label}</span>
      {children || <input {...props} />}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function FileDropzone({
  label,
  hint,
  inputRef,
  name,
  accept,
  multiple = false,
  required = false,
  onChange,
  buttonLabel = "Pilih file",
  className = "",
}) {
  const id = React.useId();
  return (
    <div className={`field file-dropzone-field ${className}`}>
      <span>{label}</span>
      <label htmlFor={id} className="file-dropzone">
        <UploadCloud size={24} aria-hidden="true" />
        <span className="file-dropzone-action">{buttonLabel}</span>
        {hint && <span className="file-dropzone-hint">{hint}</span>}
        <input
          id={id}
          ref={inputRef}
          type="file"
          name={name}
          accept={accept}
          multiple={multiple}
          required={required}
          onChange={onChange}
        />
      </label>
    </div>
  );
}
// Dropzone + preview thumbnail per-file + tombol batal per-file, dipakai untuk
// semua upload foto/video/PDF di aplikasi (dokumentasi, bukti kehadiran, bukti
// transaksi) supaya perilakunya konsisten: bisa lihat apa yang mau diunggah dan
// batalkan satu per satu sebelum submit, bukan cuma daftar nama file statis.
// Pemanggil bisa panggil ref.current.reset() setelah submit berhasil untuk
// membersihkan preview dan mengosongkan pilihan.
export const FilePicker = forwardRef(function FilePicker(
  {
    label,
    hint,
    name,
    accept,
    multiple = false,
    required = false,
    maxSizeBytes,
    maxSizeLabel,
    buttonLabel,
    className = "",
  },
  ref,
) {
  const inputRef = React.useRef(null);
  const [items, setItems] = useState([]); // [{file, previewUrl, isVideo, isPdf}]
  function syncInputFiles(files) {
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(f);
    if (inputRef.current) inputRef.current.files = dt.files;
  }
  function addFiles(newFiles) {
    if (!newFiles.length) return;
    setItems((prev) => {
      const existingKeys = new Set(prev.map((p) => p.file.name + p.file.size));
      const additions = newFiles
        .filter((f) => !existingKeys.has(f.name + f.size))
        .map((f) => ({
          file: f,
          previewUrl: f.type.startsWith("image/") || f.type.startsWith("video/")
            ? URL.createObjectURL(f)
            : null,
          isVideo: f.type.startsWith("video/"),
          isPdf: f.type === "application/pdf",
        }));
      const next = [...prev, ...additions];
      syncInputFiles(next.map((p) => p.file));
      return next;
    });
  }
  function removeItem(index) {
    setItems((prev) => {
      const removed = prev[index];
      if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
      const next = prev.filter((_, i) => i !== index);
      syncInputFiles(next.map((p) => p.file));
      return next;
    });
  }
  useImperativeHandle(ref, () => ({
    reset() {
      setItems((prev) => {
        for (const p of prev) if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
        return [];
      });
      if (inputRef.current) inputRef.current.value = "";
    },
  }));
  return (
    <div className={`file-picker ${className}`}>
      <FileDropzone
        inputRef={inputRef}
        name={name}
        accept={accept}
        multiple={multiple}
        required={required && items.length === 0}
        label={label}
        hint={hint}
        buttonLabel={buttonLabel || (items.length ? "Tambah file lagi" : "Pilih file")}
        onChange={(e) => {
          const newFiles = Array.from(e.target.files);
          if (maxSizeBytes) {
            const tooBig = newFiles.find((f) => f.size > maxSizeBytes);
            e.target.setCustomValidity(tooBig ? `Setiap berkas maksimal ${maxSizeLabel || "ukuran yang diizinkan"}.` : "");
          }
          addFiles(newFiles);
        }}
      />
      {items.length > 0 && (
        <div className="doc-pending-grid">
          {items.map((p, i) => (
            <div className="doc-pending-item" key={p.file.name + p.file.size + i}>
              {p.isVideo ? (
                <video src={p.previewUrl} muted preload="metadata" />
              ) : p.isPdf || !p.previewUrl ? (
                <span className="doc-pending-file-icon">
                  <FileText size={28} aria-hidden="true" />
                </span>
              ) : (
                <img src={p.previewUrl} alt={p.file.name} />
              )}
              <button
                type="button"
                className="doc-pending-remove"
                onClick={() => removeItem(i)}
                aria-label={`Batalkan ${p.file.name}`}
                title={`Batalkan ${p.file.name}`}
              >
                <X size={14} aria-hidden="true" />
              </button>
              <span className="doc-pending-name">{p.file.name}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
});
export function Status({ value }) {
  const names = {
    pending: "Menunggu review",
    approved: "Disetujui",
    rejected: "Ditolak",
    hadir: "Hadir",
    izin: "Izin",
    sakit: "Sakit",
    rapat: "Rapat",
    proker: "Program kerja",
    income: "Pemasukan",
    expense: "Pengeluaran",
  };
  return <span className={`badge ${value}`}>{names[value] || value}</span>;
}
export function ExportLinks({ kind, query = "" }) {
  return (
    <div className="export-links">
      <a
        className="button secondary compact"
        href={`/api/export/${kind}?format=xlsx${query}`}
      >
        <Download size={16} aria-hidden="true" /> Excel
      </a>
      <a
        className="button secondary compact"
        href={`/api/export/${kind}?format=pdf${query}`}
      >
        <Download size={16} aria-hidden="true" /> PDF
      </a>
    </div>
  );
}
export function Checks({ label, options, value, onChange }) {
  return (
    <fieldset className="check-group">
      <legend>{label}</legend>
      <div>
        {options.map((o) => (
          <label className="check-item" key={o.value}>
            <input
              type="checkbox"
              checked={value.includes(o.value)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...value, o.value]
                    : value.filter((v) => v !== o.value),
                )
              }
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function useSubmit() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  return {
    busy,
    error,
    success,
    setError,
    run: async (fn, message = "Perubahan berhasil disimpan.") => {
      setBusy(true);
      setError("");
      setSuccess("");
      try {
        await fn();
        setSuccess(message);
        return true;
      } catch (e) {
        setError(e.message);
        return false;
      } finally {
        setBusy(false);
      }
    },
  };
}
export function Submit({ busy, children = "Simpan perubahan" }) {
  return (
    <Button type="submit" disabled={busy}>
      {busy ? (
        <>
          <LoaderCircle size={18} className="spin" /> Menyimpan…
        </>
      ) : (
        children
      )}
    </Button>
  );
}
export function ProgramSelect({
  programs,
  value,
  onChange,
  required = false,
  allLabel = "Tanpa program",
}) {
  return (
    <Field label="Program kerja">
      <select required={required} value={value ?? ""} onChange={onChange}>
        <option value="">{allLabel}</option>
        {(programs || []).map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
