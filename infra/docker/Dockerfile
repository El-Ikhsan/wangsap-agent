# Satu image untuk semua app; pilih app dengan build-arg APP.
#   docker build -f infra/docker/Dockerfile --build-arg APP=wa-gateway -t recap-wa-gateway .
#
# Bun dipakai untuk install & build; runtime production tetap Node.js
# (Baileys/WhatsApp paling stabil di Node).
ARG NODE_VERSION=26
ARG BUN_VERSION=1

FROM oven/bun:${BUN_VERSION} AS build
ARG APP
WORKDIR /repo
COPY . .
RUN bun install --frozen-lockfile
RUN bun run --filter "@recap/${APP}" build
# Pasang ulang tanpa devDependencies untuk image runtime.
RUN rm -rf node_modules apps/*/node_modules packages/*/node_modules \
 && bun install --frozen-lockfile --production

FROM node:${NODE_VERSION}-slim AS runtime
ARG APP
ENV NODE_ENV=production APP=${APP}
WORKDIR /repo
COPY --from=build --chown=node:node /repo /repo
USER node
# exec → node jadi PID 1 dan menerima SIGTERM (shutdown rapi: tutup socket WA, lepas kunci gateway).
CMD ["sh", "-c", "exec node --enable-source-maps apps/${APP}/dist/index.js"]
