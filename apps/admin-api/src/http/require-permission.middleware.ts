import { can, type Permission } from '@recap/core';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './context.types';
import { ApiError } from './error.middleware';

/**
 * Tolak 403 bila viewer tidak punya izin. Dipakai untuk izin "kasar" (channel:manage,
 * settings:manage); scope :own/:all & kepemilikan bot tetap ditegakkan di @recap/services.
 */
export const requirePermission =
  (permission: Permission): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    if (!can(c.get('session').viewer, permission)) {
      throw new ApiError(403, 'forbidden', `akses ditolak: butuh izin ${permission}`);
    }
    await next();
  };
