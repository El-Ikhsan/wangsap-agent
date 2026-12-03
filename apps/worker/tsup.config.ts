import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/bin/migrate.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  sourcemap: true,
  clean: true,
  noExternal: [/^@recap\//],
  // Paket native (memuat binary .node) tidak boleh di-bundle → dimuat dari node_modules saat runtime.
  // Karena linker bun `isolated`, paket ini wajib tercantum di dependencies worker sendiri.
  external: ['onnxruntime-node'],
  // Dependensi transitif @recap/* (pino, pg, …) ikut di-bundle dan sebagian masih CJS yang
  // memanggil require() modul bawaan Node. Di bundle ESM `require` tidak ada → sediakan.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
});
