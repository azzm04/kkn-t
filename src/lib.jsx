import React, { createContext, useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  LoaderCircle,
  Leaf,
  AlertCircle,
  Inbox,
  Download,
  CheckCircle2,
} from "lucide-react";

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
export function Logo({ light = false }) {
  return (
    <Link
      className={`brand ${light ? "brand-light" : ""}`}
      to="/"
      aria-label="KKNT Pak Bima — beranda"
    >
      <span className="brand-mark">
        <Leaf size={23} strokeWidth={1.6} />
      </span>
      <span>
        KKNT <b>Pak Bima</b>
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
