/**
 * CLI darurat — hanya bootstrap & pemulihan akses. Pekerjaan sehari-hari (bot, QR, jadwal,
 * undangan, pengguna, pengaturan) dilakukan lewat Admin UI.
 *   bun run admin user:create-admin --email admin@contoh.id --name "Admin"
 *   bun run admin user:set-password --email admin@contoh.id
 */
import { loadEnv } from '@recap/config';
import { createDb, createRepositories, seedDev } from '@recap/db';
import { createServices } from '@recap/services';
import { Command } from 'commander';
import { commandContext } from './cli/command-context';
import { registerAccessCommands } from './commands/access.commands';
import { registerDevCommands } from './commands/dev.commands';

const env = loadEnv();
const { db, close } = createDb(env.DATABASE_URL, { max: 2, appName: 'admin' });
const services = createServices(createRepositories(db), { source: 'admin' });
const ctx = commandContext({ services, seedDev: () => seedDev(db), close });

const program = new Command('recap-admin').description(
  'CLI darurat (bootstrap admin & pemulihan akses). Selebihnya lewat Admin UI.',
);
// Urutan pendaftaran = urutan di --help.
registerAccessCommands(program, ctx);
registerDevCommands(program, ctx);

await program.parseAsync();
