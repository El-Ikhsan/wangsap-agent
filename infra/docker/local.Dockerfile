# KHUSUS LOKAL (infra/compose.local.yml) — hemat disk & waktu build:
#   satu tahap build untuk SEMUA app + Admin UI, lalu dua target:
#     app   → satu image untuk wa-gateway/worker/mcp-server/admin-api (pilih lewat env APP)
#     caddy → Admin UI + reverse proxy
# Production tetap memakai infra/docker/Dockerfile (image per app) & caddy.Dockerfile.
#
# Cache: dependensi di-install dari package.json + bun.lock SAJA (sebelum kode disalin), jadi
# selama dependensi tidak berubah, layer node_modules dipakai ulang — build berikutnya hanya
# mengompilasi kode, dan tidak menumpuk salinan node_modules baru di disk.
# Ditulis tanpa fitur BuildKit (COPY --parents / cache mount) karena mesin lokal memakai
# builder lama. Menambah app/paket baru → tambahkan package.json-nya di DUA blok di bawah.
ARG NODE_VERSION=26
ARG BUN_VERSION=1

# ── Dependensi lengkap (untuk build) — hanya berubah bila package.json/bun.lock berubah ──
FROM oven/bun:${BUN_VERSION} AS deps
WORKDIR /repo
COPY package.json bun.lock ./
COPY apps/admin/package.json apps/admin/
COPY apps/admin-api/package.json apps/admin-api/
COPY apps/admin-web/package.json apps/admin-web/
COPY apps/mcp-server/package.json apps/mcp-server/
COPY apps/wa-gateway/package.json apps/wa-gateway/
COPY apps/worker/package.json apps/worker/
COPY packages/ai/package.json packages/ai/
COPY packages/config/package.json packages/config/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/services/package.json packages/services/
RUN bun install --frozen-lockfile

# ── Dependensi production saja — juga hanya bergantung pada manifest ──
FROM oven/bun:${BUN_VERSION} AS prod-deps
WORKDIR /repo
COPY package.json bun.lock ./
COPY apps/admin/package.json apps/admin/
COPY apps/admin-api/package.json apps/admin-api/
COPY apps/admin-web/package.json apps/admin-web/
COPY apps/mcp-server/package.json apps/mcp-server/
COPY apps/wa-gateway/package.json apps/wa-gateway/
COPY apps/worker/package.json apps/worker/
COPY packages/ai/package.json packages/ai/
COPY packages/config/package.json packages/config/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/services/package.json packages/services/
RUN bun install --frozen-lockfile --production

# ── Kompilasi — satu-satunya tahap yang diulang saat kode berubah ──
FROM deps AS build
COPY . .
RUN bun run --filter "./apps/*" build

# ── Runtime: dependensi production + kode sumber (migrasi, model ONNX) + hasil build ──
FROM node:${NODE_VERSION}-slim AS app
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=prod-deps --chown=node:node /repo /repo
COPY --chown=node:node . .
COPY --from=build --chown=node:node /repo/apps/admin/dist apps/admin/dist
COPY --from=build --chown=node:node /repo/apps/admin-api/dist apps/admin-api/dist
COPY --from=build --chown=node:node /repo/apps/mcp-server/dist apps/mcp-server/dist
COPY --from=build --chown=node:node /repo/apps/wa-gateway/dist apps/wa-gateway/dist
COPY --from=build --chown=node:node /repo/apps/worker/dist apps/worker/dist
USER node
# exec → node jadi PID 1 dan menerima SIGTERM (shutdown rapi: tutup socket WA, lepas kunci gateway).
CMD ["sh", "-c", "exec node --enable-source-maps apps/${APP:?APP wajib diisi}/dist/index.js"]

FROM caddy:2 AS caddy
COPY infra/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/admin-web/dist /srv/admin-web
