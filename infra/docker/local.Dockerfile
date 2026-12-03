# KHUSUS LOKAL (infra/compose.local.yml) — hemat disk & waktu build:
#   satu tahap build untuk SEMUA app + Admin UI, lalu dua target:
#     app   → satu image untuk wa-gateway/worker/mcp-server/admin-api (pilih lewat env APP)
#     caddy → Admin UI + reverse proxy
# Production tetap memakai infra/docker/Dockerfile (image per app) & caddy.Dockerfile.
ARG NODE_VERSION=26
ARG BUN_VERSION=1

FROM oven/bun:${BUN_VERSION} AS build
WORKDIR /repo
COPY . .
RUN bun install --frozen-lockfile
RUN bun run --filter "./apps/*" build

# Dependensi production saja (tanpa devDependencies) untuk image runtime.
FROM build AS prod-deps
RUN rm -rf node_modules apps/*/node_modules packages/*/node_modules \
 && bun install --frozen-lockfile --production

FROM node:${NODE_VERSION}-slim AS app
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=prod-deps --chown=node:node /repo /repo
USER node
# exec → node jadi PID 1 dan menerima SIGTERM (shutdown rapi: tutup socket WA, lepas kunci gateway).
CMD ["sh", "-c", "exec node --enable-source-maps apps/${APP:?APP wajib diisi}/dist/index.js"]

FROM caddy:2 AS caddy
COPY infra/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/admin-web/dist /srv/admin-web
