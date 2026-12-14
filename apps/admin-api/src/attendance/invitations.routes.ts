import { createRoute, z } from '@hono/zod-openapi';
import { ATTENDANCE_STATUSES } from '@recap/core';
import type { AppDeps } from '../http/context.types';
import { errors, json, jsonBody, newRouter, OkSchema, secured, UuidParam } from '../http/router';

const CreateInvitation = z
  .object({
    bot_id: UuidParam,
    slot_id: UuidParam,
    phone: z.string().min(6).max(25).openapi({ example: '085712345678' }),
    name: z.string().max(100).optional(),
  })
  .openapi('CreateInvitation');

const BatchInvitation = z
  .object({
    bot_id: UuidParam,
    slot_id: UuidParam,
    recipients: z
      .array(
        z.object({
          phone: z.string().min(1).max(25).openapi({ example: '085712345678' }),
          name: z.string().max(100).optional(),
        }),
      )
      .min(1)
      .max(100),
  })
  .openapi('BatchInvitation');

const BatchResult = z
  .object({
    items: z.array(
      z.object({
        phone: z.string().openapi({ description: 'E.164 bila valid; teks asli bila tidak' }),
        status: z.enum(['invited', 'already_invited', 'invalid', 'failed']),
        replaced: z.number().int().optional().openapi({
          description: 'Undangan lama nomor ini yang ditutup (rescheduled) karena diundang lagi',
        }),
      }),
    ),
  })
  .openapi('BatchInvitationResult');

const Reschedule = z
  .object({
    slot_id: UuidParam.optional().openapi({ description: 'Slot tujuan yang sudah ada' }),
    starts_at: z.iso
      .datetime({ offset: true, message: 'ISO 8601 dengan zona, mis. 2026-12-01T09:00:00+07:00' })
      .optional()
      .openapi({
        example: '2026-12-01T09:00:00+07:00',
        description: 'Jadwal baru → slot baru (teks undangan dari slot lama)',
      }),
    position: z.string().min(1).max(20).optional().openapi({
      description: 'Lowongan untuk jadwal baru (starts_at); bawaan lowongan undangan lama',
    }),
  })
  .refine((b) => !b.slot_id !== !b.starts_at, { message: 'isi salah satu: slot_id atau starts_at' })
  .openapi('Reschedule');

export const invitationRoutes = (deps: AppDeps) =>
  newRouter()
    .openapi(
      createRoute({
        method: 'post',
        path: '/batch',
        tags: ['invitations'],
        summary: 'Undang banyak nomor sekaligus ke satu slot (maks. 100)',
        description:
          'Tiap nomor diproses sendiri; nomor tidak valid / sudah diundang dilewati dan dilaporkan per nomor.',
        security: secured,
        request: { body: jsonBody(BatchInvitation) },
        responses: {
          200: json(BatchResult, 'Hasil per nomor'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          404: errors[404],
        },
      }),
      async (c) => {
        const b = c.req.valid('json');
        const items = await deps.services.attendance.invitations.inviteMany(
          c.get('session').viewer,
          {
            botId: b.bot_id,
            slotId: b.slot_id,
            recipients: b.recipients.map((r) => ({
              phone: r.phone,
              ...(r.name ? { name: r.name } : {}),
            })),
          },
        );
        return c.json({ items }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/',
        tags: ['invitations'],
        summary: 'Undang kandidat lewat bot (invite:own hanya bot sendiri)',
        description:
          'Pesan undangan diantrekan ke outbox dalam transaksi yang sama. Undangan lama nomor ini yang masih terbuka (bukan penolakan, kehadiran belum dicatat) ditutup sebagai "rescheduled".',
        security: secured,
        request: { body: jsonBody(CreateInvitation) },
        responses: {
          201: json(
            z.object({ invitation_id: z.string(), replaced: z.number().int() }),
            'Undangan dibuat',
          ),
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
        return c.json({ invitation_id: res.invitationId, replaced: res.replaced }, 201);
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
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/{id}/reschedule',
        tags: ['invitations'],
        summary:
          'Jadwalkan ulang / pindah lowongan: undang ke slot lain & kirim undangan baru (invite:own/all)',
        description:
          'Undangan lama berstatus "rescheduled"; undangan baru (status invited) dikirim lewat outbox.',
        security: secured,
        request: { params: z.object({ id: UuidParam }), body: jsonBody(Reschedule) },
        responses: {
          201: json(
            z.object({ invitation_id: z.string(), slot_id: z.string() }).openapi('Rescheduled'),
            'Undangan baru dibuat',
          ),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          404: errors[404],
        },
      }),
      async (c) => {
        const b = c.req.valid('json');
        const res = await deps.services.attendance.invitations.reschedule(c.get('session').viewer, {
          invitationId: c.req.valid('param').id,
          ...(b.slot_id ? { slotId: b.slot_id } : {}),
          ...(b.starts_at ? { at: b.starts_at } : {}),
          ...(b.position ? { position: b.position } : {}),
        });
        return c.json({ invitation_id: res.invitationId, slot_id: res.slotId }, 201);
      },
    );
