import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  sourcemap: true,
  clean: true,
  // Paket internal (@recap/*) berupa source TS → ikut di-bundle.
  noExternal: [/^@recap\//],
  // Dependensi transitif @recap/* (pino, pg, …) ikut di-bundle dan sebagian masih CJS yang
  // memanggil require() modul bawaan Node. Di bundle ESM `require` tidak ada → sediakan.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
});
