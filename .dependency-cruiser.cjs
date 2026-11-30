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
      to: { path: '^apps/admin-api/src/app\\.ts$', dependencyTypesNot: ['type-only'] },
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
      name: 'services-is-upper-layer',
      comment:
        'packages/services (use case bersama CLI/MCP/API) berada DI ATAS core & db; ' +
        'core dan db tidak boleh mengimpornya.',
      severity: 'error',
      from: { path: '^packages/(core|db)/' },
      to: { path: '^(packages/services/|@recap/services(/|$))' },
    },
    {
      name: 'services-use-repositories-only',
      comment: 'Services mengakses database hanya lewat repository @recap/db, bukan driver/ORM.',
      severity: 'error',
      from: { path: '^packages/services/' },
      to: { path: '(^|node_modules/)(drizzle-orm|drizzle-kit|pg)(/|$)' },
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
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.base.json' },
  },
};
