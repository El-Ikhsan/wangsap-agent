import type { Clock } from '@recap/core';
import { type AdminCommands, adminCommands } from './admin-commands';
import { type AuthService, authService } from './auth';
import type { AuditSource, ServiceRepos } from './ports';
import { type ReadServices, readServices } from './read-services';

export { type AdminCommands, adminCommands } from './admin-commands';
export * from './attendance/inbound.service';
export {
  type AuthenticatedSession,
  type AuthService,
  authService,
  hashPassword,
  hashToken,
  MIN_PASSWORD_LENGTH,
  SESSION_TTL_MS,
  verifyPassword,
} from './auth';
export { NotFoundError, ValidationError } from './errors';
export type { AuditSource, ServiceRepos } from './ports';
export {
  csvCell,
  type ReadServices,
  readServices,
  recapDetailsToCsv,
} from './read-services';
export { RecapService } from './recap/recap.service';

export type Services = { commands: AdminCommands; read: ReadServices; auth: AuthService };

/**
 * Wiring semua use case dari repository (@recap/db createRepositories() memenuhi ServiceRepos).
 * `source` = asal aksi untuk audit: 'admin' (CLI) atau 'ui' (Admin API).
 */
export function createServices(
  repos: ServiceRepos,
  opts: { clock?: Clock; source?: AuditSource } = {},
): Services {
  return {
    commands: adminCommands(repos, opts),
    read: readServices(repos),
    auth: authService(repos, opts.clock ? { clock: opts.clock } : {}),
  };
}
