# Verification report

Verified against actual execution (not sample output):

- `npm test`: 18 passed, 0 failed. Includes bootstrap, ACL, eligibility, deadlines, self-review override, session invalidation, upload limits/signatures, finance audits and PDF/XLSX exports.
- `npm run build`: Vite production build succeeded.
- `npm audit --omit=dev`: 0 vulnerabilities at verification time.
- `node src/frontend-smoke.mjs`: 14 logged checks passed, zero browser page errors. Uses isolated disposable DB and tests login, forced password change, activities, named participant targeting, WIB conversion with New York browser timezone, upload/review, finance and receipts, user management, exports, late override, mobile routes.
- `node scripts/verify-preview.mjs`: live app at 127.0.0.1:4311 responds; 30 members, 7 programs, zero activities; finance without login is 401. No landing page horizontal overflow at 375/768/1024/1440px.
- `docker compose config --quiet`: syntax valid. Docker image NOT built/deployed in this task.
- Desktop and mobile screenshots inspected. Fonts served locally.

Runtime local preview launched via tracked process; not a persistent system service and not exposed to internet. No change to existing SIGAP/Nginx/domain. For production: select domain, set ALLOWED_ORIGINS to HTTPS origin and COOKIE_SECURE=true, configure HTTPS reverse proxy, backup and service supervision. Those deployment steps are not claimed complete.

Initial credentials stay in private runtime directory and are excluded from source archive. Do not publish them. Test activities, transactions and temporary users were never placed in the real preview DB.
