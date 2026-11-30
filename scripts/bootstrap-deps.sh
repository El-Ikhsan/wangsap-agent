#!/usr/bin/env bash
# Pasang semua dependensi dengan versi stabil terbaru, SEKALI saat repo baru dibuat.
# Setelah itu versi terkunci di bun.lock (wajib di-commit) dan developer lain cukup `bun install`.
#
# Bun = package manager & task runner. Aplikasi tetap BERJALAN di Node.js (lihat README).
set -euo pipefail

if [ -f bun.lock ]; then
  echo "bun.lock sudah ada — jalankan 'bun install' saja."
  exit 0
fi

# Tooling di root
bun add -d typescript tsx @types/node @biomejs/biome dependency-cruiser

# Paket bersama
bun add --cwd packages/config pino zod
bun add --cwd packages/db drizzle-orm pg
bun add --cwd packages/db -d drizzle-kit @types/pg
bun add --cwd packages/ai onnxruntime-node @google/genai zod

# Aplikasi (tanpa ORM/driver DB — semua lewat @recap/db)
bun add --cwd apps/wa-gateway "baileys@^7.0.0-0" pg-boss qrcode-terminal
bun add --cwd apps/wa-gateway -d tsup @types/qrcode-terminal
bun add --cwd apps/worker pg-boss
bun add --cwd apps/worker -d tsup
bun add --cwd apps/mcp-server @modelcontextprotocol/sdk zod
bun add --cwd apps/mcp-server -d tsup
bun add --cwd apps/admin commander
bun add --cwd apps/admin -d tsup

echo
echo "Lifecycle script yang diblokir Bun (biasanya aman diabaikan):"
bun pm untrusted || true
echo
echo "Selesai. Langkah berikut (sekali): bun run db:generate --name init → review SQL → commit."
