import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { hasScope, ownerScope, RecapService, type Viewer } from '@recap/core';
import type { Repositories } from '@recap/db';
import { z } from 'zod';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'format YYYY-MM-DD');

const json = (data: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
});

/**
 * Tool read-only. Scope data SELALU dari viewer (token) lewat ownerScope(), bukan dari parameter.
 * Tool hanya didaftarkan bila viewer punya izin untuk sumber datanya.
 * Tidak ada operasi tulis di sini (migrasi nomor, ubah status) — lihat apps/admin.
 */
export function registerTools(
  server: McpServer,
  deps: { repos: Pick<Repositories, 'recap' | 'ops' | 'recruiters'>; viewer: Viewer },
) {
  const { repos, viewer } = deps;
  const recap = new RecapService(repos.recap);
  const audit = (action: string, params: unknown) =>
    repos.recruiters.audit({ recruiterId: viewer.recruiterId, source: 'mcp', action, params });

  if (hasScope(viewer, 'recap')) {
    server.registerTool(
      'recap_attendance',
      {
        title: 'Rekap kehadiran interview',
        description:
          'Jumlah kandidat per tanggal, posisi, status konfirmasi, dan kehadiran. detail=true untuk daftar nama.',
        inputSchema: {
          date_from: date,
          date_to: date,
          position: z.string().optional(),
          bot_id: z.string().uuid().optional(),
          detail: z.boolean().default(false),
        },
      },
      async (a) => {
        await audit('recap_attendance', a);
        const filter = {
          dateFrom: a.date_from,
          dateTo: a.date_to,
          ...(a.position ? { positionCode: a.position } : {}),
          ...(a.bot_id ? { botId: a.bot_id } : {}),
        };
        const counts = await recap.counts(viewer, filter);
        const detail = a.detail ? await recap.details(viewer, filter) : undefined;
        return json({ schema: 'recap.v1', filter, counts, detail });
      },
    );
  }

  if (hasScope(viewer, 'review')) {
    server.registerTool(
      'list_needs_review',
      {
        title: 'Balasan yang perlu dicek manual',
        description: 'Undangan yang ditandai needs_review beserta pesan terakhir kandidat.',
        inputSchema: { limit: z.number().int().min(1).max(100).default(20) },
      },
      async ({ limit }) => {
        await audit('list_needs_review', { limit });
        return json({
          schema: 'needs_review.v1',
          items: await repos.ops.needsReview(ownerScope(viewer, 'review'), limit),
        });
      },
    );
  }

  if (hasScope(viewer, 'health')) {
    server.registerTool(
      'get_bot_health',
      {
        title: 'Kesehatan nomor bot',
        description: 'Status koneksi tiap nomor, pesan masuk/keluar 24 jam, dan outbox gagal.',
        inputSchema: {},
      },
      async () => {
        await audit('get_bot_health', {});
        return json({
          schema: 'bot_health.v1',
          bots: await repos.ops.botHealth(ownerScope(viewer, 'health')),
        });
      },
    );
  }
}
