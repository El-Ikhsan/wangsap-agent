import { createRoute, z } from '@hono/zod-openapi';
import type { Position as CorePosition, PositionDetailField } from '@recap/core';
import type { AppDeps } from '../http/context.types';
import { requirePermission } from '../http/require-permission.middleware';
import { errors, json, jsonBody, newRouter, secured } from '../http/router';

const Details = z
  .object({
    placement: z.string().nullable(),
    salary: z.string().nullable(),
    requirements: z.string().nullable(),
    working_hours: z.string().nullable(),
    benefits: z.string().nullable(),
    job_description: z.string().nullable(),
    notes: z.string().nullable(),
  })
  .openapi('PositionDetails', {
    description:
      'Detail lowongan, semua opsional. Kosong = asisten menjawab "diinformasikan saat interview".',
  });

const Position = z
  .object({ code: z.string(), title: z.string(), is_open: z.boolean(), details: Details })
  .openapi('Position');

const detail = z.string().max(1000, 'maksimal 1000 karakter').nullable().optional();
const PutPosition = z
  .object({
    code: z
      .string()
      .trim()
      .min(1)
      .max(20)
      .optional()
      .openapi({ description: 'Kosongkan untuk lowongan baru — kode dibuat otomatis dari judul.' }),
    title: z.string().trim().min(1, 'judul wajib diisi').max(120),
    is_open: z.boolean().optional(),
    details: z
      .object({
        placement: detail,
        salary: detail,
        requirements: detail,
        working_hours: detail,
        benefits: detail,
        job_description: detail,
        notes: detail,
      })
      .optional()
      .openapi({ description: 'Field yang tidak dikirim tidak diubah; null/"" = dikosongkan.' }),
  })
  .openapi('PutPosition');

const toApi = (p: CorePosition): z.infer<typeof Position> => ({
  code: p.code,
  title: p.title,
  is_open: p.isOpen,
  details: {
    placement: p.details.placement,
    salary: p.details.salary,
    requirements: p.details.requirements,
    working_hours: p.details.workingHours,
    benefits: p.details.benefits,
    job_description: p.details.jobDescription,
    notes: p.details.notes,
  },
});

type DetailsIn = NonNullable<z.infer<typeof PutPosition>['details']>;
const detailsFromApi = (d: DetailsIn) => {
  const out: Partial<Record<PositionDetailField, string | null>> = {};
  const map: [PositionDetailField, keyof DetailsIn][] = [
    ['placement', 'placement'],
    ['salary', 'salary'],
    ['requirements', 'requirements'],
    ['workingHours', 'working_hours'],
    ['benefits', 'benefits'],
    ['jobDescription', 'job_description'],
    ['notes', 'notes'],
  ];
  for (const [core, api] of map) if (d[api] !== undefined) out[core] = d[api] ?? null;
  return out;
};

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
        return c.json({ items: items.map(toApi) }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'put',
        path: '/',
        tags: ['slots'],
        summary:
          'Tambah (tanpa code) / ubah (dengan code) lowongan beserta detailnya (settings:manage)',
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
        const b = c.req.valid('json');
        const p = await deps.services.attendance.invitations.upsertPosition(
          c.get('session').viewer,
          {
            ...(b.code ? { code: b.code } : {}),
            title: b.title,
            ...(b.is_open !== undefined ? { isOpen: b.is_open } : {}),
            ...(b.details ? { details: detailsFromApi(b.details) } : {}),
          },
        );
        return c.json(toApi(p), 200);
      },
    );
