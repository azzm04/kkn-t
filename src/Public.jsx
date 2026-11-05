import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Sprout,
  Users,
  CalendarDays,
  Leaf,
  Waves,
  Video,
  TreePine,
  HeartHandshake,
  FlaskConical,
  MapPin,
  Flower2,
} from "lucide-react";
import {
  ActionLink,
  Empty,
  PageHead,
  Resource,
  useResource,
  Status,
  shortDate,
  initial,
} from "./lib";

export function Botanical({ small = false }) {
  return (
    <svg
      className={`botanical ${small ? "small" : ""}`}
      viewBox="0 0 560 590"
      fill="none"
      role="img"
      aria-label="Ilustrasi kebun: tanaman, matahari, dan perbukitan yang tumbuh bersama"
    >
      <defs>
        <clipPath id="garden-arch">
          <path d="M50 540V260C50 121 149 35 280 35s230 86 230 225v280Z" />
        </clipPath>
        <pattern
          id="paper-dots"
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="1" cy="1" r=".6" fill="#173F35" opacity=".07" />
        </pattern>
      </defs>
      <path
        d="M36 540V260C36 114 140 21 280 21s244 93 244 239v280"
        stroke="#8B9C7C"
        strokeWidth="1"
      />
      <g clipPath="url(#garden-arch)">
        <path d="M50 35h460v505H50z" fill="#DCE6D7" />
        <circle cx="377" cy="161" r="62" fill="#E7BC67" />
        <path d="M-20 422Q110 200 283 330T590 270V590H-20Z" fill="#A4B69A" />
        <path d="M-20 482Q149 299 322 403T610 371V590H-20Z" fill="#708D6A" />
        <path d="M-20 559Q163 368 362 467T610 425V590H-20Z" fill="#496C4D" />
        <path
          d="M402 370Q252 438 315 540"
          stroke="#F7F5EB"
          strokeWidth="27"
          opacity=".63"
        />
        <path d="M50 35h460v505H50z" fill="url(#paper-dots)" />
      </g>
      <g stroke="#173F35" strokeWidth="3" strokeLinecap="round">
        <path d="M170 555C158 418 155 286 205 130" />
        <path d="M168 487C116 465 95 429 85 390" />
        <path d="M163 398C213 374 240 336 249 294" />
        <path d="M165 326C115 303 104 266 105 235" />
        <path d="M180 239C221 220 236 195 242 167" />
      </g>
      <g fill="#173F35">
        <path d="M183 219C137 165 159 123 212 99C231 149 222 185 183 219Z" />
        <path d="M166 326C100 327 70 286 83 222C145 234 173 270 166 326Z" />
        <path d="M165 402C165 337 202 296 263 283C275 347 235 395 165 402Z" />
        <path d="M169 493C103 498 60 455 68 387C135 396 170 429 169 493Z" />
        <path d="M178 251C177 198 204 169 249 156C267 205 240 242 178 251Z" />
      </g>
      <g stroke="#95AD87" strokeWidth="1.3" opacity=".8">
        <path d="m186 207 20-91M158 313l-66-77M176 388l75-90M158 481l-80-80M188 239l51-71" />
      </g>
      <g stroke="#173F35" strokeWidth="2.5">
        <path d="M425 558q-12-126 29-245M436 429q-55-3-71-40M441 401q50-16 64-50" />
      </g>
      <g fill="#B8C5A0" stroke="#173F35" strokeWidth="1.5">
        <path d="M441 402c-2-44 22-63 61-64 10 39-17 66-61 64Z" />
        <path d="M436 435c-44 8-73-12-79-51 42-8 72 10 79 51Z" />
        <path d="M449 352c-21-29-16-56 9-77 28 25 27 51-9 77Z" />
        <path d="M427 496c-2-41 20-62 59-65 9 40-14 64-59 65Z" />
      </g>
      <path d="M32 555h496" stroke="#173F35" strokeWidth="2" />
      <g fill="#173F35">
        <circle cx="301" cy="102" r="3" />
        <path d="m111 113 2-10 2 10 10 2-10 2-2 10-2-10-10-2zM470 224l2-10 2 10 10 2-10 2-2 10-2-10-10-2z" />
      </g>
      <path
        d="M303 225q12-13 24 0M327 225q12-13 24 0"
        stroke="#173F35"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
const programIcons = [
  Video,
  Waves,
  MapPin,
  TreePine,
  Flower2,
  HeartHandshake,
  FlaskConical,
];
export function ProgramCard({ program, index = 0, expanded = false }) {
  const Icon = programIcons[index % programIcons.length];
  return (
    <article className={`program-card tone-${index % 3}`}>
      <div className="program-top">
        <span className="program-icon">
          <Icon size={27} strokeWidth={1.5} aria-hidden="true" />
        </span>
        <span className="index">{String(index + 1).padStart(2, "0")}</span>
      </div>
      <div>
        <span className="eyebrow">PROGRAM KERJA</span>
        <h3>{program.name}</h3>
      </div>
      <div className="program-bottom">
        <div>
          <small>Koordinator</small>
          <p>{program.coordinatorName}</p>
        </div>
        <span className="member-count">
          <Users size={15} aria-hidden="true" />
          {program.memberCount ?? program.members?.length ?? 0}
        </span>
      </div>
      {expanded ? (
        <details>
          <summary>
            Lihat anggota program <ArrowUpRight size={16} />
          </summary>
          <ul className="member-list">
            {program.members?.map((n) => (
              <li key={n}>{typeof n === "string" ? n : n.name}</li>
            ))}
          </ul>
        </details>
      ) : (
        <Link
          className="card-overlay-link"
          aria-label={`Lihat ${program.name}`}
          to={`/proker#program-${program.id}`}
        />
      )}
    </article>
  );
}
export function ActivityCards({ activities }) {
  return (
    <div className="activity-list">
      {activities.map((a) => (
        <Link className="activity-card" key={a.id} to={`/kegiatan/${a.id}`}>
          <span className="date-tile">
            <CalendarDays size={24} strokeWidth={1.4} />
            <small>{shortDate(a.startsAt)}</small>
          </span>
          <div>
            <Status value={a.type} />
            <h3>{a.title}</h3>
            <p>
              <MapPin size={14} aria-hidden="true" />
              {a.location || "Lokasi belum ditentukan"}
            </p>
          </div>
          <ArrowUpRight
            className="activity-arrow"
            size={23}
            aria-hidden="true"
          />
        </Link>
      ))}
    </div>
  );
}
export function Landing() {
  const r = useResource("/public/overview");
  return (
    <>
      <section className="hero wrap">
        <div className="hero-copy">
          <div className="eyebrow hero-eyebrow">
            <span className="tiny-leaf">
              <Sprout size={15} />
            </span>{" "}
            KULIAH KERJA NYATA TEMATIK
          </div>
          <h1>
            Langkah kecil.
            <br />
            Tumbuh <span>bersama.</span>
          </h1>
          <p>
            Ruang kolaborasi KKNT Pak Bima. Menyatukan ide, merawat kebersamaan,
            dan bergerak untuk pengabdian yang berarti.
          </p>
          <div className="hero-buttons">
            <ActionLink to="/proker">Jelajahi program</ActionLink>
            <Link className="text-link" to="/struktur">
              Kenali tim kami <ArrowRight size={17} />
            </Link>
          </div>
          <div className="hero-note">
            <span className="avatar-stack">
              <span>A</span>
              <span>H</span>
              <span>M</span>
              <span>+</span>
            </span>
            <p>
              Satu tim, beragam peran.
              <br />
              <strong>Satu semangat pengabdian.</strong>
            </p>
          </div>
        </div>
        <div className="hero-art">
          <div className="art-label">
            <span className="circle-star">✳</span> BERAKAR DALAM KEBERSAMAAN
          </div>
          <Botanical />
          <div className="art-note">
            <Leaf size={20} strokeWidth={1.4} />
            <span>
              Dari kolaborasi,
              <br />
              <b>untuk kebermanfaatan.</b>
            </span>
          </div>
          <span className="vertical-caption">
            KKNT PAK BIMA / RUANG KOLABORASI
          </span>
        </div>
      </section>
      <section className="stats-wrap wrap" aria-label="Tim dalam angka">
        <Resource resource={r}>
          {r.data && (
            <>
              <div className="stat-intro">
                <span className="eyebrow">BERSAMA, KITA BERGERAK</span>
                <p>
                  Banyak gagasan.
                  <br />
                  Satu tujuan.
                </p>
              </div>
              <div className="public-stat">
                <strong>{r.data.memberCount}</strong>
                <span>Anggota tim</span>
              </div>
              <div className="public-stat">
                <strong>{r.data.programCount}</strong>
                <span>Program kerja</span>
              </div>
              <div className="public-stat">
                <strong>{r.data.divisions.length}</strong>
                <span>Divisi pendukung</span>
              </div>
            </>
          )}
        </Resource>
      </section>
      <section className="section wrap">
        <div className="section-heading">
          <div>
            <span className="eyebrow">01 / PROGRAM KERJA</span>
            <h2>Ide baik, langkah nyata.</h2>
          </div>
          <Link className="text-link" to="/proker">
            Semua program <ArrowUpRight size={18} />
          </Link>
        </div>
        <Resource resource={r}>
          <div className="program-grid">
            {r.data?.programs?.slice(3, 6).map((p, i) => (
              <ProgramCard key={p.id} program={p} index={i + 3} />
            ))}
          </div>
        </Resource>
      </section>
      <section className="about-band">
        <div className="wrap about-inner">
          <span className="about-symbol">
            <Sprout size={74} strokeWidth={1} />
          </span>
          <h2>
            Bukan sekadar program.
            <br />
            Ini tentang <em>kebersamaan.</em>
          </h2>
          <div>
            <p>
              Setiap peran punya arti. Kenali orang-orang di balik ide,
              persiapan, dan perjalanan KKNT Pak Bima.
            </p>
            <ActionLink to="/struktur" variant="light">
              Temui tim kami
            </ActionLink>
          </div>
        </div>
      </section>
      <section className="section wrap">
        <div className="section-heading">
          <div>
            <span className="eyebrow">02 / CATATAN PERJALANAN</span>
            <h2>Agenda & kegiatan.</h2>
          </div>
          <Link className="text-link" to="/kegiatan">
            Lihat kegiatan <ArrowUpRight size={18} />
          </Link>
        </div>
        <Resource resource={r}>
          {r.data?.activities?.length ? (
            <ActivityCards activities={r.data.activities.slice(0, 3)} />
          ) : (
            <Empty
              icon={CalendarDays}
              title="Cerita kita akan segera dimulai."
              text="Belum ada agenda yang dipublikasikan. Rapat, pelaksanaan program, dan catatan kegiatan akan terkumpul di ruang ini."
            />
          )}
        </Resource>
      </section>
      <section className="join-band wrap">
        <div>
          <span className="eyebrow">RUANG KHUSUS ANGGOTA</span>
          <h2>Sudah jadi bagian dari tim?</h2>
          <p>
            Kelola kegiatan, catat kehadiran, dan pantau anggaran dalam satu
            ruang.
          </p>
        </div>
        <ActionLink to="/app">Masuk ruang tim</ActionLink>
      </section>
    </>
  );
}
export function Programs() {
  const r = useResource("/programs");
  return (
    <div className="wrap page-public">
      <PageHead
        eyebrow="RAGAM IDE, SATU TUJUAN"
        title="Program kerja."
        description="Kenali program dan tim yang bergerak di baliknya. Setiap kolaborasi dimulai dari peran yang saling melengkapi."
      />
      <Resource resource={r}>
        <div className="program-grid all-programs">
          {r.data?.map((p, i) => (
            <div id={`program-${p.id}`} key={p.id}>
              <ProgramCard program={p} index={i} expanded />
            </div>
          ))}
        </div>
      </Resource>
    </div>
  );
}
export function Organization() {
  const r = useResource("/public/overview"),
    [query, setQuery] = useState("");
  const groups = r.data ? ["Badan Pengurus Harian", ...r.data.divisions] : [];
  return (
    <div className="wrap page-public">
      <PageHead
        eyebrow="ORANG-ORANG DI BALIK PERJALANAN"
        title="Bertemu tim kita."
        description="Beragam keahlian, semangat yang sama. Inilah keluarga KKNT Pak Bima."
      />
      <label className="search-field">
        <Users size={18} />
        <span className="sr-only">Cari nama anggota</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari nama anggota…"
        />
      </label>
      <Resource resource={r}>
        {groups.map((g, i) => {
          const members = r.data.members.filter(
            (m) =>
              (i === 0 ? !m.division : m.division === g) &&
              m.name.toLowerCase().includes(query.toLowerCase()),
          );
          return (
            !!members.length && (
              <section className="team-section" key={g}>
                <div className="section-heading">
                  <h2>{g}</h2>
                  <span className="badge">{members.length} anggota</span>
                </div>
                <div className="team-grid">
                  {members.map((m) => (
                    <article className="person-card" key={m.name}>
                      <div className="avatar">{initial(m.name)}</div>
                      <div>
                        <span className="eyebrow">{m.title || "Anggota"}</span>
                        <h3>{m.name}</h3>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )
          );
        })}
        {r.data &&
          !r.data.members.some((m) =>
            m.name.toLowerCase().includes(query.toLowerCase()),
          ) && (
            <Empty
              title="Nama belum ditemukan."
              text="Coba nama depan atau kata kunci lain."
            />
          )}
      </Resource>
    </div>
  );
}
