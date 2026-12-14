import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { maskPhone } from '@recap/core';
import { z } from 'zod';
import { json, type ToolContext } from '../shared/tool-context';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'format YYYY-MM-DD');

/** Rekap kehadiran (izin recap:own/all). */
export function registerRecapTools(server: McpServer, { services, viewer, audit }: ToolContext) {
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
      const counts = await services.recap.recap.counts(viewer, filter);
      // Nomor lengkap hanya untuk UI; ke LLM/MCP selalu tersamar.
      const detail = a.detail
        ? (await services.recap.recap.details(viewer, filter)).map(({ phone, ...r }) => ({
            ...r,
            phoneMasked: phone.startsWith('+') ? maskPhone(phone) : phone,
          }))
        : undefined;
      return json({ schema: 'recap.v1', filter, counts, detail });
    },
  );
}
