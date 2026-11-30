/**
 * Tulis ulang docs/STRUKTUR.md: pohon semua file yang dilacak git (tanpa node_modules/dist).
 * Jalankan: `bun run docs:tree` (Node via tsx), sesudah `git add` file baru.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const OUT = 'docs/STRUKTUR.md';

const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
  .split('\0')
  .filter((f) => f && !/(^|\/)(node_modules|dist)\//.test(f));
if (!files.includes(OUT)) files.push(OUT);

type Dir = Map<string, Dir | null>;
const tree: Dir = new Map();
for (const f of files) {
  const parts = f.split('/');
  let node = tree;
  for (const [i, part] of parts.entries()) {
    if (i === parts.length - 1) node.set(part, null);
    else {
      let next = node.get(part);
      if (!next) {
        next = new Map();
        node.set(part, next);
      }
      node = next;
    }
  }
}

/** Folder dulu, lalu file; masing-masing urut abjad. */
const sorted = (d: Dir) =>
  [...d.entries()].sort(([a, x], [b, y]) =>
    (x === null) === (y === null) ? a.localeCompare(b, 'en') : x === null ? 1 : -1,
  );

const lines: string[] = [];
const render = (d: Dir, prefix: string) => {
  const entries = sorted(d);
  for (const [i, [name, child]] of entries.entries()) {
    const last = i === entries.length - 1;
    lines.push(`${prefix}${last ? '└── ' : '├── '}${name}${child ? '/' : ''}`);
    if (child) render(child, prefix + (last ? '    ' : '│   '));
  }
};
render(tree, '');

const md = [
  '# Struktur File — recruiter-recap',
  '',
  'Semua file yang dilacak git (tanpa `node_modules/`, `dist/`, `.env`).',
  'Dibuat otomatis dengan `bun run docs:tree` — jangan diedit manual.',
  'Konvensi modul & nama file: lihat `CLAUDE.md` dan `docs/tasks/revisi-02-struktur.md`.',
  '',
  '```text',
  'recruiter-recap/',
  ...lines,
  '```',
  '',
].join('\n');

writeFileSync(join(ROOT, OUT), md);
console.log(`${OUT} ditulis (${files.length} file).`);
