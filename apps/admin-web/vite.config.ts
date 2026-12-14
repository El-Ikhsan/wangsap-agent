import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * Dev: port 5173, /api diteruskan ke admin-api (same-origin → cookie & CSRF Origin tetap berlaku).
 * Production: hasil `vite build` disajikan Caddy (lihat infra/).
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: 'http://localhost:3200', changeOrigin: false } },
  },
  preview: { port: 5173 },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rolldownOptions: {
      output: {
        // Vendor dipisah agar cache browser bertahan antar-deploy (aset bernama hash, cache panjang).
        codeSplitting: {
          groups: [
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 30,
            },
            { name: 'router', test: /node_modules[\\/]react-router[\\/]/, priority: 20 },
            {
              name: 'ui',
              test: /node_modules[\\/](radix-ui|@radix-ui|sonner|lucide-react)[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/testing/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    // Tes halaman (klik popup, banyak render) bisa >5 dtk saat CPU sibuk (mis. dev server jalan).
    testTimeout: 15_000,
  },
});
