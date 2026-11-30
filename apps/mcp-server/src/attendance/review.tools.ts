import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { json, type ToolContext } from '../shared/tool-context';

/** Antrean needs_review (izin review:own/all). */
export function registerReviewTools(server: McpServer, { services, viewer, audit }: ToolContext) {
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
        items: await services.attendance.review.listNeedsReview(viewer, limit),
      });
    },
  );
}
