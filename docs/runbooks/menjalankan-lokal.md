# Runbook: menjalankan di mesin lokal (manual)

Panduan langkah demi langkah untuk menyalakan seluruh sistem di laptop dev, memperbarui Docker
Compose, dan menguji image production (Caddy) sebelum deploy. Semua perintah dijalankan dari root repo
kecuali disebut lain.

Ringkasnya, yang harus hidup:

| Komponen         | Jalan di                      | Port | Cek cepat                             |
| ---------------- | ----------------------------- | ---- | ------------------------------------- |
| Postgres         | host (native) **atau** Docker | 5432 | `pg_isready -h localhost -p 5432`     |
| admin-web (Vite) | Node 26 (`bun run dev`)       | 5173 | buka http://localhost:5173            |
| admin-api        | Node 26 (`bun run dev`)       | 3200 | `curl -i localhost:3200/api/me` → 401 |
| mcp-server       | Node 26 (`bun run dev`)       | 3100 | `curl localhost:3100/healthz` → 200   |
| wa-gateway       | Node 26 (`bun run dev`)       | 3101 | `curl localhost:3101/healthz` → `ok`  |
| worker           | Node 26 (`bun run dev`)       | —    | log `worker siap`                     |

---

## 1. Pastikan Node 26 aktif (wajib)

Bun hanya package manager. **Kalau `node` tidak ada di PATH, Bun diam-diam menjalankan app dengan
runtime Bun.** Akibatnya Baileys tidak stabil, dan tes admin-web gagal dengan error
`'addEventListener' called on an object that is not a valid instance of EventTarget`.

```bash
nvm use            # membaca .nvmrc
node -v            # harus v26.x
which node         # harus di ~/.nvm/versions/node/..., BUKAN kosong
```

Kalau terminal baru tidak otomatis memuat Node, jalankan `nvm alias default 26` sekali.

## 2. Docker: nyalakan daemon & perbarui Compose

### 2a. Daemon

`docker -v` hanya mengecek CLI. Yang perlu dicek adalah daemon-nya:

```bash
docker info --format '{{.ServerVersion}}'     # error "docker.sock: no such file" = daemon mati
sudo systemctl enable --now docker            # nyalakan sekarang & otomatis tiap boot
```

Catatan: `docker ps` hanya menampilkan container yang **sedang jalan**. Pakai `docker ps -a` untuk
melihat juga container yang berhenti atau gagal start.

### 2b. Perbarui Docker Compose (sekali saja)

Proyek ini memakai perintah `docker compose` (plugin v2). Saat runbook ini ditulis, mesin dev hanya
punya `/usr/local/bin/docker-compose` v2.23 (terlalu tua untuk Docker 29 → error
`client version 1.43 is too old`) dan paket apt lama `docker-compose` 1.29 (Python).

```bash
sudo apt update
sudo apt install docker-compose-v2            # memasang plugin: `docker compose`
docker compose version                        # harus v2.40+ (versi apt Ubuntu 24.04)

# Opsional, bersihkan versi lama supaya tidak tertukar:
sudo rm /usr/local/bin/docker-compose         # binary v2.23 manual
sudo apt remove docker-compose                # v1.29 (Python)
```

Kalau belum sempat memperbarui, binary lama masih bisa dipakai sementara:
`DOCKER_API_VERSION=1.44 docker-compose <perintah>`.

## 3. Database

Pilih **salah satu**. Dua-duanya memakai port 5432 dan tidak bisa hidup bersamaan.

**A. Postgres native di host** (yang dipakai `.env` mesin ini sekarang):

```bash
pg_isready -h localhost -p 5432               # harus "accepting connections"
sudo systemctl start postgresql               # kalau belum jalan
```

**B. Postgres di Docker** (`compose.yml`: user/password/db = `recap`):

```bash
sudo systemctl stop postgresql                # bebaskan port 5432 dulu
bun run infra:up                              # = docker compose up -d postgres
# lalu di .env:
# DATABASE_URL=postgres://recap:recap@localhost:5432/recap?sslmode=disable
```

Setelah database hidup:

```bash
bun run db:migrate         # terapkan migrasi
bun run db:test            # harus "KONTRAK SKEMA: SEMUA LOLOS"
bun run db:seed            # hanya untuk database baru/kosong
```

## 4. Environment (`.env`)

```bash
cp .env.example .env       # hanya kalau belum ada
```

Yang wajib diisi:

- `DATABASE_URL`: sesuai pilihan di langkah 3.
- `WA_AUTH_ENC_KEY`: tanpa ini wa-gateway langsung mati (`WA_AUTH_ENC_KEY wajib diisi`).

  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
  ```

  **Simpan cadangan kunci ini.** Kalau kunci diganti atau hilang, sesi WhatsApp yang tersimpan tidak
  bisa dibuka lagi, dan setiap nomor harus scan QR ulang.

## 5. Jalankan semua app

```bash
nvm use && bun run dev
```

Satu terminal untuk semua app. Berhenti dengan `Ctrl+C`. Untuk satu app saja: `bun run dev:gateway`,
`bun run dev:worker`, `bun run dev:mcp`.

> **Jangan menjalankan `bun run dev` dua kali** (misalnya di dua terminal, atau di terminal dan
> sesi Claude Code). Cek dulu: `ss -ltnp | grep -E '3100|3101|3200|5173'`.
>
> wa-gateway punya dua pengaman supaya nomor tidak dibuka dua kali (risiko banned):
> 1. **Port health 3101** dipakai paling awal. Gateway kedua di mesin yang sama langsung berhenti.
> 2. **Kunci Postgres** (`pg_try_advisory_lock`, satu gateway per database). Gateway kedua dari
>    terminal/mesin/container lain menunggu ±30 detik, lalu berhenti, **sebelum** membuka WhatsApp.
>    Bila koneksi pemegang kunci putus, gateway menghentikan semua koneksi WhatsApp dan keluar.
>
> Siapa yang memegang kunci:
> `psql "$DATABASE_URL" -c "select pid, client_addr, backend_start from pg_stat_activity where application_name = 'wa-gateway-lock'"`

Cek semua hidup:

```bash
curl -s localhost:3101/healthz        # {"ok":true,"channels":{...}}
curl -s -o /dev/null -w '%{http_code}\n' localhost:3100/healthz   # 200
curl -s -o /dev/null -w '%{http_code}\n' localhost:3200/api/me    # 401 (belum login = benar)
```

Pastikan app jalan di Node, bukan Bun:

```bash
for p in $(pgrep -f preflight.cjs); do echo "$(readlink /proc/$p/cwd) → $(readlink /proc/$p/exe)"; done
# semua harus .../node/v26.x/bin/node
```

## 5b. Alternatif: menjalankan app di container (Docker Compose)

Pilih **salah satu**: `bun run dev` (langkah 5, hot reload untuk ngoding) **atau** container (image
production, untuk mencoba hasil build). Jangan dua-duanya: port 3100/3101/3200 sama, dan wa-gateway
kedua akan menolak start.

Yang dijalankan di container (`infra/compose.local.yml`):

| Service      | Isi                                    | Alamat                                |
| ------------ | -------------------------------------- | ------------------------------------- |
| `caddy`      | Admin UI (hasil build) + reverse proxy | http://localhost:8080                 |
| `admin-api`  | API Admin UI                           | lewat Caddy: `/api/*`                 |
| `mcp-server` | MCP untuk Claude                       | http://localhost:3100/mcp             |
| `wa-gateway` | koneksi WhatsApp + outbox              | health: http://localhost:3101/healthz |
| `worker`     | klasifikasi, auto-reply, pengingat     | —                                     |
| `migrate`    | migrasi (opsional, profil `tools`)     | —                                     |

**Postgres tidak di container** — tetap Postgres host dari `.env` (`localhost:5432`). Semua service
memakai `network_mode: host` supaya `localhost` di dalam container = laptop ini; konfigurasi Postgres
(`listen_addresses`, `pg_hba.conf`) tidak perlu diubah. Env diambil dari `.env` yang sama dengan
`bun run dev` (kunci `WA_AUTH_ENC_KEY` sama → sesi WhatsApp yang sudah di-scan tetap terpakai), dengan
`NODE_ENV=production`.

Image (`infra/docker/local.Dockerfile`, khusus lokal — production tetap image per app):

| Image               | Dipakai oleh                                       | Ukuran kira-kira |
| ------------------- | -------------------------------------------------- | ---------------- |
| `recap-local-app`   | wa-gateway, worker, mcp-server, admin-api, migrate | ±1 GB            |
| `recap-local-caddy` | caddy                                              | ±70 MB           |

Satu image untuk keempat app (dipilih lewat env `APP`) menghemat beberapa GB dibanding image per app.
Sediakan **minimal ±5 GB** ruang kosong untuk build pertama (image + cache build); cek `df -h /`.

```bash
# Prasyarat: daemon Docker hidup & `docker compose` v2.40+ (langkah 2), Postgres host hidup,
# `bun run dev` DIHENTIKAN.
bun run db:migrate                                         # migrasi dari host

# Build — BERURUTAN (tanpa buildx, dua build paralel = `bun install` dua kali → boros disk):
docker compose -f infra/compose.local.yml build wa-gateway # image app (sekali untuk 4 app)
docker compose -f infra/compose.local.yml build caddy      # Admin UI (memakai cache build di atas)

docker compose -f infra/compose.local.yml up -d            # jalankan semua
docker compose -f infra/compose.local.yml ps               # status
docker compose -f infra/compose.local.yml logs -f wa-gateway   # log gateway (QR ada di Admin UI)

# Setelah mengubah kode: build ulang (berurutan seperti di atas), lalu
docker compose -f infra/compose.local.yml up -d            # container dengan image baru dibuat ulang

docker compose -f infra/compose.local.yml restart wa-gateway   # restart satu service
docker compose -f infra/compose.local.yml down             # matikan semua (data di Postgres host aman)
```

Merawat disk:

```bash
docker system df                 # pemakaian Docker
docker image prune -f            # buang image lama tak bertag (sisa build sebelumnya)
docker builder prune -f          # buang cache build (build berikutnya lebih lama)
```

Disarankan memasang BuildKit: `sudo apt install docker-buildx`. Dengan itu Docker tidak lagi memakai
builder lama (peringatan `Bake ... buildx isn't installed` hilang), build lebih cepat, dan tahap yang
tidak diperlukan dilewati.

Catatan:

- Container `restart: unless-stopped` → ikut hidup lagi setelah laptop restart (selama daemon Docker
  hidup). Matikan dengan `down` bila tidak dipakai.
- Login Admin UI di http://localhost:8080 (bukan 5173). Cookie sesi bertanda `Secure`; browser modern
  menerimanya di `http://localhost`.
- `admin-api` dan `mcp-server` mendengarkan di semua antarmuka laptop (sama seperti `bun run dev`):
  bisa dijangkau dari jaringan Wi-Fi yang sama. Jangan dipakai di jaringan publik.
- CLI darurat (bootstrap admin & pemulihan password) tetap dari host: `bun run admin --help`.
- `.dockerignore` menjaga `.env`, data kandidat (`ml/**/data`), dan `node_modules` host tidak ikut
  masuk image. Jangan hapus.

## 6. Login Admin UI & hubungkan nomor WhatsApp

```bash
bun run admin user:create-admin --email admin@contoh.id --name "Admin"   # sekali saja
# (lupa password: bun run admin user:set-password --email admin@contoh.id)
```

Lalu semuanya dari browser (http://localhost:5173 saat `bun run dev`, http://localhost:8080 di
container):

1. **Pengguna** → tambah recruiter.
2. **Nomor WhatsApp** → **Tambah bot** (nama, pemilik, nomor) → dialog QR terbuka otomatis →
   scan dari HP uji (**Perangkat tertaut → Tautkan perangkat**; jangan nomor recruiter asli).
3. Status berubah "terhubung" sendiri. Tidak perlu restart gateway: bot baru, pindah nomor, dan
   tautan ulang dijalankan otomatis dalam ±5 detik.

Bila perangkat dilepas dari HP (atau WhatsApp mencabut sesi), gateway otomatis membuat penautan
baru untuk nomor yang sama — buka **Scan QR** di kartu bot tersebut. Bila nomornya diblokir,
gunakan **Pindah nomor**.

## 7. Uji image production (sebelum deploy)

```bash
# 7a. Validasi Caddyfile
docker run --rm -e DOMAIN=recap.example.com \
  -v "$PWD/infra/caddy/Caddyfile:/etc/caddy/Caddyfile:ro" \
  caddy:2 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
# → "Valid configuration"

# 7b. Build image Caddy + Admin UI
docker build -f infra/docker/caddy.Dockerfile -t recap-caddy .

# 7c. Uji jalan sebentar (HTTP biasa, tanpa sertifikat)
docker run -d --rm --name recap-caddy-smoke -e DOMAIN=:8080 -p 127.0.0.1:18080:8080 recap-caddy
curl -sI localhost:18080/rekap | grep -iE '^HTTP|cache-control'          # 200, no-cache
docker stop recap-caddy-smoke
# /api/* akan 502 di sini; itu wajar karena admin-api tidak ikut jalan.

# 7d. Cek compose production (butuh langkah 2b)
cp .env.production.example .env.production   # isi DOMAIN, POSTGRES_PASSWORD, WA_AUTH_ENC_KEY, dll.
docker compose -f infra/compose.prod.yml --env-file .env.production config --quiet && echo OK
docker compose -f infra/compose.prod.yml --env-file .env.production build
```

`.env.production` **jangan di-commit**. Di VPS, urutannya mengikuti komentar di kepala
`infra/compose.prod.yml`: `docker compose -f infra/compose.prod.yml run --rm migrate`, lalu
`docker compose -f infra/compose.prod.yml --env-file .env.production up -d --build`.

## 8. Mematikan

```bash
# Ctrl+C di terminal `bun run dev`
bun run infra:down          # hanya kalau memakai Postgres Docker (pilihan B)
```

---

## Masalah yang sering muncul

| Gejala                                                                               | Penyebab                                                                           | Solusi                                                                                                                                             |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'addEventListener' called on an object that is not a valid instance of EventTarget` | `node` tidak ada di PATH → Bun jadi runtime                                        | Langkah 1                                                                                                                                          |
| wa-gateway mati, log `WA_AUTH_ENC_KEY wajib diisi`                                   | Kunci kosong di `.env`                                                             | Langkah 4                                                                                                                                          |
| `failed to bind host port 0.0.0.0:5432 ... address already in use`                   | Postgres native & Docker bentrok                                                   | Pilih satu (langkah 3)                                                                                                                             |
| `client version 1.43 is too old`                                                     | `docker-compose` lama                                                              | Langkah 2b                                                                                                                                         |
| `docker: unknown shorthand flag: 'd' in -d` saat `docker compose up -d`              | Plugin `docker compose` belum terpasang                                            | Langkah 2b                                                                                                                                         |
| `Cannot connect to the Docker daemon` / `docker.sock: no such file`                  | Daemon mati                                                                        | Langkah 2a                                                                                                                                         |
| `EADDRINUSE` di 3100/3101/3200                                                       | `bun run dev` lain masih jalan (terminal lain atau sesi Claude Code)               | `ss -ltnp \| grep -E '3100\|3101\|3200\|5173'`, hentikan yang lama, lalu `Ctrl+C` dan `bun run dev` lagi (`tsx watch` tidak mencoba ulang sendiri) |
| Vite: `Pass --bypass-lock to bypass this check`                                      | Vite lain untuk admin-web masih jalan                                              | Sama seperti baris di atas; jangan pakai `--bypass-lock`                                                                                           |
| wa-gateway: `port health sudah dipakai`, lalu keluar                                 | wa-gateway lain jalan di mesin ini                                                 | Hentikan `bun run dev` yang lama                                                                                                                   |
| wa-gateway: `kunci wa-gateway dipegang proses lain`                                  | wa-gateway lain (mesin/container lain, mis. production) memakai database yang sama | Cari pemegang kunci (query di langkah 5). **Jangan** paksa melepas kunci selama gateway itu masih hidup                                            |
| wa-gateway: `koneksi kunci wa-gateway putus`                                         | Koneksi ke Postgres terputus                                                       | Gateway sengaja berhenti; pastikan Postgres hidup, lalu jalankan lagi                                                                              |
| `docker ps` kosong padahal container ada                                             | Container tidak sedang jalan                                                       | `docker ps -a`                                                                                                                                     |
