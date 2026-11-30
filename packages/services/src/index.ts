import type { Clock } from '@recap/core';
import { type AdminCommands, adminCommands } from './admin-commands';
import type { ServiceRepos } from './ports';
import { type ReadServices, readServices } from './read-services';

export { type AdminCommands, adminCommands } from './admin-commands';
export { NotFoundError, ValidationError } from './errors';
export type { ServiceRepos } from './ports';
export {
  csvCell,
  type ReadServices,
  readServices,
  recapDetailsToCsv,
} from './read-services';

export type Services = { commands: AdminCommands; read: ReadServices };

/** Wiring semua use case dari repository (@recap/db createRepositories() memenuhi ServiceRepos). */
export function createServices(repos: ServiceRepos, clock?: Clock): Services {
  return { commands: adminCommands(repos, clock), read: readServices(repos) };
}
