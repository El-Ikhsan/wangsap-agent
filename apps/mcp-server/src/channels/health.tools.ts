import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { json, type ToolContext } from '../shared/tool-context';

/** Kesehatan nomor bot (izin health:own/all). */
export function registerHealthTools(server: McpServer, { services, viewer, audit }: ToolContext) {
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
        bots: await services.channels.channels.botHealth(viewer),
      });
    },
  );
}
