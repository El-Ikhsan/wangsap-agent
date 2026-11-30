import { createRoute, z } from '@hono/zod-openapi';
import type { AppDeps } from '../http/context.types';
import { errors, json, newRouter, secured } from '../http/router';

const Position = z.object({ code: z.string(), title: z.string() }).openapi('Position');

export const positionRoutes = (deps: AppDeps) =>
  newRouter().openapi(
    createRoute({
      method: 'get',
      path: '/',
      tags: ['slots'],
      summary: 'Daftar posisi (untuk yang bisa melihat rekap atau mengundang)',
      security: secured,
      responses: {
        200: json(z.object({ items: z.array(Position) }).openapi('PositionList'), 'Daftar posisi'),
        401: errors[401],
        403: errors[403],
      },
    }),
    async (c) => {
      const items = await deps.services.attendance.invitations.listPositions(
        c.get('session').viewer,
      );
      return c.json({ items }, 200);
    },
  );
