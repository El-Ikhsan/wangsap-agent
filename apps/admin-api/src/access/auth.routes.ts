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
    );
