/**
 * Cek konvensi nama file (docs/tasks/revisi-02-struktur.md §1.3):
 *  - setiap *.ts/*.tsx di apps/<app>/src dan packages/<pkg>/src berakhiran peran yang sah
 *    untuk paketnya (`kebab-case.<peran>.ts`), kecuali pengecualian;
 *  - admin-web (revisi 03): `.page.tsx`, `.component.tsx`, `.query.ts`, `.schema.ts`;
 *  - tidak ada dua file dengan nama sama di satu paket (index.ts dikecualikan).
 * Jalankan: `bun run names` (Node via tsx). Tanpa dependensi.
 */
import { readdirSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..');

/** Akhiran yang sah per paket ('apps' = semua app). */
const SUFFIXES: Record<string, readonly string[]> = {
  core: ['types', 'port', 'rules', 'constants', 'templates', 'classifier'],
  ai: ['classifier', 'responder'],
  services: ['service'],
  db: ['schema', 'repository'],
  config: [],
  apps: ['routes', 'middleware', 'tools', 'handler', 'adapter', 'commands', 'factory'],
  'admin-web': ['page', 'component', 'query', 'schema'],
};

/** Ekstensi wajib per peran (default: .ts). */
const ROLE_EXT: Record<string, string> = { page: '.tsx', component: '.tsx' };

/** Folder yang isinya boleh tanpa akhiran. */
const FREE_DIRS = new Set(['shared', 'bin', 'http', 'testing', 'cli']);
/** Nama file yang boleh tanpa akhiran di mana pun. */
const FREE_FILES = new Set(['index.ts', 'app.ts', 'tsup.config.ts', 'drizzle.config.ts']);
/** Infrastruktur paket yang namanya ditetapkan revisi-02 (tanpa peran domain). */
const FREE_PER_PACKAGE: Record<string, readonly string[]> = {
  config: ['env.ts', 'logger.ts'],
  db: ['client.ts', 'run-migrations.ts', 'seed.ts'],
  'admin-web': ['main.tsx', 'router.tsx', 'providers.tsx', 'navigation.ts'],
};
/** Folder per paket yang isinya boleh tanpa akhiran. */
const FREE_DIRS_PER_PACKAGE: Record<string, readonly string[]> = { 'admin-web': ['lib'] };
/** Folder yang tidak dicek sama sekali (kode salinan pihak ketiga, mis. shadcn/ui). */
const SKIP_DIRS: Record<string, readonly string[]> = { 'admin-web': ['components/ui'] };

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

function packagesUnder(group: 'apps' | 'packages') {
  const base = join(ROOT, group);
  return readdirSync(base)
    .filter((n) => {
      try {
        return statSync(join(base, n, 'src')).isDirectory();
      } catch {
        return false;
      }
    })
    .map((n) => ({ group, name: n, src: join(base, n, 'src') }));
}

const errors: string[] = [];

for (const pkg of [...packagesUnder('apps'), ...packagesUnder('packages')]) {
  const kind = pkg.group === 'apps' ? (pkg.name in SUFFIXES ? pkg.name : 'apps') : pkg.name;
  const allowed = SUFFIXES[kind];
  if (!allowed) {
    errors.push(`${pkg.group}/${pkg.name}: paket tidak dikenal di check-filenames.ts`);
    continue;
  }
  const seen = new Map<string, string>();

  for (const file of walk(pkg.src)) {
    const rel = relative(ROOT, file);
    const name = basename(file);
    const dirs = relative(pkg.src, file).split('/').slice(0, -1);
    if ((SKIP_DIRS[kind] ?? []).some((d) => dirs.join('/').startsWith(d))) continue;

    if (name !== 'index.ts') {
      const prev = seen.get(name);
      if (prev) errors.push(`${rel}: nama sama dengan ${prev} di paket yang sama`);
      else seen.set(name, rel);
    }

    const ext = name.endsWith('.tsx') ? '.tsx' : '.ts';
    const parts = name.slice(0, -ext.length).split('.');
    const stem = parts[0] ?? '';
    if (!KEBAB.test(stem.replace(/^_/, ''))) errors.push(`${rel}: nama harus kebab-case`);

    // Tes mengikuti file yang dites (app.test.ts → app.ts).
    const subject = name.replace(/\.test\.(tsx?)$/, '.$1');
    const free =
      FREE_FILES.has(subject) ||
      name.startsWith('_') ||
      dirs.some((d) => FREE_DIRS.has(d) || (FREE_DIRS_PER_PACKAGE[kind] ?? []).includes(d)) ||
      (FREE_PER_PACKAGE[kind] ?? []).includes(subject);
    if (free) continue;

    const roles = parts.slice(1);
    if (roles.at(-1) === 'test') roles.pop();
    const role = roles.join('.');
    if (roles.length !== 1 || !allowed.includes(role)) {
      errors.push(
        `${rel}: akhiran ".${role || '(kosong)'}" tidak sah untuk ${pkg.group}/${pkg.name} ` +
          `(pilihan: ${allowed.map((s) => `.${s}${ROLE_EXT[s] ?? '.ts'}`).join(', ') || '— (lihat pengecualian)'})`,
      );
    } else if (ext !== (ROLE_EXT[role] ?? '.ts')) {
      errors.push(`${rel}: peran .${role} harus berekstensi ${ROLE_EXT[role] ?? '.ts'}`);
    }
  }
}

if (errors.length) {
  console.error(`Konvensi nama file dilanggar (${errors.length}):`);
  for (const e of errors) console.error(`  ✖ ${e}`);
  process.exit(1);
}
console.log('✔ nama file sesuai konvensi');
