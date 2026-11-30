import { createRoute, z } from '@hono/zod-openapi';
import { errors, json, jsonBody, newRouter, OkSchema, secured, UuidParam } from '../router';
import type { AppDeps } from '../types';

/** Kehadiran hanya diisi recruiter (lihat CLAUDE.md). */
const ATTENDANCE_STATUSES = ['attended', 'no_show'] as const;

const CreateInvitation = z
  .object({
    bot_id: UuidParam,
    slot_id: UuidParam,
    phone: z.string().min(6).max(25).openapi({ example: '085712345678' }),
    name: z.string().max(100).optional(),
  })
  .openapi('CreateInvitation');

export const invitationRoutes = (deps: AppDeps) =>
  newRouter()
    .openapi(
      createRoute({
        method: 'post',
        path: '/',
        tags: ['invitations'],
        summary: 'Undang kandidat lewat bot (invite:own hanya bot sendiri)',
        description: 'Pesan undangan diantrekan ke outbox dalam transaksi yang sama.',
        security: secured,
        request: { body: jsonBody(CreateInvitation) },
        responses: {
          201: json(z.object({ invitation_id: z.string() }), 'Undangan dibuat'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          404: errors[404],
          409: errors[409],
        },
      }),
      async (c) => {
        const b = c.req.valid('json');
        const res = await deps.services.attendance.invitations.invite(c.get('session').viewer, {
          botId: b.bot_id,
          slotId: b.slot_id,
          phone: b.phone,
          ...(b.name ? { name: b.name } : {}),
        });
        return c.json({ invitation_id: res.invitationId }, 201);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/{id}/attendance',
        tags: ['invitations'],
        summary: 'Catat kehadiran (attendance:own/all), saat/sesudah jadwal',
        security: secured,
        request: {
          params: z.object({ id: UuidParam }),
          body: jsonBody(z.object({ status: z.enum(ATTENDANCE_STATUSES) }).openapi('Attendance')),
        },
        responses: {
          200: json(OkSchema, 'Kehadiran dicatat'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          404: errors[404],
        },
      }),
      async (c) => {
        await deps.services.attendance.invitations.markAttendance(c.get('session').viewer, {
          invitationId: c.req.valid('param').id,
          status: c.req.valid('json').status,
        });
        return c.json({ ok: true as const }, 200);
      },
    );
