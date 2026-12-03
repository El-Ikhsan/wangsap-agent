import { createRoute, z } from '@hono/zod-openapi';
import { type ChatMessage, INBOX_FILTERS, MESSAGE_TYPES } from '@recap/core';
import type { InboxItem } from '@recap/services';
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

const Sender = z.enum(['candidate', 'assistant', 'recruiter']);

const InboxItemSchema = z
  .object({
    conversation_id: z.string(),
    bot_id: z.string(),
    bot_name: z.string(),
    contact_name: z.string().nullable(),
    phone_masked: z.string().openapi({ example: '+62857****0001' }),
    last_message: z
      .object({
        text: z.string().nullable(),
        type: z.enum(MESSAGE_TYPES),
        from: Sender,
        at: z.string(),
      })
      .nullable(),
    last_inbound_at: z.string().nullable(),
    last_outbound_at: z.string().nullable(),
    unread: z.number().int(),
    escalation: z.object({ since: z.string(), reason: z.string().nullable() }).nullable(),
    needs_review: z.boolean(),
    no_response: z.boolean().openapi({ description: 'Pesan kita belum dibalas ≥ 24 jam' }),
  })
  .openapi('InboxItem');

const ChatMessageSchema = z
  .object({
    id: z.string(),
    from: Sender,
    type: z.enum(MESSAGE_TYPES),
    text: z.string().nullable(),
    at: z.string(),
    status: z.string().nullable(),
  })
  .openapi('ChatMessage');

const InvitationSchema = z.object({
  invitation_id: z.string(),
  position_code: z.string(),
  position_title: z.string().nullable(),
  starts_at: z.string(),
  location: z.string().nullable(),
  rsvp_status: z.string(),
  needs_review: z.boolean(),
});

const itemToApi = (r: InboxItem): z.infer<typeof InboxItemSchema> => ({
  conversation_id: r.conversationId,
  bot_id: r.botId,
  bot_name: r.botName,
  contact_name: r.contactName,
  phone_masked: r.phoneMasked,
  last_message: r.lastMessage ? { ...r.lastMessage, at: iso(r.lastMessage.at) } : null,
  last_inbound_at: r.lastInboundAt ? iso(r.lastInboundAt) : null,
  last_outbound_at: r.lastOutboundAt ? iso(r.lastOutboundAt) : null,
  unread: r.unread,
  escalation: r.escalation ? { since: iso(r.escalation.since), reason: r.escalation.reason } : null,
  needs_review: r.needsReview,
  no_response: r.noResponse,
});

const msgToApi = (m: ChatMessage): z.infer<typeof ChatMessageSchema> => ({
  ...m,
  at: iso(m.at),
});

const IdParam = z.object({ id: UuidParam });
const base = { tags: ['conversations'], security: secured };
const err = { 400: errors[400], 401: errors[401], 403: errors[403], 404: errors[404] };

/** Kotak masuk recruiter (halaman Percakapan). Izin review:own/all, dicek di service. */
export const conversationRoutes = (deps: AppDeps) => {
  const svc = deps.services.messaging.inbox;
  return newRouter()
    .openapi(
      createRoute({
        ...base,
        method: 'get',
        path: '/',
        summary: 'Daftar percakapan (perlu tindakan dulu)',
        request: {
          query: z.object({
            filter: z.enum(INBOX_FILTERS).default('all'),
            limit: z.coerce.number().int().min(1).max(200).default(100),
          }),
        },
        responses: {
          200: json(z.object({ items: z.array(InboxItemSchema) }).openapi('InboxList'), 'Daftar'),
          ...err,
        },
      }),
      async (c) => {
        const q = c.req.valid('query');
        const rows = await svc.list(c.get('session').viewer, q.filter, q.limit);
        return c.json({ items: rows.map(itemToApi) }, 200);
      },
    )
    .openapi(
      createRoute({
        ...base,
        method: 'get',
        path: '/summary',
        summary: 'Jumlah untuk badge menu',
        responses: {
          200: json(
            z
              .object({ attention: z.number().int(), no_response: z.number().int() })
              .openapi('InboxSummary'),
            'Ringkasan',
          ),
          ...err,
        },
      }),
      async (c) => {
        const s = await svc.summary(c.get('session').viewer);
        return c.json({ attention: s.attention, no_response: s.noResponse }, 200);
      },
    )
    .openapi(
      createRoute({
        ...base,
        method: 'get',
        path: '/{id}',
        summary: 'Isi percakapan + undangan kandidat',
        request: { params: IdParam },
        responses: {
          200: json(
            z
              .object({
                conversation: InboxItemSchema,
                messages: z.array(ChatMessageSchema),
                invitations: z.array(InvitationSchema),
              })
              .openapi('ConversationDetail'),
            'Percakapan',
          ),
          ...err,
        },
      }),
      async (c) => {
        const d = await svc.detail(c.get('session').viewer, c.req.valid('param').id);
        return c.json(
          {
            conversation: itemToApi(d.row),
            messages: d.messages.map(msgToApi),
            invitations: d.invitations.map((i) => ({
              invitation_id: i.invitationId,
              position_code: i.positionCode,
              position_title: i.positionTitle,
              starts_at: iso(i.startsAt),
              location: i.location,
              rsvp_status: i.rsvpStatus,
              needs_review: i.needsReview,
            })),
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        ...base,
        method: 'post',
        path: '/{id}/reply',
        summary: 'Balas kandidat dari nomor bot (lewat outbox)',
        request: {
          params: IdParam,
          body: jsonBody(
            z
              .object({
                text: z.string().trim().min(1, 'pesan kosong').max(2000),
                client_id: UuidParam.openapi({ description: 'Kunci idempotensi dari UI' }),
              })
              .openapi('ReplyBody'),
          ),
        },
        responses: { 200: json(OkSchema, 'Masuk antrean kirim'), ...err },
      }),
      async (c) => {
        const body = c.req.valid('json');
        await svc.reply(
          c.get('session').viewer,
          c.req.valid('param').id,
          body.text,
          body.client_id,
        );
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        ...base,
        method: 'post',
        path: '/{id}/resolve',
        summary: 'Tandai eskalasi selesai',
        request: { params: IdParam },
        responses: { 200: json(OkSchema, 'Selesai'), ...err },
      }),
      async (c) => {
        await svc.resolve(c.get('session').viewer, c.req.valid('param').id);
        return c.json({ ok: true as const }, 200);
      },
    );
};
