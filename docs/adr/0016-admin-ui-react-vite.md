# ADR-16 — Admin UI: React + Vite, Hono RPC, SPA disajikan Caddy, cookie same-origin

Status: diterima (2026-11-30). Rincian pelaksanaan: `docs/tasks/revisi-03-ui.md`.

## Konteks

Operasi harian recruiter (cek antrean review, menandai kehadiran di lokasi, melihat rekap) sebelumnya
hanya lewat CLI dan MCP. Penggunanya maks. 10 recruiter + admin (+ supervisor), sering dari HP.
Admin API (Hono + zod-openapi, ADR-13) sudah ada dengan sesi cookie HttpOnly dan cek Origin (CSRF).

## Keputusan

1. **`apps/admin-web`**: SPA React + Vite + TypeScript strict; React Router (filter di URL search params),
   TanStack Query, Tailwind + shadcn/ui (komponen disalin ke `src/components/ui/`), TanStack Table,
   react-hook-form + zod, sonner, Vitest + Testing Library.
2. **Hono RPC** (`hc<AppType>()`): tipe request/response diambil langsung dari admin-api lewat
   `import type { AppType } from '@recap/admin-api/client'` (subpath → `src/app.ts`). Tidak ada kode
   server di bundle. Karena tipe itu menarik source server ke typecheck, tsconfig admin-web memuat tipe
   Node; kode browser dijaga dua aturan: depcruise `admin-web-no-node-builtins` /
   `admin-web-no-server-packages` / `admin-web-imports-api-types-only` dan Biome `noRestrictedGlobals`
   (`Buffer`, `process`, …).
3. **Same-origin**: dev — Vite (5173) mem-proxy `/api` ke admin-api (3200); production — Caddy menyajikan
   `dist/` di domain yang sama dengan `/api/*`. Tidak ada CORS, autentikasi hanya cookie HttpOnly
   (tidak ada token di `localStorage`), Origin dicek admin-api.
4. **Caddy**: image `infra/docker/caddy.Dockerfile` (build admin-web + Caddyfile), SPA fallback
   `try_files {path} /index.html`, CSP tanpa inline script, `X-Frame-Options: DENY`,
   `Referrer-Policy: strict-origin-when-cross-origin`, cache panjang `/assets/*`, `no-cache` untuk HTML.
5. **Izin di UI hanya untuk tampilan**: menu & route mengikuti `permissions` dari `GET /api/auth/me`
   (dihitung dari `PERMISSIONS` core); server tetap penegak utama. Aturan bisnis yang dibutuhkan UI
   (`decideRsvpTransition`, `canRecordAttendance`, `normalizePhone`, `maskPhone`) diimpor dari `@recap/core`,
   bukan ditulis ulang.

## Konsekuensi

- Perubahan kontrak API langsung memecah typecheck admin-web (bagus: ketahuan sebelum deploy).
- Typecheck admin-web ikut memeriksa source admin-api/services → sedikit lebih lambat.
- Halaman Review & Kehadiran dirancang mobile-first (360 px).
- QR WhatsApp, update real-time (SSE), dan manajemen user dari UI belum ada (revisi berikutnya).
