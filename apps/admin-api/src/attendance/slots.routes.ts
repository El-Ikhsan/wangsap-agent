import { createRoute, z } from '@hono/zod-openapi';
import type { AppDeps } from '../http/context.types';
import { DateParam, errors, iso, json, jsonBody, newRouter, secured } from '../http/router';

const Slot = z
  .object({
    id: z.string(),
    position_code: z.string(),
    starts_at: z.string().openapi({ format: 'date-time' }),
    location: z.string().nullable(),
  })
  .openapi('Slot');

const CreateSlot = z
  .object({
    position_code: z.string().min(1).max(20),
    starts_at: z.iso
      .datetime({ offset: true, message: 'ISO 8601 dengan zona, mis. 2026-12-01T09:00:00+07:00' })
      .openapi({ example: '2026-12-01T09:00:00+07:00' }),
    location: z.string().max(300).optional(),
  })
  .openapi('CreateSlot');

export const slotRoutes = (deps: AppDeps) =>
  newRouter()
    .openapi(
      createRoute({
        method: 'get',
        path: '/',
        tags: ['slots'],
        summary: 'Daftar slot interview (invite:own/all)',
        security: secured,
        request: {
          query: z
            .object({ date_from: DateParam, date_to: DateParam })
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
        });
        return c.json(
          {
            items: rows.map((r) => ({
              id: r.id,
              position_code: r.positionCode,
              starts_at: iso(r.startsAt),
              location: r.location,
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
          },
        );
        return c.json({ id: slot.id }, 201);
      },
    );
