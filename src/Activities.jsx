import React, { useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  Clock3,
  MapPin,
  Plus,
  Pencil,
  Camera,
  ShieldCheck,
  Search,
  FileText,
  Trash2,
  LoaderCircle,
  ImagePlus,
  X,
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
  FileDropzone,
  ErrorNotice,
  Success,
  Submit,
  useSubmit,
  ProgramSelect,
  Checks,
  Empty,
  Status,
  ExportLinks,
  dateTime,
  canCreate,
  localWIB,
  fromWIB,
  PhotoViewer,
} from "./lib";
import { ActivityCards } from "./Public";

export function Activities() {
  const { user } = useAuth(),
    r = useResource("/activities"),
    programs = useResource("/programs");
  const [search, setSearch] = useState(""),
    [type, setType] = useState(""),
    [programId, setProgramId] = useState("");
  const programsById = Object.fromEntries(
    (programs.data || []).map((p) => [p.id, p]),
  );
  const list = (r.data || []).filter(
    (a) =>
      (!type || a.type === type) &&
      (!programId || String(a.programId) === programId) &&
      `${a.title} ${a.location}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <PageHead
        eyebrow="AGENDA & CATATAN"
        title="Ruang kegiatan."
        description="Temukan jadwal rapat, pelaksanaan program, dan catatan perjalanan tim."
      >
        {canCreate(user) && (
          <ActionLink to="/app/kegiatan/baru">
            <Plus size={18} /> Buat kegiatan
          </ActionLink>
        )}
      </PageHead>
      <div className="filter-row">
        <label className="search-field">
          <Search size={18} />
          <span className="sr-only">Cari kegiatan</span>
          <input
            placeholder="Cari kegiatan atau lokasi…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="filter-select">
          <span className="sr-only">Jenis kegiatan</span>
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Semua kegiatan</option>
            <option value="rapat">Rapat</option>
            <option value="proker">Program kerja</option>
          </select>
        </label>
        <label className="filter-select">
          <span className="sr-only">Program kerja</span>
          <select
            value={programId}
            onChange={(e) => setProgramId(e.target.value)}
          >
            <option value="">Semua program kerja</option>
            {(programs.data || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Resource resource={r}>
        {list.length ? (
          <ActivityCards activities={list} programsById={programsById} />
        ) : (
          <Empty
            icon={CalendarDays}
            title={
              search || type || programId
                ? "Kegiatan belum ditemukan."
                : "Ruang ini menunggu langkah pertama."
            }
            text={
              search || type || programId
                ? "Coba kata kunci, jenis, atau program kerja yang berbeda."
                : "Belum ada kegiatan yang dipublikasikan. Agenda yang dibuat pengurus akan tampil di sini."
            }
          />
        )}
      </Resource>
    </>
  );
}
const blankActivity = {
  title: "",
  type: "rapat",
  programId: "",
  location: "",
  startsAt: "",
  endsAt: "",
  notes: "",
  targetType: "all",
  targetIds: [],
};
export function ActivityEditor() {
  const { id } = useParams(),
    { user } = useAuth(),
    r = useResource(id ? `/activities/${id}` : null),
    programs = useResource("/programs"),
    people = useResource("/participants"),
    overview = useResource("/public/overview");
  return (
    <div className="narrow">
      <Link className="back-link" to={id ? `/app/kegiatan/${id}` : "/app/kegiatan"}>
        <ArrowLeft size={17} /> Kembali ke kegiatan
      </Link>
      <PageHead
        eyebrow="RUANG PENGELOLA"
        title={id ? "Sunting kegiatan." : "Rencanakan langkah."}
        description="Atur agenda, peserta, dan catatan kegiatan. Seluruh waktu menggunakan WIB."
      />
      {!canCreate(user) || (id && r.data && !r.data.canManage) ? (
        <Empty
          title="Akses terbatas."
          text="Pengelolaan kegiatan tersedia untuk pengurus dan koordinator program."
        />
      ) : (
        <Resource resource={r}>
          {(!id || r.data) && (
            <ActivityForm
              key={id || "new"}
              activity={r.data}
              programs={programs.data || []}
              people={people.data || []}
              divisions={overview.data?.divisions || []}
              peopleError={people.error}
            />
          )}
        </Resource>
      )}
    </div>
  );
}
function ActivityForm({ activity, programs, people, divisions, peopleError }) {
  const { user } = useAuth(),
    nav = useNavigate(),
    s = useSubmit();
  const [form, setForm] = useState(
    activity
      ? {
          ...activity,
          programId: activity.programId ?? "",
          startsAt: localWIB(activity.startsAt),
          endsAt: localWIB(activity.endsAt),
        }
      : blankActivity,
  );
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const allowedPrograms = ["bph", "superadmin"].includes(user.role)
    ? programs
    : programs.filter((p) => user.coordinatorProgramIds?.includes(p.id));
  async function submit(e) {
    e.preventDefault();
    await s.run(async () => {
      if (new Date(fromWIB(form.endsAt)) < new Date(fromWIB(form.startsAt)))
        throw Error("Waktu selesai harus setelah waktu mulai.");
      if (form.targetType !== "all" && !form.targetIds.length)
        throw Error("Pilih sedikitnya satu sasaran peserta.");
      const saved = await api(
        activity ? `/activities/${activity.id}` : "/activities",
        {
          method: activity ? "PATCH" : "POST",
          body: {
            ...form,
            programId: form.programId ? Number(form.programId) : null,
            startsAt: fromWIB(form.startsAt),
            endsAt: fromWIB(form.endsAt),
          },
        },
      );
      nav(`/app/kegiatan/${saved.id}`);
    });
  }
  return (
    <form className="panel form-stack" onSubmit={submit}>
      <ErrorNotice message={s.error} />
      <Field
        label="Nama kegiatan"
        required
        maxLength={200}
        value={form.title}
        onChange={(e) => set("title", e.target.value)}
      />
      <div className="form-grid">
        <Field label="Jenis kegiatan">
          <select
            value={form.type}
            onChange={(e) => {
              const nextType = e.target.value;
              setForm((f) => ({
                ...f,
                type: nextType,
                // Koordinator (role "member") selalu wajib pilih program, apa pun jenis
                // kegiatannya — itu yang menentukan hak kelola di backend. Untuk BPH/superadmin,
                // program cuma relevan saat jenisnya Program kerja, jadi field disembunyikan &
                // dikosongkan lagi saat mereka balik ke Rapat.
                programId:
                  nextType === "proker" || user.role === "member"
                    ? f.programId
                    : "",
              }));
            }}
          >
            <option value="rapat">Rapat</option>
            <option value="proker">Program kerja</option>
          </select>
        </Field>
        {(form.type === "proker" || user.role === "member") && (
          <ProgramSelect
            programs={allowedPrograms}
            value={form.programId}
            required
            onChange={(e) => set("programId", e.target.value)}
          />
        )}
      </div>
      <Field
        label="Lokasi"
        required
        value={form.location}
        onChange={(e) => set("location", e.target.value)}
      />
      <div className="form-grid">
        <Field
          label="Mulai (WIB)"
          type="datetime-local"
          required
          value={form.startsAt}
          onChange={(e) => set("startsAt", e.target.value)}
        />
        <Field
          label="Selesai (WIB)"
          type="datetime-local"
          required
          value={form.endsAt}
          min={form.startsAt}
          onChange={(e) => set("endsAt", e.target.value)}
        />
      </div>
      <div className="form-divider" />
      <h3>Siapa yang terlibat?</h3>
      <Field
        label="Sasaran peserta"
        hint="Hanya peserta yang memenuhi sasaran dapat mengirim kehadiran."
      >
        <select
          value={form.targetType}
          onChange={(e) =>
            setForm((f) => ({
              ...f,
              targetType: e.target.value,
              targetIds: [],
            }))
          }
        >
          <option value="all">Seluruh anggota</option>
          <option value="division">Divisi tertentu</option>
          <option value="program">Anggota program tertentu</option>
          <option value="members">Pilih anggota</option>
        </select>
      </Field>
      {form.targetType === "division" && (
        <Checks
          label="Pilih divisi"
          options={[
            ...divisions.map((v) => ({ value: v, label: v })),
            { value: "__bph__", label: "BPH" },
            ...programs.map((program) => ({
              value: `__coordinator_program__:${program.id}`,
              label: `Koordinator · ${program.name}`,
            })),
          ]}
          value={form.targetIds}
          onChange={(v) => set("targetIds", v)}
        />
      )}
      {form.targetType === "program" && (
        <Checks
          label="Pilih program"
          options={programs.map((v) => ({ value: v.id, label: v.name }))}
          value={form.targetIds}
          onChange={(v) => set("targetIds", v)}
        />
      )}
      {form.targetType === "members" && (
        <>
          <ErrorNotice message={peopleError} />
          <Checks
            label="Pilih peserta"
            options={people.map((v) => ({ value: v.id, label: v.name }))}
            value={form.targetIds}
            onChange={(v) => set("targetIds", v)}
          />
        </>
      )}
      <Field
        label="Catatan / notulensi"
        hint="Boleh dilengkapi setelah kegiatan. Catatan ini dapat dibaca publik."
      >
        <textarea
          rows={5}
          value={form.notes}
          onChange={(e) => set("notes", e.target.value)}
        />
      </Field>
      <div className="form-actions">
        <Link
          className="button secondary"
          to={activity ? `/app/kegiatan/${activity.id}` : "/app/kegiatan"}
        >
          Batal
        </Link>
        <Submit busy={s.busy}>
          {activity ? "Simpan perubahan" : "Terbitkan kegiatan"}
        </Submit>
      </div>
    </form>
  );
}
export function ActivityDetail() {
  const { id } = useParams(),
    { user } = useAuth(),
    r = useResource(`/activities/${id}`);
  return (
    <>
      <Link className="back-link" to="/app/kegiatan">
        <ArrowLeft size={17} /> Semua kegiatan
      </Link>
      <Resource resource={r}>
        {r.data && (
          <ActivityContent activity={r.data} reload={r.reload} user={user} />
        )}
      </Resource>
    </>
  );
}
function DeleteActivity({ activity: a, user }) {
  const navigate = useNavigate();
  const s = useSubmit();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        <Trash2 size={17} /> Hapus
      </Button>
      {open && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi hapus kegiatan"
          onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <div className="modal">
            <h2>Hapus kegiatan ini?</h2>
            <p className="prose">
              Kegiatan <strong>{a.title}</strong> akan dihapus permanen beserta
              seluruh data absensi dan bukti kehadirannya. Tindakan ini tidak
              dapat dibatalkan.
            </p>
            <ErrorNotice message={s.error} />
            <div className="modal-actions">
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Batal
              </Button>
              <Button
                variant="danger"
                disabled={s.busy}
                onClick={() =>
                  s.run(async () => {
                    await api(`/activities/${a.id}`, { method: "DELETE" });
                    navigate("/app/kegiatan");
                  }, "Kegiatan dihapus.")
                }
              >
                {s.busy ? (
                  <>
                    <LoaderCircle size={18} className="spin" /> Menghapus…
                  </>
                ) : (
                  "Ya, hapus"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
function DocumentationSection({ activity: a, reload }) {
  const s = useSubmit();
  const docs = a.documentation || [];
  const inputRef = React.useRef(null);
  const [pendingFiles, setPendingFiles] = useState([]); // [{file, previewUrl, isVideo}]
  function syncInputFiles(files) {
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(f);
    if (inputRef.current) inputRef.current.files = dt.files;
  }
  function removePending(index) {
    setPendingFiles((prev) => {
      const removed = prev[index];
      if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
      const next = prev.filter((_, i) => i !== index);
      syncInputFiles(next.map((p) => p.file));
      return next;
    });
  }
  async function submit(e) {
    e.preventDefault();
    const el = e.currentTarget;
    const files = inputRef.current?.files;
    if (!files || !files.length) {
      s.setError("Pilih setidaknya satu foto dokumentasi.");
      return;
    }
    const ok = await s.run(async () => {
      const data = new FormData(el);
      await api(`/activities/${a.id}/documentation`, {
        method: "POST",
        body: data,
      });
      el.reset();
      for (const p of pendingFiles) if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      setPendingFiles([]);
      reload();
    }, "Dokumentasi ditambahkan.");
    if (!ok) return;
  }
  async function remove(id) {
    await s.run(async () => {
      await api(`/documentation/${id}`, { method: "DELETE" });
      reload();
    }, "Dokumentasi dihapus.");
  }
  return (
    <section className="panel">
      <div className="panel-heading">
        <ImagePlus size={20} />
        <h2>Dokumentasi kegiatan</h2>
      </div>
      {docs.length ? (
        <div className="doc-grid">
          {docs.map((d) => (
            <figure className="doc-item" key={d.id}>
              <PhotoViewer
                className="doc-thumb"
                src={`/api/documentation/${d.id}/file`}
                isVideo={d.mime?.startsWith("video/")}
                alt={d.caption || `Dokumentasi oleh ${d.uploaderName}`}
                title={d.caption || "Dokumentasi kegiatan"}
                eyebrow="DOKUMENTASI"
                buttonLabel="Lihat Foto"
                thumbnail
              />
              <figcaption>
                {d.caption && <span className="doc-caption">{d.caption}</span>}
                <small className="muted">
                  {d.uploaderName} · {dateTime(d.createdAt)}
                </small>
                {d.canRemove && (
                  <button
                    type="button"
                    className="doc-remove"
                    onClick={() => remove(d.id)}
                    disabled={s.busy}
                    aria-label={`Hapus dokumentasi oleh ${d.uploaderName}`}
                  >
                    <Trash2 size={15} /> Hapus
                  </button>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <p className="prose muted">
          Belum ada dokumentasi. Divisi PDD, anggota program terkait,
          koordinator, BPH, dan superadmin dapat mengunggah foto kegiatan di sini.
        </p>
      )}
      {a.canDocument && (
        <form className="doc-form" onSubmit={submit}>
          <ErrorNotice message={s.error} />
          <Success message={s.success} />
          <FileDropzone
            label="Tambah foto/video dokumentasi"
            hint="Format JPG, PNG, MP4, atau WebM, maksimal 200 MB per berkas. Bisa pilih beberapa sekaligus, atau tambah lagi belakangan."
            buttonLabel={pendingFiles.length ? "Tambah file lagi" : "Pilih file"}
            inputRef={inputRef}
            name="photos"
            accept="image/jpeg,image/png,video/mp4,video/webm"
            multiple
            onChange={(e) => {
              const newFiles = Array.from(e.target.files);
              if (!newFiles.length) return;
              const tooBig = newFiles.find((f) => f.size > 200 * 1024 * 1024);
              e.target.setCustomValidity(
                tooBig ? "Setiap berkas maksimal 200 MB." : "",
              );
              setPendingFiles((prev) => {
                // Gabung dengan pilihan sebelumnya (bukan menggantinya) supaya
                // "tambah file lagi" terasa alami, tidak menghapus pilihan lama.
                const existingNames = new Set(prev.map((p) => p.file.name + p.file.size));
                const additions = newFiles
                  .filter((f) => !existingNames.has(f.name + f.size))
                  .map((f) => ({
                    file: f,
                    previewUrl: URL.createObjectURL(f),
                    isVideo: f.type.startsWith("video/"),
                  }));
                const next = [...prev, ...additions];
                syncInputFiles(next.map((p) => p.file));
                return next;
              });
            }}
          />
          {pendingFiles.length > 0 && (
            <div className="doc-pending-grid">
              {pendingFiles.map((p, i) => (
                <div className="doc-pending-item" key={p.file.name + p.file.size + i}>
                  {p.isVideo ? (
                    <video src={p.previewUrl} muted preload="metadata" />
                  ) : (
                    <img src={p.previewUrl} alt={p.file.name} />
                  )}
                  <button
                    type="button"
                    className="doc-pending-remove"
                    onClick={() => removePending(i)}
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
          <Field label="Keterangan (opsional)">
            <input
              name="caption"
              maxLength={500}
              placeholder="Misal: Dokumentasi rapat koordinasi"
            />
          </Field>
          <Submit busy={s.busy}>Unggah dokumentasi</Submit>
        </form>
      )}
    </section>
  );
}
function ActivityContent({ activity: a, reload, user }) {
  const attendance = useResource(
    user ? `/activities/${a.id}/attendance` : null,
  );
  const inspect =
    user && (user.role === "superadmin" || user.role === "bph" || a.canApprove);
  return (
    <>
      <PageHead
        eyebrow={a.type === "rapat" ? "RAPAT TIM" : "PROGRAM KERJA"}
        title={a.title}
        description={a.description}
      >
        {a.canManage && (
          <>
            <ActionLink to={`/app/kegiatan/${a.id}/edit`} variant="secondary">
              <Pencil size={17} /> Sunting
            </ActionLink>
            <DeleteActivity activity={a} user={user} />
          </>
        )}
      </PageHead>
      <div className="detail-grid">
        <div>
          <section className="panel activity-info">
            <h2>Detail kegiatan</h2>
            <dl>
              <div>
                <CalendarDays size={20} />
                <dt>Mulai</dt>
                <dd>{dateTime(a.startsAt)}</dd>
              </div>
              <div>
                <Clock3 size={20} />
                <dt>Selesai</dt>
                <dd>{dateTime(a.endsAt)}</dd>
              </div>
              <div>
                <MapPin size={20} />
                <dt>Lokasi</dt>
                <dd>{a.location || "Belum ditentukan"}</dd>
              </div>
              <div>
                <ShieldCheck size={20} />
                <dt>Dikelola oleh</dt>
                <dd>{a.creatorName}</dd>
              </div>
            </dl>
            <p className="helper">
              Sasaran:{" "}
              {
                {
                  all: "Seluruh anggota",
                  division: "Divisi terpilih",
                  program: "Anggota program terpilih",
                  members: "Anggota terpilih",
                }[a.targetType]
              }
            </p>
          </section>
          <section className="panel">
            <div className="panel-heading">
              <FileText size={20} />
              <h2>Catatan & notulensi</h2>
            </div>
            <p className={`prose ${!a.notes ? "muted" : ""}`}>
              {a.notes ||
                "Belum ada catatan. Pengelola dapat melengkapinya setelah kegiatan berlangsung."}
            </p>
          </section>
        </div>
        <div>
          {!user ? (
            <section className="panel attendance-callout">
              <Camera size={30} strokeWidth={1.4} />
              <h2>Bagian dari kegiatan ini?</h2>
              <p>
                Masuk untuk mengirim kehadiran atau alasan ketidakhadiran. Bukti
                hanya terlihat oleh pihak yang berwenang.
              </p>
              <ActionLink
                to={`/login?next=${encodeURIComponent(`/app/kegiatan/${a.id}`)}`}
              >
                Masuk untuk absensi
              </ActionLink>
            </section>
          ) : (
            <AttendanceForm
              activity={a}
              reload={() => {
                reload();
                attendance.reload();
              }}
            />
          )}
        </div>
      </div>
      {user && (
        <div className="full-width-section">
          <DocumentationSection activity={a} reload={reload} />
        </div>
      )}
      {user && inspect && a.notSubmitted && (
        <section className="section compact-section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">PENGELOLAAN KEHADIRAN</span>
              <h2>Belum mengisi kehadiran.</h2>
            </div>
          </div>
          {a.notSubmitted.length ? (
            <ul className="not-submitted-list">
              {a.notSubmitted.map((person) => (
                <li key={person.id} className="not-submitted-item">
                  <span>{person.name}</span>
                  {person.division && (
                    <small className="muted">{person.division}</small>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title="Semua peserta sudah mengisi."
              text="Tidak ada peserta sasaran yang belum mengirim kehadiran untuk kegiatan ini."
            />
          )}
        </section>
      )}
      {user && (
        <section className="section compact-section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">
                {inspect ? "PENGELOLAAN KEHADIRAN" : "CATATAN PRIBADI"}
              </span>
              <h2>{inspect ? "Kehadiran peserta." : "Kehadiran saya."}</h2>
            </div>
            <ExportLinks kind="attendance" query={`&activityId=${a.id}`} />
          </div>
          <Resource resource={attendance}>
            {attendance.data?.length ? (
              <div className="review-grid">
                {attendance.data.map((row) => (
                  <ReviewCard
                    key={row.id}
                    row={row}
                    canApprove={a.canApprove}
                    user={user}
                    reload={() => {
                      attendance.reload();
                      reload();
                    }}
                  />
                ))}
              </div>
            ) : (
              <Empty
                title="Belum ada kiriman kehadiran."
                text="Kiriman kehadiran yang dapat Anda akses akan muncul di sini. Status menunggu tidak dihitung sebagai kehadiran disetujui."
              />
            )}
          </Resource>
        </section>
      )}
    </>
  );
}
function AttendanceForm({ activity: a, reload }) {
  const { user } = useAuth(),
    s = useSubmit(),
    [kind, setKind] = useState("hadir"),
    [override, setOverride] = useState(false),
    [photoPreview, setPhotoPreview] = useState(null); // {name, previewUrl}
  const photoInputRef = React.useRef(null);
  const people = useResource(
    user.role === "superadmin" ? "/participants" : null,
  );
  const eligiblePeople = (people.data || []).filter(
    (p) =>
      a.targetType === "all" ||
      (a.targetType === "division" && a.targetIds.includes(p.division)) ||
      (a.targetType === "program" &&
        p.programIds?.some((id) => a.targetIds.includes(id))) ||
      (a.targetType === "members" && a.targetIds.includes(p.id)),
  );
  const own = a.myAttendance;
  const closed = Date.now() > new Date(a.endsAt).getTime() + 48 * 3600000;
  const future = Date.now() < new Date(a.startsAt).getTime();
  const duplicate = own && ["pending", "approved"].includes(own.status);
  async function submit(e) {
    e.preventDefault();
    const el = e.currentTarget;
    await s.run(async () => {
      const data = new FormData(el);
      data.set("kind", kind);
      await api(`/activities/${a.id}/attendance`, {
        method: "POST",
        body: data,
      });
      el.reset();
      if (photoPreview?.previewUrl) URL.revokeObjectURL(photoPreview.previewUrl);
      setPhotoPreview(null);
      reload();
    }, "Kehadiran terkirim. Tunggu review pengelola kegiatan.");
  }
  function removePhoto() {
    if (photoPreview?.previewUrl) URL.revokeObjectURL(photoPreview.previewUrl);
    setPhotoPreview(null);
    if (photoInputRef.current) photoInputRef.current.value = "";
  }
  return (
    <section className="panel">
      <div className="panel-heading">
        <Camera size={22} />
        <h2>Catat kehadiran</h2>
      </div>
      <p className="helper">
        Dibuka saat kegiatan dimulai, hingga 48 jam setelah selesai. Foto
        JPG/PNG, maksimal 5 MB.
      </p>
      {user.role === "superadmin" && (
        <label className="check-item override-toggle">
          <input
            type="checkbox"
            checked={override}
            onChange={(e) => setOverride(e.target.checked)}
          />
          Override untuk peserta (superadmin)
        </label>
      )}
      <Success message={s.success} />
      {!override && (duplicate || !a.eligible || closed || future) ? (
        <div className="attendance-state">
          {own && <Status value={own.status} />}
          <p>
            {duplicate
              ? "Kehadiran Anda sudah tercatat. Anda dapat melihat hasil review di bawah."
              : !a.eligible
                ? "Anda tidak termasuk sasaran peserta kegiatan ini."
                : future
                  ? "Absensi belum dibuka. Silakan kembali saat kegiatan dimulai."
                  : "Batas waktu pengiriman telah berakhir. Hubungi superadmin jika membutuhkan koreksi."}
          </p>
        </div>
      ) : (
        <form className="form-stack" onSubmit={submit}>
          <ErrorNotice message={s.error} />
          {own?.status === "rejected" && !override && (
            <div className="notice error">
              Kiriman sebelumnya ditolak: {own.rejectionReason}. Silakan
              perbaiki dan kirim ulang.
            </div>
          )}
          {override && (
            <>
              <Field label="Peserta yang diwakili">
                <select name="overrideUserId" required>
                  <option value="">Pilih peserta yang memenuhi sasaran</option>
                  {eligiblePeople.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Alasan override"
                hint="Wajib diisi dan dicatat pada audit."
              >
                <textarea name="overrideReason" required rows={3} />
              </Field>
              <ErrorNotice message={people.error} />
            </>
          )}
          <Field label="Keterangan kehadiran">
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="hadir">Hadir</option>
              <option value="izin">Izin</option>
              <option value="sakit">Sakit</option>
            </select>
          </Field>
          <Field
            label={
              kind === "hadir" ? "Catatan (opsional)" : "Alasan ketidakhadiran"
            }
          >
            <textarea
              name="reason"
              rows={3}
              required={kind !== "hadir"}
              placeholder={
                kind === "hadir"
                  ? "Tambahkan keterangan jika diperlukan"
                  : "Jelaskan alasan Anda…"
              }
            />
          </Field>
          <FileDropzone
            inputRef={photoInputRef}
            name="photo"
            accept="image/jpeg,image/png"
            required={kind === "hadir"}
            label={`Foto bukti ${kind === "hadir" ? "(wajib)" : "(opsional)"}`}
            hint="Bukti bersifat privat. Jangan unggah informasi sensitif yang tidak diperlukan."
            buttonLabel={photoPreview ? "Ganti foto" : "Pilih foto"}
            onChange={(e) => {
              const f = e.target.files[0];
              e.target.setCustomValidity(
                f && f.size > 5 * 1024 * 1024
                  ? "Ukuran foto maksimal 5 MB."
                  : "",
              );
              if (!f) {
                setPhotoPreview(null);
                return;
              }
              if (photoPreview?.previewUrl) URL.revokeObjectURL(photoPreview.previewUrl);
              setPhotoPreview({ name: f.name, previewUrl: URL.createObjectURL(f) });
            }}
          />
          {photoPreview && (
            <div className="doc-pending-grid attendance-photo-preview">
              <div className="doc-pending-item">
                <img src={photoPreview.previewUrl} alt={photoPreview.name} />
                <button
                  type="button"
                  className="doc-pending-remove"
                  onClick={removePhoto}
                  aria-label={`Batalkan ${photoPreview.name}`}
                  title={`Batalkan ${photoPreview.name}`}
                >
                  <X size={14} aria-hidden="true" />
                </button>
                <span className="doc-pending-name">{photoPreview.name}</span>
              </div>
            </div>
          )}
          <Submit busy={s.busy}>Kirim kehadiran</Submit>
        </form>
      )}
    </section>
  );
}
function ReviewCard({ row, canApprove, user, reload }) {
  const s = useSubmit(),
    [reason, setReason] = useState(""),
    [status, setStatus] = useState("approved");
  const self = row.userId === user.id,
    mayReview =
      canApprove &&
      row.status === "pending" &&
      (!self || user.role === "superadmin");
  return (
    <article className="panel review-card">
      <div className="panel-heading">
        <div>
          <h3>{row.userName}</h3>
          <small className="muted">{dateTime(row.submittedAt)}</small>
        </div>
        <Status value={row.kind} />
      </div>
      <Status value={row.status} />
      {row.reason && <p className="prose">{row.reason}</p>}
      {row.photoId && (
        <PhotoViewer
          src={`/api/files/${row.photoId}`}
          title={row.userName}
          eyebrow="BUKTI KEHADIRAN"
          alt={`Bukti kehadiran ${row.userName}`}
          className="evidence-thumb"
          thumbnail
        />
      )}
      {row.rejectionReason && (
        <p className="notice error">Alasan ditolak: {row.rejectionReason}</p>
      )}
      {row.reviewerName && (
        <p className="helper">Direview oleh {row.reviewerName}</p>
      )}
      {mayReview && (
        <form
          className="form-stack review-form"
          onSubmit={(e) => {
            e.preventDefault();
            s.run(async () => {
              await api(`/attendance/${row.id}/review`, {
                method: "PATCH",
                body: { status, reason },
              });
              reload();
            });
          }}
        >
          <ErrorNotice message={s.error} />
          <Field label="Keputusan review">
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="approved">Setujui</option>
              <option value="rejected">Tolak</option>
            </select>
          </Field>
          <Field
            label={
              self
                ? "Alasan override review sendiri (wajib)"
                : `Alasan ${status === "rejected" ? "(wajib)" : "(opsional)"}`
            }
          >
            <textarea
              rows={2}
              value={reason}
              required={self || status === "rejected"}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <Submit busy={s.busy}>Simpan review</Submit>
        </form>
      )}
    </article>
  );
}
