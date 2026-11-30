/**
 * Admin CLI — operasi yang mengubah state & sulit di-undo. Sengaja TIDAK diekspos ke MCP/LLM.
 * Contoh:  bun run admin bot:move-number --bot <uuid> --phone 0812xxxx --reason banned --by admin@example.com
 */
import { loadEnv } from '@recap/config';
import { createDb, createRepositories, seedDev } from '@recap/db';
import { createServices } from '@recap/services';
import { Command } from 'commander';
import { commandContext } from './cli/command-context';
import { registerAccessCommands } from './commands/access.commands';
import { registerAttendanceCommands } from './commands/attendance.commands';
import { registerChannelsCommands } from './commands/channels.commands';
import { registerDevCommands } from './commands/dev.commands';
import { registerSettingsCommands } from './commands/settings.commands';

const env = loadEnv();
const { db, close } = createDb(env.DATABASE_URL, { max: 2, appName: 'admin' });
const services = createServices(createRepositories(db), { source: 'admin' });
const ctx = commandContext({ services, seedDev: () => seedDev(db), close });

const program = new Command('recap-admin');
// Urutan pendaftaran = urutan di --help.
registerDevCommands(program, ctx);
registerChannelsCommands(program, ctx);
registerAttendanceCommands(program, ctx);
registerSettingsCommands(program, ctx);
registerAccessCommands(program, ctx);

await program.parseAsync();
