import type { Viewer } from '@recap/core';
import type { Services } from '@recap/services';
import type { Context } from 'hono';
import type { LoginRateLimiter } from './rate-limit.middleware';

export interface SessionInfo {
  viewer: Viewer;
  name: string;
  email: string;
  token: string;
}

/** Variabel per request (Hono context). `session` hanya ada di route terautentikasi. */
export type AppEnv = {
  Variables: {
    session: SessionInfo;
  };
};

export interface AppDeps {
  services: Services;
  config: {
    nodeEnv: 'development' | 'test' | 'production';
    /** Origin yang boleh mengirim request pengubah data (CSRF). */
    allowedOrigins: readonly string[];
  };
  /** IP klien untuk rate limit login (di production dari X-Forwarded-For milik Caddy). */
  clientIp: (c: Context) => string;
  loginLimiter: LoginRateLimiter;
  logError: (err: unknown, msg: string) => void;
}
