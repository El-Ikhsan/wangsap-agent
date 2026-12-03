import { swaggerUI } from '@hono/swagger-ui';
import { OpenAPIHono } from '@hono/zod-openapi';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { authRoutes } from './access/auth.routes';
import { userRoutes } from './access/users.routes';
import { invitationRoutes } from './attendance/invitations.routes';
import { positionRoutes } from './attendance/positions.routes';
import { reviewRoutes } from './attendance/review.routes';
import { slotRoutes } from './attendance/slots.routes';
import { channelRoutes } from './channels/channels.routes';
import type { AppDeps, AppEnv } from './http/context.types';
import { csrf } from './http/csrf.middleware';
import { ApiError, errorJson, onError, validationHook } from './http/error.middleware';
import { session, sessionCookieName } from './http/session.middleware';
import { assistantRoutes } from './messaging/assistant.routes';
import { conversationRoutes } from './messaging/conversations.routes';
import { recapRoutes } from './recap/recap.routes';
import { settingsRoutes } from './settings/settings.routes';

/** Path /api yang boleh diakses tanpa sesi. Docs hanya terdaftar di non-production. */
const PUBLIC_PATHS = ['/api/auth/login', '/api/openapi.json', '/api/docs'] as const;

/**
 * Admin API. Tipis: route + validasi + auth; logika di @recap/services.
 * Semua route di bawah /api. Urutan middleware: header keamanan → batas body → CSRF → sesi.
 */
export function createApp(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });

  app.onError(onError(deps.logError));
  app.notFound((c) => errorJson(c, new ApiError(404, 'not_found', 'endpoint tidak ditemukan')));

  app.get('/healthz', (c) => c.text('ok'));

  app.use('/api/*', secureHeaders());
  app.use(
    '/api/*',
    bodyLimit({
      maxSize: 64 * 1024,
      onError: () => {
        throw new ApiError(413, 'payload_too_large', 'body terlalu besar');
      },
    }),
  );
  app.use('/api/*', csrf(deps.config.allowedOrigins));
  app.use('/api/*', session(deps, PUBLIC_PATHS));

  const routes = app
    .route('/api/auth', authRoutes(deps))
    .route('/api/recap', recapRoutes(deps))
    .route('/api/review', reviewRoutes(deps))
    .route('/api/slots', slotRoutes(deps))
    .route('/api/positions', positionRoutes(deps))
    .route('/api/invitations', invitationRoutes(deps))
    .route('/api/channels', channelRoutes(deps))
    .route('/api/settings', settingsRoutes(deps))
    .route('/api/users', userRoutes(deps))
    .route('/api/assistant', assistantRoutes(deps))
    .route('/api/conversations', conversationRoutes(deps));

  if (deps.config.nodeEnv !== 'production') {
    app.openAPIRegistry.registerComponent('securitySchemes', 'cookieAuth', {
      type: 'apiKey',
      in: 'cookie',
      name: sessionCookieName(deps.config.nodeEnv),
      description: 'Didapat dari POST /api/auth/login (cookie HttpOnly, dikirim otomatis).',
    });
    app.doc('/api/openapi.json', {
      openapi: '3.0.0',
      info: {
        title: 'Recruiter Recap — Admin API',
        version: '0.1.0',
        description:
          'Login dulu lewat POST /api/auth/login; cookie sesi dikirim otomatis oleh browser. ' +
          'Request pengubah data wajib membawa Origin yang diizinkan (ADMIN_ALLOWED_ORIGINS).',
      },
    });
    app.get('/api/docs', swaggerUI({ url: '/api/openapi.json' }));
  }

  return routes;
}

/** Tipe untuk Hono RPC client di admin-web: `import type { AppType } from '@recap/admin-api/client'`. */
export type AppType = ReturnType<typeof createApp>;
