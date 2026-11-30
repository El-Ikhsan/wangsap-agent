/**
 * Aturan arsitektur (dicek di CI dengan `bun run arch`).
 * Inti: packages/core murni — tidak boleh bergantung pada framework, DB, atau apps.
 */
module.exports = {
  forbidden: [
    {
      name: 'core-is-pure',
      comment: 'core hanya boleh mengimpor dirinya sendiri dan modul bawaan Node.',
      severity: 'error',
      from: { path: '^packages/core/' },
      to: { pathNot: ['^packages/core/', '^node:'], dependencyTypesNot: ['core'] },
    },
    {
      name: 'packages-do-not-import-apps',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'apps-are-isolated',
      comment: 'Satu app tidak boleh mengimpor app lain; logika bersama taruh di packages/.',
      severity: 'error',
      from: { path: '^apps/([^/]+)/', pathNot: '^apps/admin-web/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' },
    },
    {
      name: 'admin-web-is-isolated',
      comment:
        'admin-web hanya boleh menyentuh apps/admin-api/src/app.ts (untuk tipe Hono RPC), ' +
        'tidak boleh app lain.',
      severity: 'error',
      from: { path: '^apps/admin-web/' },
      to: { path: '^apps/', pathNot: ['^apps/admin-web/', '^apps/admin-api/src/app\\.ts$'] },
    },
    {
      name: 'admin-web-imports-api-types-only',
      comment:
        'Dari admin-api, admin-web hanya boleh `import type { AppType }` — tanpa kode server.',
      severity: 'error',
      from: { path: '^apps/admin-web/' },
      to: {
        path: ['^apps/admin-api/src/app\\.ts$', '(^|node_modules/)@recap/admin-api(/|$)'],
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'admin-web-no-server-packages',
      comment:
        'admin-web (browser) hanya boleh @recap/core + tipe admin-api. ' +
        'Dilarang @recap/db, @recap/services, @recap/config, @recap/ai.',
      severity: 'error',
      from: { path: '^apps/admin-web/src/' },
      to: {
        path: [
          '^packages/(db|services|config|ai)/',
          '(^|node_modules/)@recap/(db|services|config|ai)(/|$)',
        ],
      },
    },
    {
      name: 'admin-web-no-node-builtins',
      comment:
        'Kode admin-web berjalan di browser: tanpa modul bawaan Node (node:*, fs, crypto, …).',
      severity: 'error',
      from: { path: '^apps/admin-web/src/' },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'apps-use-repositories-only',
      comment:
        'Apps mengakses database hanya lewat @recap/db (createRepositories). ' +
        'Query baru → tambahkan method di packages/db/src/repositories.',
      severity: 'error',
      from: { path: '^apps/' },
      to: { path: '(^|node_modules/)(drizzle-orm|drizzle-kit|pg)(/|$)' },
    },
    {
      name: 'services-not-imported-by-core-or-db',
      comment:
        'packages/services (use case bersama CLI/MCP/API/worker) berada DI ATAS core & db; ' +
        'core dan db tidak boleh mengimpornya.',
      severity: 'error',
      from: { path: '^packages/(core|db)/' },
      to: { path: '^(packages/services/|@recap/services(/|$))' },
    },
    {
      name: 'services-depend-on-core-ports',
      comment:
        'Services hanya bergantung pada port @recap/core — bukan @recap/db, driver, atau ORM. ' +
        'Implementasi port disuntik oleh composition root app.',
      severity: 'error',
      from: { path: '^packages/services/' },
      to: {
        path: ['^packages/db/', '(^|node_modules/)(@recap/db|drizzle-orm|drizzle-kit|pg)(/|$)'],
      },
    },
    {
      name: 'apps-db-only-in-composition-root',
      comment:
        'Di apps, hanya src/index.ts (composition root) dan src/bin/* yang boleh mengimpor @recap/db. ' +
        'File lain bergantung pada @recap/services atau port @recap/core.',
      severity: 'error',
      from: { path: '^apps/[^/]+/src/', pathNot: '^apps/[^/]+/src/(index\\.ts$|bin/)' },
      to: { path: ['^packages/db/', '(^|node_modules/)@recap/db(/|$)'] },
    },
    {
      name: 'core-modules-via-index',
      comment:
        'Antar-modul core hanya lewat index.ts modul tujuan (mis. ../shared, bukan ../shared/phone).',
      severity: 'error',
      from: { path: '^packages/core/src/([^/]+)/' },
      to: {
        path: '^packages/core/src/[^/]+/.+',
        pathNot: ['^packages/core/src/$1/', '^packages/core/src/[^/]+/index\\.ts$'],
      },
    },
    {
      name: 'classification-not-depends-on-attendance',
      comment: 'Arah dependensi: attendance → classification, bukan sebaliknya.',
      severity: 'error',
      from: { path: '^packages/core/src/classification/' },
      to: { path: '^packages/core/src/attendance/' },
    },
    {
      name: 'testing-only-in-tests',
      comment:
        'Port palsu (@recap/services/testing, src/testing/*) hanya untuk tes: boleh diimpor dari ' +
        '*.test.ts atau helper tes lain di src/testing/.',
      severity: 'error',
      from: { pathNot: ['\\.test\\.tsx?$', '/src/testing/'] },
      to: { path: ['/src/testing/', '(^|node_modules/)@recap/services/testing'] },
    },
    {
      name: 'schema-is-internal',
      comment: 'Skema Drizzle hanya dipakai di dalam packages/db.',
      severity: 'error',
      from: { pathNot: '^packages/db/' },
      to: { path: '^packages/db/src/schema/' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)dist/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: '.dependency-cruiser.tsconfig.json' },
    // Paket ESM-only (hono/*, @recap/*, react-router) hanya punya kondisi import/types di `exports`.
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'types', 'require', 'node', 'default'],
      extensions: ['.ts', '.tsx', '.d.ts', '.js', '.mjs', '.cjs', '.json'],
    },
  },
};
