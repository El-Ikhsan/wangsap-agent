#!/usr/bin/env bash
# Uji kontrak skema terhadap database di $DATABASE_URL (tanpa Docker).
# Jalankan setelah `bun run db:migrate`. Semua perubahan di dalam file uji di-ROLLBACK.
set -euo pipefail

cd "$(dirname "$0")/.."

# Muat .env bila ada; variabel yang sudah di-set di environment (mis. CI) tetap menang.
if [ -f .env ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in '' | '#'*) continue ;; esac
    key="${line%%=*}"
    [ -n "${!key:-}" ] || export "$line"
  done < .env
fi

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL belum di-set (isi di .env atau environment)." >&2
  exit 1
fi

exec psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f packages/db/test/schema-contract.sql
