import { createRoute, z } from '@hono/zod-openapi';
import type { RecapFilter } from '@recap/core';
import type { AppDeps } from '../http/context.types';
import { DateParam, errors, iso, json, newRouter, secured, UuidParam } from '../http/router';

const RecapQuery = z
  .object({
    date_from: DateParam,
    date_to: DateParam,
    position: z.string().max(20).optional(),
    bot_id: UuidParam.optional(),
  })
  .refine((q) => q.date_from <= q.date_to, {
    message: 'date_from harus <= date_to',
    path: ['date_to'],
  });

const toFilter = (q: z.infer<typeof RecapQuery>): RecapFilter => ({
  dateFrom: q.date_from,
  dateTo: q.date_to,
  ...(q.position ? { positionCode: q.position } : {}),
  ...(q.bot_id ? { botId: q.bot_id } : {}),
});

const RecapCount = z.object({
  interview_date: z.string(),
  position_code: z.string(),
  rsvp_status: z.string(),
  attendance_status: z.string().nullable(),
  count: z.number().int(),
});

const RecapDetail = z.object({
  contact_name: z.string().nullable(),
  phone_masked: z.string(),
  position_code: z.string(),
  starts_at: z.string().openapi({ format: 'date-time' }),
  rsvp_status: z.string(),
  attendance_status: z.string().nullable(),
  needs_review: z.boolean(),
});

const scopeNote =
  'Scope dari izin: recap:own hanya bot milik sendiri (bot_id milik orang lain → kosong), recap:all semua bot.';

export const recapRoutes = (deps: AppDeps) =>
  newRouter()
    .openapi(
      createRoute({
        method: 'get',
        path: '/',
        tags: ['recap'],
        summary: 'Rekap jumlah per tanggal, posisi, status',
        description: scopeNote,
        security: secured,
        request: { query: RecapQuery },
        responses: {
          200: json(z.object({ items: z.array(RecapCount) }).openapi('RecapCounts'), 'Rekap'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const rows = await deps.services.recap.recap.counts(
          c.get('session').viewer,
          toFilter(c.req.valid('query')),
        );
        return c.json(
          {
            items: rows.map((r) => ({
              interview_date: r.interviewDate,
              position_code: r.positionCode,
              rsvp_status: r.rsvpStatus,
              attendance_status: r.attendanceStatus,
              count: r.count,
            })),
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/details',
        tags: ['recap'],
        summary: 'Daftar kandidat (nomor tersamar)',
        description: scopeNote,
        security: secured,
        request: { query: RecapQuery },
        responses: {
          200: json(z.object({ items: z.array(RecapDetail) }).openapi('RecapDetails'), 'Detail'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const rows = await deps.services.recap.recap.details(
          c.get('session').viewer,
          toFilter(c.req.valid('query')),
        );
        return c.json(
          {
            items: rows.map((r) => ({
              contact_name: r.contactName,
              phone_masked: r.phoneMasked,
              position_code: r.positionCode,
              starts_at: iso(r.startsAt),
              rsvp_status: r.rsvpStatus,
              attendance_status: r.attendanceStatus,
              needs_review: r.needsReview,
            })),
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/export.csv',
        tags: ['recap'],
        summary: 'Ekspor rekap detail sebagai CSV (export:all)',
        security: secured,
        request: { query: RecapQuery },
        responses: {
          200: {
            description: 'File CSV (UTF-8)',
            content: { 'text/csv': { schema: z.string() } },
          },
          400: errors[400],
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const q = c.req.valid('query');
        const csv = await deps.services.recap.recap.exportCsv(c.get('session').viewer, toFilter(q));
        return c.body(csv, 200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="rekap_${q.date_from}_${q.date_to}.csv"`,
          'Cache-Control': 'no-store',
        });
      },
    );
