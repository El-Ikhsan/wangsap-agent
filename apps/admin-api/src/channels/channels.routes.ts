import { createRoute, z } from '@hono/zod-openapi';
import { WA_STATUSES } from '@recap/core';
import type { AppDeps } from '../http/context.types';
import { requirePermission } from '../http/require-permission.middleware';
import { errors, json, jsonBody, newRouter, OkSchema, secured, UuidParam } from '../http/router';

const Health = z.object({
  bot: z.string(),
  status: z.string(),
  last_connected_at: z.string().nullable().openapi({ format: 'date-time' }),
  last_error: z.string().nullable(),
  in_24h: z.number().int(),
  out_24h: z.number().int(),
  outbox_failed: z.number().int(),
});

const Bot = z
  .object({
    id: z.string(),
    name: z.string(),
    owner_id: z.string(),
    owner_name: z.string(),
    phone_masked: z.string().nullable(),
    status: z.enum(WA_STATUSES).nullable(),
    last_connected_at: z.string().nullable().openapi({ format: 'date-time' }),
    last_error: z.string().nullable(),
    in_24h: z.number().int(),
    out_24h: z.number().int(),
    outbox_failed: z.number().int(),
  })
  .openapi('Bot');

const MoveNumber = z
  .object({
    phone: z.string().min(6).max(25),
    reason: z.enum(['banned', 'retired']).default('banned'),
  })
  .openapi('MoveNumber');

const CreateBot = z
  .object({
    name: z.string().trim().min(1, 'nama bot wajib diisi').max(80),
    owner_id: z.uuid('pilih pemilik bot'),
    phone: z.string().min(6, 'nomor terlalu pendek').max(25),
  })
  .openapi('CreateBot');

const LinkState = z
  .object({
    status: z.enum(WA_STATUSES),
    phone_masked: z.string(),
    qr: z.string().nullable().openapi({ description: 'Isi QR (teks) untuk dirender klien' }),
    qr_updated_at: z.string().nullable().openapi({ format: 'date-time' }),
    last_connected_at: z.string().nullable().openapi({ format: 'date-time' }),
    last_error: z.string().nullable(),
  })
  .openapi('BotLinkState');

const isoOrNull = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

export const channelRoutes = (deps: AppDeps) =>
  newRouter()
    .openapi(
      createRoute({
        method: 'get',
        path: '/',
        tags: ['channels'],
        summary: 'Daftar bot yang boleh dilihat (health:own/all), nomor tersamar',
        security: secured,
        responses: {
          200: json(z.object({ items: z.array(Bot) }).openapi('BotList'), 'Daftar bot'),
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const rows = await deps.services.channels.channels.listBots(c.get('session').viewer);
        return c.json(
          {
            items: rows.map((r) => ({
              id: r.id,
              name: r.name,
              owner_id: r.ownerId,
              owner_name: r.ownerName,
              phone_masked: r.phoneMasked,
              status: r.status,
              last_connected_at: isoOrNull(r.lastConnectedAt),
              last_error: r.lastError,
              in_24h: r.in24h,
              out_24h: r.out24h,
              outbox_failed: r.outboxFailed,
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
        tags: ['channels'],
        summary: 'Buat bot + nomor baru (channel:manage)',
        description: 'Nomor menunggu scan QR — ambil QR lewat GET /{botId}/link.',
        security: secured,
        middleware: [requirePermission('channel:manage')] as const,
        request: { body: jsonBody(CreateBot) },
        responses: {
          201: json(z.object({ bot_id: z.string() }), 'Bot dibuat'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          404: errors[404],
          409: errors[409],
        },
      }),
      async (c) => {
        const b = c.req.valid('json');
        const res = await deps.services.channels.channels.createBot(c.get('session').viewer, {
          name: b.name,
          ownerId: b.owner_id,
          phone: b.phone,
        });
        return c.json({ bot_id: res.botId }, 201);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/{botId}/link',
        tags: ['channels'],
        summary: 'Status penautan & QR (admin atau pemilik bot)',
        description: 'Dipoll tiap beberapa detik selama dialog "Hubungkan WhatsApp" terbuka.',
        security: secured,
        request: { params: z.object({ botId: UuidParam }) },
        responses: {
          200: json(z.object({ link: LinkState.nullable() }), 'Status penautan'),
          401: errors[401],
          403: errors[403],
          404: errors[404],
        },
      }),
      async (c) => {
        const s = await deps.services.channels.channels.linkState(
          c.get('session').viewer,
          c.req.valid('param').botId,
        );
        // QR = kredensial sementara: jangan disimpan cache browser/proxy.
        c.header('Cache-Control', 'no-store');
        return c.json(
          {
            link: s
              ? {
                  status: s.status,
                  phone_masked: s.phoneMasked,
                  qr: s.qr,
                  qr_updated_at: isoOrNull(s.qrUpdatedAt),
                  last_connected_at: isoOrNull(s.lastConnectedAt),
                  last_error: s.lastError,
                }
              : null,
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/{botId}/relink',
        tags: ['channels'],
        summary: 'Tautkan ulang nomor yang sama (channel:manage)',
        description: 'Sesi WhatsApp lama diputus; scan QR baru dari HP nomor tersebut.',
        security: secured,
        middleware: [requirePermission('channel:manage')] as const,
        request: { params: z.object({ botId: UuidParam }) },
        responses: {
          200: json(OkSchema, 'Menunggu scan QR'),
          401: errors[401],
          403: errors[403],
          404: errors[404],
          409: errors[409],
        },
      }),
      async (c) => {
        await deps.services.channels.channels.relinkBot(
          c.get('session').viewer,
          c.req.valid('param').botId,
        );
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/health',
        tags: ['channels'],
        summary: 'Kesehatan nomor bot (health:own/all)',
        security: secured,
        responses: {
          200: json(z.object({ items: z.array(Health) }).openapi('BotHealth'), 'Status'),
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const rows = await deps.services.channels.channels.botHealth(c.get('session').viewer);
        return c.json(
          {
            items: rows.map((r) => ({
              ...r,
              last_connected_at: isoOrNull(r.last_connected_at),
            })),
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/{botId}/move-number',
        tags: ['channels'],
        summary: 'Pindahkan bot ke nomor baru (channel:manage)',
        description: 'History tetap di bot yang sama; nomor lama ditandai banned/retired.',
        security: secured,
        middleware: [requirePermission('channel:manage')] as const,
        request: { params: z.object({ botId: UuidParam }), body: jsonBody(MoveNumber) },
        responses: {
          200: json(
            z.object({ old_wa_account_id: z.string(), new_wa_account_id: z.string() }),
            'Nomor dipindah',
          ),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          409: errors[409],
        },
      }),
      async (c) => {
        const b = c.req.valid('json');
        const res = await deps.services.channels.channels.moveBotToNumber(c.get('session').viewer, {
          botId: c.req.valid('param').botId,
          phone: b.phone,
          reason: b.reason,
        });
        return c.json(
          { old_wa_account_id: res.oldWaAccountId, new_wa_account_id: res.newWaAccountId },
          200,
        );
      },
    );
