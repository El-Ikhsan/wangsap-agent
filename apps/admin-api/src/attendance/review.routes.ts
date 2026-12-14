import { createRoute, z } from '@hono/zod-openapi';
import { RSVP_STATUSES } from '@recap/core';
import type { AppDeps } from '../http/context.types';
import {
  errors,
  iso,
  json,
  jsonBody,
  newRouter,
  OkSchema,
  secured,
  UuidParam,
} from '../http/router';

const ReviewItem = z.object({
  invitation_id: z.string(),
  conversation_id: z.string().nullable(),
  position_code: z.string(),
  starts_at: z.string().openapi({ format: 'date-time' }),
  rsvp_status: z.string(),
  last_message: z.string().nullable(),
  contact_name: z.string().nullable(),
  phone_masked: z.string().openapi({ example: '+62857****0001' }),
});

const Decision = z
  .object({
    to: z.enum(RSVP_STATUSES),
    reason: z.string().max(500).optional(),
  })
  .openapi('ReviewDecision');

export const reviewRoutes = (deps: AppDeps) =>
  newRouter()
    .openapi(
      createRoute({
        method: 'get',
        path: '/',
        tags: ['review'],
        summary: 'Balasan yang perlu dicek manual (review:own/all)',
        security: secured,
        request: {
          query: z.object({ limit: z.coerce.number().int().min(1).max(100).default(20) }),
        },
        responses: {
          200: json(z.object({ items: z.array(ReviewItem) }).openapi('ReviewList'), 'Daftar'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const rows = await deps.services.attendance.review.reviewQueue(
          c.get('session').viewer,
          c.req.valid('query').limit,
        );
        return c.json(
          {
            items: rows.map((r) => ({
              invitation_id: r.invitation_id,
              conversation_id: r.conversation_id,
              position_code: r.position_code,
              starts_at: iso(new Date(r.starts_at)),
              rsvp_status: r.rsvp_status,
              last_message: r.last_message,
              contact_name: r.contact_name,
              phone_masked: r.phone_masked,
            })),
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/{invitationId}/decision',
        tags: ['review'],
        summary: 'Putuskan status RSVP (lewat state machine)',
        security: secured,
        request: {
          params: z.object({ invitationId: UuidParam }),
          body: jsonBody(Decision),
        },
        responses: {
          200: json(OkSchema, 'Status diubah'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          404: errors[404],
          409: errors[409],
        },
      }),
      async (c) => {
        const { invitationId } = c.req.valid('param');
        const body = c.req.valid('json');
        await deps.services.attendance.invitations.setRsvp(c.get('session').viewer, {
          invitationId,
          to: body.to,
          ...(body.reason ? { reason: body.reason } : {}),
        });
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/{invitationId}/keep',
        tags: ['review'],
        summary: 'Status RSVP sudah benar — selesaikan review tanpa mengubah status',
        security: secured,
        request: { params: z.object({ invitationId: UuidParam }) },
        responses: {
          200: json(OkSchema, 'Review selesai'),
          401: errors[401],
          403: errors[403],
          404: errors[404],
        },
      }),
      async (c) => {
        await deps.services.attendance.invitations.keepRsvp(
          c.get('session').viewer,
          c.req.valid('param').invitationId,
        );
        return c.json({ ok: true as const }, 200);
      },
    );
