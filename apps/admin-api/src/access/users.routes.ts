import { createRoute, z } from '@hono/zod-openapi';
import { ROLES } from '@recap/core';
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

const User = z
  .object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    role: z.enum(ROLES),
    has_password: z.boolean(),
    created_at: z.string().openapi({ format: 'date-time' }),
  })
  .openapi('User');

const Password = z.string().min(10, 'password minimal 10 karakter').max(200);

const CreateUser = z
  .object({
    name: z.string().trim().min(1, 'nama wajib diisi').max(120),
    email: z.email('email tidak valid').max(254),
    role: z.enum(ROLES),
    password: Password.optional().openapi({ description: 'Kosong = belum bisa login' }),
  })
  .openapi('CreateUser');

const UpdateUser = z
  .object({
    name: z.string().trim().min(1, 'nama wajib diisi').max(120).optional(),
    email: z.email('email tidak valid').max(254).optional(),
    role: z.enum(ROLES).optional(),
  })
  .openapi('UpdateUser');

const SetPassword = z.object({ password: Password }).openapi('SetPassword');
const Revoked = z.object({ revoked_sessions: z.number().int() });
const IdParam = z.object({ id: UuidParam });

/** Pengguna Admin UI — semua route butuh users:manage. */
export const userRoutes = (deps: AppDeps) => {
  const users = deps.services.access.users;
  return newRouter()
    .openapi(
      createRoute({
        method: 'get',
        path: '/',
        tags: ['users'],
        summary: 'Daftar pengguna (users:manage)',
        security: secured,
        middleware: [requirePermission('users:manage')] as const,
        responses: {
          200: json(z.object({ items: z.array(User) }).openapi('UserList'), 'Daftar pengguna'),
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const rows = await users.list(c.get('session').viewer);
        return c.json(
          {
            items: rows.map((u) => ({
              id: u.id,
              name: u.name,
              email: u.email,
              role: u.role,
              has_password: u.hasPassword,
              created_at: iso(u.createdAt),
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
        tags: ['users'],
        summary: 'Tambah pengguna (users:manage)',
        security: secured,
        middleware: [requirePermission('users:manage')] as const,
        request: { body: jsonBody(CreateUser) },
        responses: {
          201: json(z.object({ id: z.string() }), 'Pengguna dibuat'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          409: errors[409],
        },
      }),
      async (c) => {
        const b = c.req.valid('json');
        const res = await users.create(c.get('session').viewer, b);
        return c.json(res, 201);
      },
    )
    .openapi(
      createRoute({
        method: 'patch',
        path: '/{id}',
        tags: ['users'],
        summary: 'Ubah nama/email/role pengguna (users:manage)',
        security: secured,
        middleware: [requirePermission('users:manage')] as const,
        request: { params: IdParam, body: jsonBody(UpdateUser) },
        responses: {
          200: json(OkSchema, 'Disimpan'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          404: errors[404],
          409: errors[409],
        },
      }),
      async (c) => {
        await users.update(c.get('session').viewer, c.req.valid('param').id, c.req.valid('json'));
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/{id}/password',
        tags: ['users'],
        summary: 'Atur password pengguna (users:manage); sesinya dicabut',
        security: secured,
        middleware: [requirePermission('users:manage')] as const,
        request: { params: IdParam, body: jsonBody(SetPassword) },
        responses: {
          200: json(Revoked, 'Password diatur'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          404: errors[404],
        },
      }),
      async (c) => {
        const r = await users.setPassword(
          c.get('session').viewer,
          c.req.valid('param').id,
          c.req.valid('json').password,
        );
        return c.json({ revoked_sessions: r.revokedSessions }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/{id}/revoke-sessions',
        tags: ['users'],
        summary: 'Paksa logout semua sesi pengguna (users:manage)',
        security: secured,
        middleware: [requirePermission('users:manage')] as const,
        request: { params: IdParam },
        responses: {
          200: json(Revoked, 'Sesi dicabut'),
          401: errors[401],
          403: errors[403],
          404: errors[404],
        },
      }),
      async (c) => {
        const r = await users.revokeSessions(c.get('session').viewer, c.req.valid('param').id);
        return c.json({ revoked_sessions: r.revokedSessions }, 200);
      },
    );
};
