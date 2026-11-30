/**
 * Admin CLI — operasi yang mengubah state & sulit di-undo. Sengaja TIDAK diekspos ke MCP/LLM.
 * Contoh:  bun run admin bot:move-number --bot <uuid> --phone 0812xxxx --reason banned --by admin@example.com
 */
import { loadEnv } from '@recap/config';
import { RSVP_STATUSES, type RsvpStatus } from '@recap/core';
import { createDb, createRepositories, seedDev } from '@recap/db';
import { adminCommands } from '@recap/services';
import { Command } from 'commander';

const env = loadEnv();
const { db, close } = createDb(env.DATABASE_URL, { max: 2, appName: 'admin' });
const cmd = adminCommands(createRepositories(db));
const program = new Command('recap-admin');
/** Identitas operator CLI = recruiter dengan email `--by`. */
const as = (email: string) => cmd.viewerByEmail(email);

const run =
  <T>(fn: (o: T) => Promise<unknown>) =>
  async (o: T) => {
    try {
      const out = await fn(o);
      if (out !== undefined) console.log(JSON.stringify(out, null, 2));
    } catch (e) {
      console.error('Gagal:', e instanceof Error ? e.message : e);
      process.exitCode = 1;
    } finally {
      await close();
    }
  };

program
  .command('seed:dev')
  .description('isi data contoh untuk development')
  .action(run(() => seedDev(db)));

program
  .command('bot:create')
  .requiredOption('--name <name>')
  .requiredOption('--owner <email>', 'email recruiter pemilik')
  .requiredOption('--phone <phone>')
  .action(
    run((o: { name: string; owner: string; phone: string }) =>
      cmd.createBot({ name: o.name, ownerEmail: o.owner, phone: o.phone }),
    ),
  );

program
  .command('bot:move-number')
  .description('pindahkan bot ke nomor baru (history tetap)')
  .requiredOption('--bot <uuid>')
  .requiredOption('--phone <phone>')
  .option('--reason <reason>', 'banned | retired', 'banned')
  .requiredOption('--by <email>', 'email admin')
  .action(
    run(async (o: { bot: string; phone: string; reason: 'banned' | 'retired'; by: string }) =>
      cmd.moveBotToNumber(await as(o.by), { botId: o.bot, phone: o.phone, reason: o.reason }),
    ),
  );

program
  .command('slot:create')
  .requiredOption('--position <code>')
  .requiredOption('--at <iso>', 'mis. 2026-12-01T09:00:00+07:00')
  .option('--location <text>')
  .requiredOption('--by <email>')
  .action(
    run(async (o: { position: string; at: string; location?: string; by: string }) =>
      cmd.createSlot(await as(o.by), {
        position: o.position,
        at: o.at,
        ...(o.location ? { location: o.location } : {}),
      }),
    ),
  );

program
  .command('invite')
  .requiredOption('--bot <uuid>')
  .requiredOption('--slot <uuid>')
  .requiredOption('--phone <phone>')
  .option('--name <name>')
  .requiredOption('--by <email>', 'email recruiter pemilik bot (atau admin)')
  .action(
    run(async (o: { bot: string; slot: string; phone: string; name?: string; by: string }) =>
      cmd.invite(await as(o.by), {
        botId: o.bot,
        slotId: o.slot,
        phone: o.phone,
        ...(o.name ? { name: o.name } : {}),
      }),
    ),
  );

program
  .command('attendance:mark')
  .requiredOption('--invitation <uuid>')
  .requiredOption('--status <status>', 'attended | no_show')
  .requiredOption('--by <email>')
  .action(
    run(async (o: { invitation: string; status: 'attended' | 'no_show'; by: string }) =>
      cmd.markAttendance(await as(o.by), { invitationId: o.invitation, status: o.status }),
    ),
  );

program
  .command('rsvp:set')
  .requiredOption('--invitation <uuid>')
  .requiredOption('--to <status>', RSVP_STATUSES.join(' | '))
  .requiredOption('--by <email>')
  .option('--reason <text>')
  .action(
    run(async (o: { invitation: string; to: RsvpStatus; by: string; reason?: string }) =>
      cmd.setRsvp(await as(o.by), {
        invitationId: o.invitation,
        to: o.to,
        ...(o.reason ? { reason: o.reason } : {}),
      }),
    ),
  );

program
  .command('settings:set')
  .description('mis. --key llm.enabled --value true')
  .requiredOption('--key <key>')
  .requiredOption('--value <json>')
  .option('--bot <uuid>', 'kosong = global')
  .requiredOption('--by <email>')
  .action(
    run(async (o: { key: string; value: string; bot?: string; by: string }) =>
      cmd.setSetting(await as(o.by), {
        key: o.key,
        value: o.value,
        ...(o.bot ? { botId: o.bot } : {}),
      }),
    ),
  );

await program.parseAsync();
