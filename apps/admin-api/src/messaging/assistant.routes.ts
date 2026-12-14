import { createRoute, z } from '@hono/zod-openapi';
import { type AgentProfile, type FaqEntry, faqPositionTopic } from '@recap/core';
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

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'format HH:MM');

const Profile = z
  .object({
    enabled: z.boolean(),
    sender_name: z.string().trim().min(1, 'wajib diisi').max(60),
    company: z.string().trim().max(120),
    style: z.string().trim().min(1, 'wajib diisi').max(500),
    work_days: z.array(z.number().int().min(1).max(7)).max(7),
    work_start: HHMM,
    work_end: HHMM,
    holding_in_hours: z.string().trim().min(1, 'wajib diisi').max(500),
    holding_off_hours: z.string().trim().min(1, 'wajib diisi').max(500),
  })
  .openapi('AgentProfile');

const ProfileResponse = z
  .object({
    profile: Profile,
    source: z.enum(['bot', 'global', 'default']),
    bot_overrides: z.number().int().openapi({
      description: 'Jumlah bot berprofil khusus (hanya di cakupan global; selain itu 0)',
    }),
  })
  .openapi('AgentProfileResponse');

const EnabledBody = z.object({ enabled: z.boolean() }).openapi('AgentEnabledBody');
const EnabledResponse = z
  .object({
    enabled: z.boolean(),
    bots_updated: z.number().int().openapi({
      description: 'Profil khusus bot yang ikut diubah (saklar global)',
    }),
  })
  .openapi('AgentEnabledResponse');

const Scope = z.object({
  bot_id: UuidParam.optional().openapi({ description: 'Kosong = default global (admin)' }),
});

const Faq = z
  .object({
    id: z.string(),
    bot_id: z.string().nullable(),
    key: z.string(),
    question: z.string().nullable(),
    keywords: z.array(z.string()),
    body: z.string(),
    updated_at: z.string(),
    position_topic: z.string().nullable().openapi({
      description:
        'Topik lowongan (salary, placement, …) bila FAQ ini membahas hal yang diatur di form lowongan — FAQ ini tidak dipakai asisten selama ada data lowongan.',
    }),
  })
  .openapi('Faq');

const FaqBody = z
  .object({
    key: z.string().trim().min(1, 'judul wajib diisi').max(80),
    question: z.string().trim().max(500).nullable().optional(),
    keywords: z.array(z.string().max(60)).max(30),
    body: z.string().trim().min(1, 'jawaban wajib diisi').max(2000),
  })
  .openapi('FaqBody');

const toApi = (p: AgentProfile): z.infer<typeof Profile> => ({
  enabled: p.enabled,
  sender_name: p.senderName,
  company: p.company,
  style: p.style,
  work_days: p.workDays,
  work_start: p.workStart,
  work_end: p.workEnd,
  holding_in_hours: p.holdingInHours,
  holding_off_hours: p.holdingOffHours,
});

const fromApi = (p: z.infer<typeof Profile>): AgentProfile => ({
  enabled: p.enabled,
  senderName: p.sender_name,
  company: p.company,
  style: p.style,
  workDays: p.work_days,
  workStart: p.work_start,
  workEnd: p.work_end,
  holdingInHours: p.holding_in_hours,
  holdingOffHours: p.holding_off_hours,
});

const faqToApi = (f: FaqEntry): z.infer<typeof Faq> => ({
  id: f.id,
  bot_id: f.botId,
  key: f.key,
  question: f.question,
  keywords: f.keywords,
  body: f.body,
  updated_at: iso(f.updatedAt),
  position_topic: faqPositionTopic(f),
});

const base = { tags: ['assistant'], security: secured };
const err = { 400: errors[400], 401: errors[401], 403: errors[403], 404: errors[404] };

/** Profil asisten (jam kerja, gaya bahasa, pesan tunggu) & FAQ. Izin dicek di service per cakupan. */
export const assistantRoutes = (deps: AppDeps) => {
  const svc = deps.services.messaging.assistant;
  return newRouter()
    .openapi(
      createRoute({
        ...base,
        method: 'get',
        path: '/profile',
        summary: 'Profil asisten efektif (bot atau default global)',
        request: { query: Scope },
        responses: { 200: json(ProfileResponse, 'Profil'), ...err },
      }),
      async (c) => {
        const { bot_id } = c.req.valid('query');
        const r = await svc.getProfile(c.get('session').viewer, bot_id ?? null);
        return c.json(
          { profile: toApi(r.profile), source: r.source, bot_overrides: r.botOverrides },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        ...base,
        method: 'put',
        path: '/enabled',
        summary: 'Aktif/nonaktifkan asisten (global ikut mengubah semua profil khusus bot)',
        request: { query: Scope, body: jsonBody(EnabledBody) },
        responses: { 200: json(EnabledResponse, 'Status asisten disimpan'), ...err },
      }),
      async (c) => {
        const { bot_id } = c.req.valid('query');
        const { enabled } = c.req.valid('json');
        const r = await svc.setEnabled(c.get('session').viewer, bot_id ?? null, enabled);
        return c.json({ enabled, bots_updated: r.botsUpdated }, 200);
      },
    )
    .openapi(
      createRoute({
        ...base,
        method: 'put',
        path: '/profile',
        summary: 'Simpan profil asisten untuk bot atau default global',
        request: { query: Scope, body: jsonBody(Profile) },
        responses: { 200: json(Profile, 'Profil disimpan'), ...err },
      }),
      async (c) => {
        const { bot_id } = c.req.valid('query');
        const saved = await svc.saveProfile(
          c.get('session').viewer,
          bot_id ?? null,
          fromApi(c.req.valid('json')),
        );
        return c.json(toApi(saved), 200);
      },
    )
    .openapi(
      createRoute({
        ...base,
        method: 'delete',
        path: '/profile',
        summary: 'Hapus profil khusus bot (kembali ke default global)',
        request: { query: z.object({ bot_id: UuidParam }) },
        responses: { 200: json(OkSchema, 'Kembali ke default'), ...err },
      }),
      async (c) => {
        await svc.resetProfile(c.get('session').viewer, c.req.valid('query').bot_id);
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        ...base,
        method: 'get',
        path: '/faq',
        summary: 'Daftar FAQ bot (atau FAQ global bila bot_id kosong)',
        request: { query: Scope },
        responses: {
          200: json(z.object({ items: z.array(Faq) }).openapi('FaqList'), 'FAQ'),
          ...err,
        },
      }),
      async (c) => {
        const items = await svc.listFaq(
          c.get('session').viewer,
          c.req.valid('query').bot_id ?? null,
        );
        return c.json({ items: items.map(faqToApi) }, 200);
      },
    )
    .openapi(
      createRoute({
        ...base,
        method: 'post',
        path: '/faq',
        summary: 'Tambah FAQ',
        request: { query: Scope, body: jsonBody(FaqBody) },
        responses: {
          201: json(z.object({ id: z.string() }), 'FAQ dibuat'),
          ...err,
          409: errors[409],
        },
      }),
      async (c) => {
        const r = await svc.createFaq(
          c.get('session').viewer,
          c.req.valid('query').bot_id ?? null,
          c.req.valid('json'),
        );
        return c.json(r, 201);
      },
    )
    .openapi(
      createRoute({
        ...base,
        method: 'put',
        path: '/faq/{id}',
        summary: 'Ubah FAQ',
        request: { params: z.object({ id: UuidParam }), body: jsonBody(FaqBody) },
        responses: { 200: json(OkSchema, 'FAQ disimpan'), ...err, 409: errors[409] },
      }),
      async (c) => {
        await svc.updateFaq(c.get('session').viewer, c.req.valid('param').id, c.req.valid('json'));
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        ...base,
        method: 'delete',
        path: '/faq/{id}',
        summary: 'Hapus FAQ',
        request: { params: z.object({ id: UuidParam }) },
        responses: { 200: json(OkSchema, 'FAQ dihapus'), ...err },
      }),
      async (c) => {
        await svc.deleteFaq(c.get('session').viewer, c.req.valid('param').id);
        return c.json({ ok: true as const }, 200);
      },
    );
};
