import { createRoute, z } from '@hono/zod-openapi';
import type { AppDeps } from '../http/context.types';
import { requirePermission } from '../http/require-permission.middleware';
import { errors, json, jsonBody, newRouter, secured } from '../http/router';

const Position = z.object({ code: z.string(), title: z.string() }).openapi('Position');

const PutPosition = z
  .object({
    code: z.string().trim().min(1, 'kode wajib diisi').max(20),
    title: z.string().trim().min(1, 'judul wajib diisi').max(120),
  })
  .openapi('PutPosition');

export const positionRoutes = (deps: AppDeps) =>
  newRouter()
    .openapi(
      createRoute({
        method: 'get',
        path: '/',
        tags: ['slots'],
        summary: 'Daftar posisi (untuk yang bisa melihat rekap atau mengundang)',
        security: secured,
        responses: {
          200: json(
            z.object({ items: z.array(Position) }).openapi('PositionList'),
            'Daftar posisi',
          ),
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
    )
    .openapi(
      createRoute({
        method: 'put',
        path: '/',
        tags: ['slots'],
        summary: 'Tambah posisi atau ubah judulnya (settings:manage)',
        security: secured,
        middleware: [requirePermission('settings:manage')] as const,
        request: { body: jsonBody(PutPosition) },
        responses: {
          200: json(Position, 'Posisi disimpan'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const p = await deps.services.attendance.invitations.upsertPosition(
          c.get('session').viewer,
          c.req.valid('json'),
        );
        return c.json(p, 200);
      },
    );
