# KKNT Pak Bima — approved scope and implementation contract

Build real locally runnable app. Do NOT touch other projects, nginx, domains, global services. No git push/deploy without parent. Stack: React + Vite frontend, Express ESM backend, Node built-in node:sqlite persistent DB. Language Indonesian. Design forest green #173F35, sage #DCE6D7, cream #F7F5EB, charcoal #233D32; editorial serif headings + readable sans body, botanical SVG illustration, Lucide icons, responsive. No fabricated activities or money: empty states until entered. Actual Excel roster is data/roster.json, deduped with source identities preserved. 30 users; real accounts initialized with random temporary passwords in private data/initial-credentials.csv mode 600 (never output passwords to tool/chat). Bootstrap user Azzam Syaiful Islam = superadmin. User passwords hash scrypt, reset not reveal. No public signup.

## Roles / access
user.role = superadmin | bph | member. bphTitle (Ketua KKN etc), division nullable, programIds numeric array, coordinatorProgramIds numeric array. Coordinator is contextual relationship, not mutually exclusive role. BPH includes 6 roles; only Bendahara titles and superadmin manage finance. All BPH manage activities; coordinators create/manage their own program's activities. Approval strictly activity creator or superadmin, no self approval except superadmin override with mandatory reason. BPH can inspect evidence. Regular users only own attendance, never others' evidence. Authenticated users see finance and receipts. Public sees organization names/roles, programs, activities without attendees or files; no usernames, account ids needed for public organization.

## Data & API shared contract
All success JSON: raw objects or arrays (no data wrapper). All errors {error:string}. Dates ISO UTC, rendered Asia/Jakarta. IDs integers. REST paths under /api. Same-origin cookie sessions HttpOnly SameSite=Lax; validate Origin for mutations (localhost configured) and rate-limit login. Password changes revoke other sessions. No secrets sent in user responses.

GET /api/health {ok:true}
POST /api/auth/login {username,password} => user
GET /api/auth/me => user or 401
POST /api/auth/logout => {ok:true}
POST /api/auth/password {currentPassword,newPassword} => {ok:true}
GET /api/public/overview => {memberCount,programCount,activityCount,divisions:[string],members:[{name,title,division}],programs:[Program],activities:[Activity]}
GET /api/programs => Program[] (public)
Program = {id,name,coordinatorName,memberCount,members:[string]}
GET /api/activities => Activity[] (public sanitized)
GET /api/activities/:id => Activity with canManage,canApprove,eligible,myAttendance flags if authenticated
Activity = {id,title,description,type:'rapat'|'proker',programId:number|null,location,startsAt,endsAt,notes,targetType:'all'|'division'|'program'|'members',targetIds:array,creatorId,creatorName,createdAt,updatedAt}
POST /api/activities & PATCH /api/activities/:id accepts activity editable fields above. No deletion UI necessary. Notes/notulensi text can be added after event. Latest user limits photographs to attendance and transactions, so no separate gallery uploader required. Activities publicly readable; no public personal absence reasons.
GET /api/activities/:id/attendance => Attendance[] (ordinary user own only; BPH/creator/superadmin authorized wider view)
POST /api/activities/:id/attendance multipart fields kind:'hadir'|'izin'|'sakit',reason, photo optional (hadir required). One photo JPG/PNG max 5 MiB magic-byte validate. Eligibility enforced server-side. Start at startsAt, deadline endsAt + 48h. Reject duplicate pending/approved, allow rejected resubmit. Superadmin late override via fields overrideUserId and overrideReason, eligibility still required. Permission to review never implies eligibility to attend.
Attendance = {id,activityId,userId,userName,kind,reason,status:'pending'|'approved'|'rejected',photoId:number|null,submittedAt,reviewedAt,reviewerName,rejectionReason}
PATCH /api/attendance/:id/review {status:'approved'|'rejected',reason} => Attendance. Require rejection reason. State kind distinct from approval state. Audit override/review.
GET /api/attendance/mine => Attendance[] with activityTitle
GET /api/files/:id => private binary; role and ownership checked against related attendance/transaction, no static uploads.
GET /api/finance => {income,expense,balance,transactions:Transaction[],canManage:boolean}
Transaction = {id,type:'income'|'expense',amount:integer IDR,title,category,date:'YYYY-MM-DD',programId:number|null,notes,updatedAt,createdByName,files:[{id,name}]}
POST /api/finance & PATCH /api/finance/:id multipart fields type,amount,title,category,date,programId,notes, receipts (0..3 files each max 5 MiB JPG PNG PDF magic checked); edits keep existing receipts unless explicit removeFileIds JSON array. Max 3 TOTAL. No approval; published immediately, updatedAt always changed and audit log captures edits. Currency positive safe integer. GET /api/finance/audit => audit entries (BPH/superadmin)
GET /api/users => user[] (superadmin only)
POST /api/users {name,username,password,role,bphTitle,division,programIds,coordinatorProgramIds} => user
PATCH /api/users/:id {name,username,role,bphTitle,division,active,programIds,coordinatorProgramIds} => user
POST /api/users/:id/reset-password {newPassword} => {ok:true}; forces password change on next login. No plaintext reads. Prevent last superadmin deactivation/demotion.
GET /api/export/attendance?format=xlsx|pdf&activityId=...&userId=... => attachment, BPH/superadmin all or coordinator own activity; regular member only own report. Include not-submitted eligible attendees when per event, not treat pending as hadir.
GET /api/export/finance?format=xlsx|pdf&programId=... => attachment authenticated.
GET /api/audit => latest logs superadmin only.

## Frontend
Use fetch credentials same-origin. Vite proxy /api to 127.0.0.1:4311. Routes / (public editorial landing), /struktur, /proker, /kegiatan, /kegiatan/:id, /login, /app (dashboard), /app/absensi (mine), /app/anggaran, /app/pengguna (superadmin), /app/pengaturan. Responsive sidebar for app with mobile drawer, public top nav, account/logout. Actual data only; credible helpful empty states. Forms for create/edit activity including targets, upload attendance reason and approval panels, create/edit finance receipts; search/filter, Excel/PDF links, user management/reset/membership/roles, password settings. Include times WIB and datetime-local convert to/from UTC correctly regardless browser timezone. No fake clickable buttons. Accessibility: labels, keyboard focus, 44px targets, reduced motion, no horizontal overflow. Landing contains real 30/7/4 statistics, explicit genuine organization no invented location/date/impact. Public activity detail CTA login then own form.

## Layout ownership
Backend agent owns server/** and tests/backend.test.mjs only. Frontend agent owns src/**, index.html, vite.config.js only. Parent owns package.json, data/roster.json, docs, scripts and integration. Shared API contract here is authoritative; communicate required changes. Dependencies installed by parent.

## Runtime
npm run build builds frontend; npm start runs Express serving dist and API on 127.0.0.1:4311. DATA_DIR default ./data/runtime, tests use temp DATA_DIR. Export createApp({dataDir,rosterPath}) from server/app.mjs for isolated tests; server/index.mjs listen host 127.0.0.1 port env.PORT||4311. Prepare Dockerfile later. No seeded fake transactions/events. Secure local preview only until real domain/HTTPS approved.
