import { SESSION_TTL_MS } from '@recap/services';
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppDeps, AppEnv } from './context.types';
import { ApiError } from './error.middleware';

/**
 * Production memakai prefix `__Host-`: browser hanya menerima cookie ini bila Secure,
 * Path=/, dan tanpa Domain — mencegah subdomain lain menimpanya.
 */
export const sessionCookieName = (nodeEnv: AppDeps['config']['nodeEnv']) =>
  nodeEnv === 'production' ? '__Host-recap_session' : 'recap_session';

export function setSessionCookie(c: Context, deps: AppDeps, token: string) {
  setCookie(c, sessionCookieName(deps.config.nodeEnv), token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: deps.config.nodeEnv === 'production',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearSessionCookie(c: Context, deps: AppDeps) {
  deleteCookie(c, sessionCookieName(deps.config.nodeEnv), {
    path: '/',
    secure: deps.config.nodeEnv === 'production',
  });
}

/**
 * Cookie → sesi (c.set('session')). Tanpa sesi valid → 401, kecuali path publik.
 * Sesi diperpanjang (sliding 12 jam) dan cookie ikut diperbarui.
 */
export function session(deps: AppDeps, publicPaths: readonly string[]): MiddlewareHandler<AppEnv> {
  const isPublic = new Set(publicPaths);
  return async (c, next) => {
    if (isPublic.has(c.req.path)) return next();

    const token = getCookie(c, sessionCookieName(deps.config.nodeEnv));
    const s = await deps.services.access.auth.authenticate(token);
    if (!s || !token) {
      if (token) clearSessionCookie(c, deps);
      throw new ApiError(401, 'unauthorized', 'silakan login');
    }
    if (s.refreshed) setSessionCookie(c, deps, token);
    c.set('session', { viewer: s.viewer, name: s.name, email: s.email, token });
    await next();
  };
}
