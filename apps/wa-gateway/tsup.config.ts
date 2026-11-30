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
});
