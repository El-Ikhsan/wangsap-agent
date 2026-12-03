import { createRoute, z } from '@hono/zod-openapi';
import { PERMISSIONS, type Viewer } from '@recap/core';
import type { AppDeps } from '../http/context.types';
import { ApiError } from '../http/error.middleware';
import { errors, json, jsonBody, newRouter, OkSchema, secured } from '../http/router';
import { clearSessionCookie, setSessionCookie } from '../http/session.middleware';

const MeSchema = z
  .object({
    recruiter_id: z.string(),
    name: z.string(),
    email: z.string(),
    role: z.string().openapi({ example: 'recruiter' }),
    permissions: z.array(z.string()),
  })
  .openapi('Me');

const me = (u: { viewer: Viewer; name: string; email: string }) => ({
  recruiter_id: u.viewer.recruiterId,
  name: u.name,
  email: u.email,
  role: u.viewer.role,
  permissions: [...PERMISSIONS[u.viewer.role]],
});

const LoginBody = z
  .object({
    email: z.email('email tidak valid').max(254),
    password: z.string().min(1, 'password wajib diisi').max(200),
  })
  .openapi('LoginRequest');

const INVALID = 'email atau password salah';

const UpdateProfileBody = z
  .object({
    name: z.string().trim().min(1, 'nama wajib diisi').max(120).optional(),
    email: z.email('email tidak valid').max(254).optional(),
    current_password: z
      .string()
      .max(200)
      .optional()
      .openapi({ description: 'Wajib bila email diganti' }),
  })
  .openapi('UpdateProfileRequest');

const ChangePasswordBody = z
  .object({
    current_password: z.string().min(1, 'password saat ini wajib diisi').max(200),
    new_password: z.string().min(10, 'password baru minimal 10 karakter').max(200),
  })
  .openapi('ChangePasswordRequest');

export const authRoutes = (deps: AppDeps) =>
  newRouter()
    .openapi(
      createRoute({
        method: 'post',
        path: '/login',
        tags: ['auth'],
        summary: 'Login email + password (set cookie sesi)',
        request: { body: jsonBody(LoginBody) },
        responses: {
          200: json(MeSchema, 'Berhasil login'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          429: json(
            z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
            'Terlalu banyak percobaan gagal',
          ),
        },
      }),
      async (c) => {
        const { email, password } = c.req.valid('json');
        const key = `${email.trim().toLowerCase()}|${deps.clientIp(c)}`;
        if (deps.loginLimiter.isBlocked(key)) {
          throw new ApiError(429, 'rate_limited', 'terlalu banyak percobaan, coba lagi nanti');
        }
        const ua = c.req.header('user-agent');
        const res = await deps.services.access.auth.login({
          email,
          password,
          ...(ua ? { userAgent: ua } : {}),
        });
        if (!res) {
          deps.loginLimiter.fail(key);
          throw new ApiError(401, 'invalid_credentials', INVALID);
        }
        deps.loginLimiter.reset(key);
        setSessionCookie(c, deps, res.token);
        return c.json(me(res), 200);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/logout',
        tags: ['auth'],
        summary: 'Logout (cabut sesi ini)',
        security: secured,
        responses: { 200: json(OkSchema, 'Sesi dicabut'), 401: errors[401], 403: errors[403] },
      }),
      async (c) => {
        const s = c.get('session');
        await deps.services.access.auth.logout(s.token, s.viewer);
        clearSessionCookie(c, deps);
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/me',
        tags: ['auth'],
        summary: 'User yang sedang login beserta izinnya',
        security: secured,
        responses: { 200: json(MeSchema, 'User aktif'), 401: errors[401] },
      }),
      (c) => c.json(me(c.get('session')), 200),
    )
    .openapi(
      createRoute({
        method: 'patch',
        path: '/me',
        tags: ['auth'],
        summary: 'Edit profil sendiri (nama, email)',
        description: 'Ganti email wajib menyertakan current_password.',
        security: secured,
        request: { body: jsonBody(UpdateProfileBody) },
        responses: {
          200: json(MeSchema, 'Profil terbaru'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
          409: errors[409],
        },
      }),
      async (c) => {
        const b = c.req.valid('json');
        const s = c.get('session');
        await deps.services.access.users.updateOwnProfile(s.viewer, {
          name: b.name,
          email: b.email,
          currentPassword: b.current_password,
        });
        const fresh = await deps.services.access.users.profile(s.viewer);
        return c.json(me({ viewer: s.viewer, name: fresh.name, email: fresh.email }), 200);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/password',
        tags: ['auth'],
        summary: 'Ganti password sendiri',
        description: 'Semua sesi (termasuk sesi ini) dicabut — login ulang dengan password baru.',
        security: secured,
        request: { body: jsonBody(ChangePasswordBody) },
        responses: {
          200: json(OkSchema, 'Password diganti'),
          400: errors[400],
          401: errors[401],
          403: errors[403],
        },
      }),
      async (c) => {
        const b = c.req.valid('json');
        await deps.services.access.users.changeOwnPassword(c.get('session').viewer, {
          current: b.current_password,
          next: b.new_password,
        });
        clearSessionCookie(c, deps);
        return c.json({ ok: true as const }, 200);
      },
    );
