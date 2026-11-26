import React, { useDeferredValue, useMemo, useState } from "react";
import { AlertTriangle, CalendarDays, CheckCircle2, Download, Search, TrendingUp, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, Empty, PageHead, Resource, dateTime, useAuth, useResource } from "./lib";

const emptyFilters = { search: "", division: "", type: "all", from: "", to: "" };
const statusNames = {
  hadir: "Hadir",
  izin: "Izin",
  sakit: "Sakit",
  alpa: "Alpa",
  pending: "Menunggu review",
  rejected: "Ditolak",
  open: "Deadline terbuka",
};
const countItems = [
  ["hadir", "Hadir"],
  ["izin", "Izin"],
  ["sakit", "Sakit"],
  ["alpa", "Alpa"],
  ["pending", "Menunggu"],
  ["rejected", "Ditolak"],
  ["open", "Belum absen"],
];

function queryString(filters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value && !(key === "type" && value === "all")) params.set(key, value);
  }
  return params.toString();
}

function rateTone(rate) {
  if (rate === null) return "unrated";
  if (rate >= 80) return "good";
  if (rate >= 60) return "watch";
  return "low";
}

export function AttendanceReport() {
  const { user } = useAuth();
  const coordinatorView = !["superadmin", "bph"].includes(user.role);
  const [filters, setFilters] = useState(emptyFilters);
  const deferredSearch = useDeferredValue(filters.search);
  const queryFilters = useMemo(
    () => ({ ...filters, search: deferredSearch }),
    [filters, deferredSearch],
  );
  const query = useMemo(() => queryString(queryFilters), [queryFilters]);
  const resource = useResource(`/attendance/summary${query ? `?${query}` : ""}`);
  const set = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const hasActiveFilters = Boolean(
    filters.search ||
      filters.division ||
      filters.type !== "all" ||
      filters.from ||
      filters.to,
  );

  function reset() {
    setFilters(emptyFilters);
  }

  return (
    <>
      <PageHead
        eyebrow={coordinatorView ? "MONITORING PROGRAM KERJA" : "MONITORING BPH"}
        title="Rekap kehadiran."
        description={coordinatorView
          ? "Pantau konsistensi kehadiran anggota dari program kerja yang Anda koordinasikan."
          : "Pantau konsistensi kehadiran seluruh anggota dari kegiatan yang memang wajib mereka ikuti."}
      >
        <a
          className="button"
          href={`/api/export/attendance-summary${query ? `?${query}` : ""}`}
          download
        >
          <Download size={17} aria-hidden="true" /> Export Excel
        </a>
      </PageHead>

      <Resource resource={resource}>
        {resource.data && (
          <>
            <div className="attendance-metrics">
              <div className="attendance-metric">
                <span><Users size={19} /> Anggota tampil</span>
                <strong>{resource.data.summary.memberCount}</strong>
              </div>
              <div className="attendance-metric">
                <span><TrendingUp size={19} /> Rata-rata hadir</span>
                <strong>{resource.data.summary.averageRate === null ? "—" : `${resource.data.summary.averageRate}%`}</strong>
              </div>
              <div className="attendance-metric good">
                <span><CheckCircle2 size={19} /> Minimal 80%</span>
                <strong>{resource.data.summary.goodStanding}</strong>
              </div>
              <div className="attendance-metric low">
                <span><AlertTriangle size={19} /> Perlu perhatian</span>
                <strong>{resource.data.summary.needsAttention}</strong>
              </div>
            </div>

            <div className="panel attendance-filters" aria-label="Filter rekap kehadiran">
              <label className="attendance-search">
                <span>Cari anggota</span>
                <span className="attendance-search-control">
                  <Search size={17} aria-hidden="true" />
                  <input
                    type="search"
                    value={filters.search}
                    onChange={(event) => set("search", event.target.value)}
                    placeholder="Nama atau username"
                  />
                </span>
              </label>
              <label>
                <span>Divisi</span>
                <select value={filters.division} onChange={(event) => set("division", event.target.value)}>
                  <option value="">Semua divisi</option>
                  {resource.data.divisions.map((division) => <option key={division}>{division}</option>)}
                </select>
              </label>
              <label>
                <span>Jenis kegiatan</span>
                <select value={filters.type} onChange={(event) => set("type", event.target.value)}>
                  <option value="all">Semua jenis</option>
                  <option value="rapat">Rapat</option>
                  <option value="proker">Program kerja</option>
                </select>
              </label>
              <label>
                <span>Dari tanggal</span>
                <input type="date" value={filters.from} onChange={(event) => set("from", event.target.value)} />
              </label>
              <label>
                <span>Sampai tanggal</span>
                <input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => set("to", event.target.value)} />
              </label>
              {hasActiveFilters && (
                <div className="attendance-filter-actions">
                  <Button type="button" variant="secondary" onClick={reset}>Reset</Button>
                </div>
              )}
            </div>

            <div className="attendance-report-note">
              <CalendarDays size={17} aria-hidden="true" />
              <span>
                {resource.data.scope.restricted && (
                  <>
                    Cakupan anggota: <strong>{resource.data.scope.programs.map((program) => program.name).join(", ")}</strong>.{" "}
                  </>
                )}
                {resource.data.activityCount} kegiatan selesai masuk cakupan. Persentase hanya memakai status final; menunggu review dan deadline terbuka tidak menurunkan nilai.
              </span>
            </div>

            {resource.data.members.length ? (
              <div className="attendance-member-list">
                {resource.data.members.map((member) => {
                  const tone = rateTone(member.attendanceRate);
                  return (
                    <details className={`attendance-member ${tone}`} key={member.id}>
                      <summary>
                        <div className="attendance-member-main">
                          <span className="attendance-member-index">{String(resource.data.members.indexOf(member) + 1).padStart(2, "0")}</span>
                          <div>
                            <strong>{member.name}</strong>
                            <small>{member.role}{member.division ? ` · ${member.division}` : ""}</small>
                          </div>
                        </div>
                        <div className="attendance-rate-block">
                          <strong>{member.attendanceRate === null ? "—" : `${member.attendanceRate}%`}</strong>
                          <small>{member.counts.hadir}/{member.assessedCount} hadir dinilai</small>
                        </div>
                        <div className="attendance-progress" role="progressbar" aria-label={`Kehadiran ${member.name}`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={member.attendanceRate ?? 0}>
                          <span style={{ width: `${member.attendanceRate ?? 0}%` }} />
                        </div>
                        <div className="attendance-counts">
                          {countItems.map(([key, label]) => (
                            <span className={key} key={key} data-zero={member.counts[key] === 0 ? "" : undefined}><b>{member.counts[key]}</b> {label}</span>
                          ))}
                        </div>
                      </summary>
                      <div className="attendance-history">
                        <div className="attendance-history-head">
                          <strong>Riwayat kegiatan</strong>
                          <span>{member.eligibleCount} kegiatan wajib · {member.assessedCount} sudah dinilai</span>
                        </div>
                        {member.history.length ? member.history.map((item) => (
                          <Link className="attendance-history-row" to={`/app/kegiatan/${item.activityId}`} key={item.activityId}>
                            <span>
                              <strong>{item.title}</strong>
                              <small>{item.type === "rapat" ? "Rapat" : "Program kerja"} · {dateTime(item.startsAt)}</small>
                            </span>
                            <span className={`attendance-status ${item.status}`}>{statusNames[item.status]}</span>
                          </Link>
                        )) : (
                          <p className="attendance-history-empty">Belum ada kegiatan wajib dalam filter ini.</p>
                        )}
                      </div>
                    </details>
                  );
                })}
              </div>
            ) : (
              <Empty title="Tidak ada anggota yang cocok." text="Ubah kata pencarian atau filter untuk melihat data lainnya." />
            )}
          </>
        )}
      </Resource>
    </>
  );
}
