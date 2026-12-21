import React, { useState, useEffect } from "react";
import {
  Droplets,
  Plus,
  Pencil,
  Trash2,
  KeyRound,
  Power,
  Timer,
  CalendarClock,
  Wifi,
  WifiOff,
  Copy,
  X,
  History,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  api,
  useResource,
  Resource,
  PageHead,
  Button,
  Field,
  ErrorNotice,
  Success,
  Submit,
  useSubmit,
  Empty,
} from "./lib";

const MODE_LABEL = {
  off: "Mati terus",
  on: "Nyala terus",
  cycle: "Siklus berulang",
  schedule: "Jadwal jam",
};

function dateTime(value) {
  if (!value) return "Belum pernah";
  return new Date(value).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

// Token perangkat bisa dilihat kapan saja lewat tombol "Lihat token" --
// server menyimpan nilainya (bukan cuma hash) supaya tidak perlu diregenerasi
// setiap kali pengurus lupa mencatatnya.
function TokenReveal({ token, onClose, onRegenerate, busy }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  if (!token) {
    return (
      <div className="notice info token-reveal">
        <KeyRound size={19} aria-hidden="true" />
        <div className="token-reveal-text">
          <strong>Token belum tersimpan.</strong>
          <p>
            Perangkat ini dibuat sebelum fitur "Lihat token" tersedia, jadi tokennya
            belum disimpan. Buat token baru sekali ini — token lama (yang mungkin
            sudah ditempel di ESP32) akan langsung berhenti berfungsi.
          </p>
        </div>
        <div className="token-reveal-actions">
          <Button type="button" variant="secondary" onClick={onRegenerate} disabled={busy}>
            <KeyRound size={16} /> Buat token baru
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            <X size={16} /> Tutup
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="notice info token-reveal">
      <KeyRound size={19} aria-hidden="true" />
      <div className="token-reveal-text">
        <strong>Token perangkat:</strong>
        <code className="token-value">{token}</code>
        <p>
          Tempelkan token ini ke firmware ESP32 (header <code>X-Device-Token</code>).
        </p>
      </div>
      <div className="token-reveal-actions">
        <Button type="button" variant="secondary" onClick={copy}>
          <Copy size={16} /> {copied ? "Tersalin" : "Salin"}
        </Button>
        <Button type="button" variant="secondary" onClick={onClose}>
          <X size={16} /> Tutup
        </Button>
      </div>
    </div>
  );
}

function ScheduleEditor({ entries, onChange }) {
  function update(i, field, value) {
    onChange(entries.map((e, idx) => (idx === i ? { ...e, [field]: value } : e)));
  }
  function remove(i) {
    onChange(entries.filter((_, idx) => idx !== i));
  }
  function add() {
    onChange([...entries, { start: "06:00", end: "06:10" }]);
  }
  return (
    <div className="iot-schedule-editor">
      {entries.length === 0 && (
        <p className="muted">Belum ada jadwal. Tambahkan rentang jam nyala.</p>
      )}
      {entries.map((entry, i) => (
        <div className="iot-schedule-row" key={i}>
          <input
            type="time"
            value={entry.start}
            onChange={(e) => update(i, "start", e.target.value)}
            required
          />
          <span>sampai</span>
          <input
            type="time"
            value={entry.end}
            onChange={(e) => update(i, "end", e.target.value)}
            required
          />
          <button
            type="button"
            className="icon-button"
            onClick={() => remove(i)}
            aria-label="Hapus jadwal ini"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      <Button type="button" variant="secondary" onClick={add}>
        <Plus size={16} /> Tambah rentang jam
      </Button>
    </div>
  );
}

function DeviceForm({ device, onClose, onSaved }) {
  const s = useSubmit();
  const [name, setName] = useState(device?.name || "");
  const [location, setLocation] = useState(device?.location || "");
  const [mode, setMode] = useState(device?.mode || "off");
  const [onSeconds, setOnSeconds] = useState(device?.cycle?.onSeconds ?? 10);
  const [offSeconds, setOffSeconds] = useState(device?.cycle?.offSeconds ?? 50);
  const [entries, setEntries] = useState(device?.schedule?.entries || []);

  async function submit(e) {
    e.preventDefault();
    const body = { name, location, mode };
    if (mode === "cycle") body.cycle = { onSeconds: Number(onSeconds), offSeconds: Number(offSeconds) };
    if (mode === "schedule") body.schedule = { entries };
    const ok = await s.run(async () => {
      const saved = device
        ? await api(`/iot/devices/${device.id}`, { method: "PUT", body })
        : await api("/iot/devices", { method: "POST", body });
      onSaved(saved);
    });
    if (ok && !device) onClose();
  }

  // Popup modal (bukan form inline di atas halaman) supaya tambah/atur
  // perangkat tidak mendorong daftar kartu ke bawah -- sama pola
  // .modal-overlay/.modal yang sudah dipakai konfirmasi hapus di modul lain.
  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={device ? "Atur perangkat IoT" : "Tambah perangkat IoT"}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <form className="modal modal-wide form-stack" onSubmit={submit}>
        <h2>{device ? "Atur perangkat." : "Tambah perangkat."}</h2>
        <ErrorNotice message={s.error} />
        <Field
          label="Nama perangkat"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          placeholder="Pompa Vertical Garden"
        />
        <Field
          label="Lokasi"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Rooftop / Kebun belakang"
        />
        <Field label="Mode kontrol">
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="off">Mati terus</option>
            <option value="on">Nyala terus</option>
            <option value="cycle">Siklus berulang (nyala X detik, mati Y detik)</option>
            <option value="schedule">Jadwal jam tertentu</option>
          </select>
        </Field>
        {mode === "cycle" && (
          <div className="form-grid">
            <Field
              label="Durasi nyala (detik)"
              type="number"
              min={1}
              max={86400}
              value={onSeconds}
              onChange={(e) => setOnSeconds(e.target.value)}
              required
            />
            <Field
              label="Durasi mati (detik)"
              type="number"
              min={1}
              max={86400}
              value={offSeconds}
              onChange={(e) => setOffSeconds(e.target.value)}
              required
            />
          </div>
        )}
        {mode === "schedule" && (
          <Field label="Rentang jam nyala (WIB)">
            <ScheduleEditor entries={entries} onChange={setEntries} />
          </Field>
        )}
        <Success message={s.success} />
        <div className="modal-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Submit busy={s.busy}>{device ? "Simpan perubahan" : "Tambah perangkat"}</Submit>
        </div>
      </form>
    </div>
  );
}

// Timeline visual nyala/mati: dihitung dari rentang antar-event (bukan cuma
// titik waktu individual) -- tiap segmen warna lebar-nya proporsional dengan
// durasi state itu berlangsung, jadi kelihatan pola on/off-nya sekilas tanpa
// harus baca daftar teks satu-satu.
function HistoryChart({ events }) {
  if (!events || events.length === 0) return null;
  // Event dari server terurut DESC (terbaru dulu) -- dibalik jadi ASC supaya
  // bisa dihitung durasi tiap segmen dari waktu mulai ke waktu berikutnya.
  const asc = [...events].reverse();
  const now = Date.now();
  const segments = asc
    .map((e, i) => {
      const start = Date.parse(e.createdAt);
      const end = i + 1 < asc.length ? Date.parse(asc[i + 1].createdAt) : now;
      return { state: e.actualState, start, end, duration: Math.max(end - start, 0) };
    })
    .filter((seg) => seg.duration > 0);
  const total = segments.reduce((sum, seg) => sum + seg.duration, 0);
  if (total <= 0) return null;
  const onDuration = segments.filter((s) => s.state === "on").reduce((sum, s) => sum + s.duration, 0);
  const onPercent = Math.round((onDuration / total) * 100);

  return (
    <div className="iot-chart">
      <div className="iot-chart-bar" role="img" aria-label={`Riwayat nyala/mati: ${onPercent}% menyala pada rentang yang tercatat`}>
        {segments.map((seg, i) => (
          <span
            key={i}
            className={seg.state === "on" ? "iot-chart-seg-on" : "iot-chart-seg-off"}
            style={{ flex: `${seg.duration} 0 0` }}
            title={`${seg.state === "on" ? "Menyala" : "Mati"}: ${dateTime(new Date(seg.start).toISOString())} — ${dateTime(new Date(seg.end).toISOString())}`}
          />
        ))}
      </div>
      <div className="iot-chart-legend">
        <span>
          <span className="iot-chart-dot iot-chart-seg-on" /> Menyala ({onPercent}%)
        </span>
        <span>
          <span className="iot-chart-dot iot-chart-seg-off" /> Mati ({100 - onPercent}%)
        </span>
        <span className="muted">
          Sejak {dateTime(new Date(segments[0].start).toISOString())}
        </span>
      </div>
    </div>
  );
}

// Riwayat nyala/mati: 50 event terakhir dari /api/iot/devices/:id/events --
// timeline visual selalu tampil begitu dimuat, daftar teks detail bisa
// dibuka/tutup. Dipakai di dashboard utama DAN portal IoT standalone
// (vg.sulingkarya.site) lewat komponen yang sama.
function DeviceHistory({ deviceId }) {
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api(`/iot/devices/${deviceId}/events`)
      .then(setEvents)
      .catch((e) => setError(e.message));
  }, [deviceId]);

  return (
    <div className="iot-history">
      <ErrorNotice message={error} />
      {events === null && !error && <p className="muted">Memuat riwayat…</p>}
      {events && events.length === 0 && (
        <p className="muted">Belum ada riwayat nyala/mati.</p>
      )}
      {events && events.length > 0 && <HistoryChart events={events} />}
      {events && events.length > 0 && (
        <button
          type="button"
          className="iot-history-toggle"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          <History size={15} aria-hidden="true" /> Lihat log lengkap
          {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
      )}
      {open && events && (
        <div className="iot-history-list">
          <ul>
            {events.map((e) => (
              <li key={e.id} className="iot-history-item">
                <span
                  className={
                    e.actualState === "on" ? "iot-state-on" : "iot-state-off"
                  }
                >
                  {e.actualState === "on" ? "MENYALA" : "MATI"}
                </span>
                <span className="muted">{dateTime(e.createdAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function DeviceCard({ device, onEdit, onChanged }) {
  const s = useSubmit();
  const [tokenPanel, setTokenPanel] = useState(null); // null = tersembunyi, { token } = tampil (token bisa "" / null)
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function viewToken() {
    await s.run(async () => {
      const result = await api(`/iot/devices/${device.id}/token`);
      setTokenPanel({ token: result.token });
    }, ""); // bukan perubahan apa pun -- cuma melihat token yang sudah ada, tidak perlu notifikasi sukses.
  }
  async function regenerateToken() {
    await s.run(async () => {
      const result = await api(`/iot/devices/${device.id}/regenerate-token`, { method: "POST" });
      setTokenPanel({ token: result.token });
    }, "Token baru dibuat.");
  }
  async function remove() {
    await s.run(async () => {
      await api(`/iot/devices/${device.id}`, { method: "DELETE" });
      onChanged();
    }, "Perangkat dihapus.");
  }

  return (
    <div className="panel iot-device-card">
      <div className="iot-device-head">
        <div>
          <h3>
            <Droplets size={18} aria-hidden="true" /> {device.name}
          </h3>
          {device.location && <p className="muted">{device.location}</p>}
        </div>
        <span className={`badge ${device.online ? "approved" : "rejected"}`}>
          {device.online ? <Wifi size={14} /> : <WifiOff size={14} />}{" "}
          {device.online ? "Online" : "Offline"}
        </span>
      </div>
      <div className="iot-device-meta">
        <span>
          <Power size={15} aria-hidden="true" /> Mode: <strong>{MODE_LABEL[device.mode]}</strong>
        </span>
        {device.mode === "cycle" && (
          <span>
            <Timer size={15} aria-hidden="true" /> Nyala {device.cycle.onSeconds}d / mati{" "}
            {device.cycle.offSeconds}d
          </span>
        )}
        {device.mode === "schedule" && (
          <span>
            <CalendarClock size={15} aria-hidden="true" /> {device.schedule.entries.length} rentang
            jadwal
          </span>
        )}
        <span>
          Status saat ini:{" "}
          <strong className={device.state === "on" ? "iot-state-on" : "iot-state-off"}>
            {device.state === "on" ? "MENYALA" : "MATI"}
          </strong>
        </span>
        <span className="muted">Terakhir lapor: {dateTime(device.lastSeenAt)}</span>
      </div>
      <DeviceHistory deviceId={device.id} />
      {tokenPanel && (
        <TokenReveal
          token={tokenPanel.token}
          onClose={() => setTokenPanel(null)}
          onRegenerate={regenerateToken}
          busy={s.busy}
        />
      )}
      <ErrorNotice message={s.error} />
      <Success message={s.success} />
      <div className="iot-device-actions">
        <Button type="button" variant="secondary" onClick={() => onEdit(device)}>
          <Pencil size={16} /> Atur
        </Button>
        <Button type="button" variant="secondary" onClick={viewToken} disabled={s.busy}>
          <KeyRound size={16} /> Lihat token
        </Button>
        {confirmDelete ? (
          <>
            <Button type="button" variant="danger" onClick={remove} disabled={s.busy}>
              Konfirmasi hapus
            </Button>
            <Button type="button" variant="secondary" onClick={() => setConfirmDelete(false)}>
              Batal
            </Button>
          </>
        ) : (
          <Button type="button" variant="secondary" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={16} /> Hapus
          </Button>
        )}
      </div>
    </div>
  );
}

export function IotDevicesPanel({ heading = true }) {
  const r = useResource("/iot/devices");
  const [editing, setEditing] = useState(null); // null = tertutup, {} = form tambah baru, device = form edit
  const [newToken, setNewToken] = useState(null);

  function handleSaved(saved) {
    r.reload();
    if (saved.token) setNewToken(saved);
    setEditing(null);
  }

  return (
    <>
      {heading && (
        <PageHead
          eyebrow="MONITORING VERTICAL GARDEN"
          title="Perangkat IoT."
          description="Kelola pompa air otomatis berbasis ESP32 — nyalakan manual, atur siklus on/off, atau jadwal jam tertentu."
        >
          <Button type="button" onClick={() => setEditing({})}>
            <Plus size={18} /> Tambah perangkat
          </Button>
        </PageHead>
      )}
      {!heading && (
        <div className="heading-actions" style={{ marginBottom: 16 }}>
          <Button type="button" onClick={() => setEditing({})}>
            <Plus size={18} /> Tambah perangkat
          </Button>
        </div>
      )}
      {newToken && (
        <TokenReveal token={newToken.token} onClose={() => setNewToken(null)} />
      )}
      {editing && (
        <DeviceForm
          device={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}
      <Resource resource={r}>
        {r.data && r.data.length === 0 && !editing && (
          <Empty
            title="Belum ada perangkat IoT."
            text="Tambahkan perangkat pertama untuk mulai memonitor dan mengontrol pompa."
          />
        )}
        {r.data && r.data.length > 0 && (
          <div className="iot-device-grid">
            {r.data.map((device) => (
              <DeviceCard
                key={device.id}
                device={device}
                onEdit={(d) => setEditing(d)}
                onChanged={() => r.reload()}
              />
            ))}
          </div>
        )}
      </Resource>
    </>
  );
}

export function IotDevices() {
  return <IotDevicesPanel />;
}
