#!/usr/bin/env bash
# Backup harian Postgres → object storage (S3-compatible) via rclone.
# Cron di VPS:  15 2 * * *  /opt/recruiter-recap/infra/backup/backup.sh >> /var/log/recap-backup.log 2>&1
set -euo pipefail

STAMP=$(date +%Y%m%d-%H%M)
DIR=/var/backups/recap
REMOTE=${BACKUP_REMOTE:-recap-backup:recruiter-recap}   # nama remote rclone
KEEP_DAYS=${KEEP_DAYS:-30}
COMPOSE="docker compose -f /opt/recruiter-recap/infra/compose.prod.yml"

mkdir -p "$DIR"
FILE="$DIR/recap-$STAMP.dump"
$COMPOSE exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$FILE"

# Gagal jika dump kosong/rusak
test -s "$FILE"
$COMPOSE exec -T postgres pg_restore --list < "$FILE" > /dev/null

rclone copy "$FILE" "$REMOTE/"
find "$DIR" -name 'recap-*.dump' -mtime +7 -delete
rclone delete "$REMOTE/" --min-age "${KEEP_DAYS}d"
echo "$(date -Is) backup OK: $FILE"
