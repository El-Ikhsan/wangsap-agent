import { createRoute, z } from '@hono/zod-openapi';
import type { AppDeps } from '../http/context.types';
import { requirePermission } from '../http/require-permission.middleware';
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

const Setting = z
  .object({
    key: z.string(),
    bot_id: z.string().nullable(),
    value: z.unknown(),
    updated_at: z.string().openapi({ format: 'date-time' }),
  })
  .openapi('Setting');

const PutSetting = z
  .object({
    value: z
      .union([z.boolean(), z.number(), z.string()])
      .openapi({ example: true, description: 'Tipe harus sama dengan nilai bawaan kunci ini' }),
    bot_id: UuidParam.optional().openapi({ description: 'Kosong = pengaturan global' }),
  })
  .openapi('PutSetting');

export const settingsRoutes = (deps: AppDeps) =>
  newRouter()
    .openapi(
      createRoute({
        method: 'get',
        path: '/',
        tags: ['settings'],
        summary: 'Semua pengaturan runtime (settings:manage)',
        security: secured,
        middleware: [requirePermission('settings:manage')] as const,
        responses: {
          200: json(z.object({ items: z.array(Setting) }).openapi('SettingList'), 'Daftar'),
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const rows = await deps.services.settings.settings.listSettings(c.get('session').viewer);
        return c.json(
          {
            items: rows.map((r) => ({
              key: r.key,
              bot_id: r.botId,
              value: r.value,
              updated_at: iso(r.updatedAt),
            })),
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'put',
        path: '/{key}',
        tags: ['settings'],
        summary: 'Ubah pengaturan (settings:manage), tercatat di audit',
        security: secured,
        middleware: [requirePermission('settings:manage')] as const,
        request: {
          params: z.object({
            key: z
              .string()
              .regex(/^[a-z0-9_.]{1,100}$/, 'kunci tidak valid')
              .openapi({ example: 'llm.enabled' }),
          }),
          body: jsonBody(PutSetting),
        },
        responses: {
          200: json(OkSchema, 'Tersimpan'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const b = c.req.valid('json');
        await deps.services.settings.settings.setSettingValue(c.get('session').viewer, {
          key: c.req.valid('param').key,
          value: b.value,
          ...(b.bot_id ? { botId: b.bot_id } : {}),
        });
        return c.json({ ok: true as const }, 200);
      },
    );
