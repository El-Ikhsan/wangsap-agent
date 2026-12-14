import { createRoute, z } from '@hono/zod-openapi';
import { RSVP_STATUSES, type SlotRow } from '@recap/core';
import type { AppDeps } from '../http/context.types';
import {
  DateParam,
  errors,
  iso,
  json,
  jsonBody,
  newRouter,
  secured,
  UuidParam,
} from '../http/router';

const SlotBase = z.object({
  id: z.string(),
  position_code: z.string(),
  starts_at: z.string().openapi({ format: 'date-time' }),
  location: z.string().nullable(),
  invitation_text: z.string().nullable(),
});

const InvitationCounts = z
  .object(
    Object.fromEntries(RSVP_STATUSES.map((s) => [s, z.number().int()])) as Record<
      (typeof RSVP_STATUSES)[number],
      z.ZodNumber
    >,
  )
  .openapi('InvitationCounts', {
    description: 'Jumlah undangan per status RSVP (hanya bot dalam scope invite viewer)',
  });

const Slot = SlotBase.extend({ invitation_counts: InvitationCounts }).openapi('Slot');

const SlotInvitation = z
  .object({
    invitation_id: z.string(),
    bot_id: z.string(),
    bot_name: z.string(),
    contact_name: z.string().nullable(),
    phone_masked: z.string(),
    rsvp_status: z.enum(RSVP_STATUSES),
    attendance_status: z.string().nullable(),
    needs_review: z.boolean(),
  })
  .openapi('SlotInvitation');

const slotJson = (r: SlotRow) => ({
  id: r.id,
  position_code: r.positionCode,
  starts_at: iso(r.startsAt),
  location: r.location,
  invitation_text: r.invitationText,
});

const CreateSlot = z
  .object({
    position_code: z.string().min(1).max(20),
    starts_at: z.iso
      .datetime({ offset: true, message: 'ISO 8601 dengan zona, mis. 2026-12-01T09:00:00+07:00' })
      .openapi({ example: '2026-12-01T09:00:00+07:00' }),
    location: z.string().max(300).optional(),
    invitation_text: z.string().max(4000).optional().openapi({
      description:
        'Teks undangan WhatsApp slot ini; isian {{posisi}}, {{hari_tanggal}}, {{jam}}, {{nama}} diganti saat kirim.',
    }),
  })
  .openapi('CreateSlot');

export const slotRoutes = (deps: AppDeps) =>
  newRouter()
    .openapi(
      createRoute({
        method: 'get',
        path: '/invitation-template',
        tags: ['slots'],
        summary: 'Template undangan bawaan untuk kolom "Pesan undangan" (invite:own/all)',
        security: secured,
        responses: {
          200: json(z.object({ template: z.string() }), 'Template undangan'),
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const template = await deps.services.attendance.invitations.invitationTemplate(
          c.get('session').viewer,
        );
        return c.json({ template }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/',
        tags: ['slots'],
        summary: 'Daftar slot interview (invite:own/all)',
        security: secured,
        request: {
          query: z
            .object({
              date_from: DateParam,
              date_to: DateParam,
              position: z.string().max(20).optional(),
            })
            .refine((q) => q.date_from <= q.date_to, {
              message: 'date_from harus <= date_to',
              path: ['date_to'],
            }),
        },
        responses: {
          200: json(z.object({ items: z.array(Slot) }).openapi('SlotList'), 'Daftar slot'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const q = c.req.valid('query');
        const rows = await deps.services.attendance.invitations.listSlots(c.get('session').viewer, {
          dateFrom: q.date_from,
          dateTo: q.date_to,
          ...(q.position ? { positionCode: q.position } : {}),
        });
        return c.json(
          { items: rows.map((r) => ({ ...slotJson(r), invitation_counts: r.counts })) },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/{id}/invitations',
        tags: ['slots'],
        summary: 'Detail slot + undangannya (invite:own hanya bot sendiri, nomor tersamar)',
        security: secured,
        request: { params: z.object({ id: UuidParam }) },
        responses: {
          200: json(
            z
              .object({ slot: SlotBase.openapi('SlotInfo'), items: z.array(SlotInvitation) })
              .openapi('SlotInvitations'),
            'Slot & undangan',
          ),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          404: errors[404],
        },
      }),
      async (c) => {
        const res = await deps.services.attendance.invitations.slotInvitations(
          c.get('session').viewer,
          c.req.valid('param').id,
        );
        return c.json(
          {
            slot: slotJson(res.slot),
            items: res.invitations.map((i) => ({
              invitation_id: i.invitationId,
              bot_id: i.botId,
              bot_name: i.botName,
              contact_name: i.contactName,
              phone_masked: i.phoneMasked,
              rsvp_status: i.rsvpStatus,
              attendance_status: i.attendanceStatus,
              needs_review: i.needsReview,
            })),
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/',
        tags: ['slots'],
        summary: 'Buat slot interview (invite:own/all)',
        security: secured,
        request: { body: jsonBody(CreateSlot) },
        responses: {
          201: json(z.object({ id: z.string() }), 'Slot dibuat'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const b = c.req.valid('json');
        const slot = await deps.services.attendance.invitations.createSlot(
          c.get('session').viewer,
          {
            position: b.position_code,
            at: b.starts_at,
            ...(b.location ? { location: b.location } : {}),
            ...(b.invitation_text ? { invitationText: b.invitation_text } : {}),
          },
        );
        return c.json({ id: slot.id }, 201);
      },
    );
