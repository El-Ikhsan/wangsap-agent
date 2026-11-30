# Caddy + Admin UI (SPA). Build:
#   docker build -f infra/docker/caddy.Dockerfile -t recap-caddy .
ARG BUN_VERSION=1

FROM oven/bun:${BUN_VERSION} AS build
WORKDIR /repo
COPY . .
RUN bun install --frozen-lockfile
# typecheck (tsc) + vite build → apps/admin-web/dist
RUN bun run --filter @recap/admin-web build

FROM caddy:2
COPY infra/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/admin-web/dist /srv/admin-web
