/**
 * Admin CLI — operasi yang mengubah state & sulit di-undo. Sengaja TIDAK diekspos ke MCP/LLM.
 * Contoh:  bun run admin bot:move-number --bot <uuid> --phone 0812xxxx --reason banned --by admin@example.com
 */
import { loadEnv } from '@recap/config';
import { RSVP_STATUSES, type RsvpStatus } from '@recap/core';
import { createDb, createRepositories, seedDev } from '@recap/db';
import { Command } from 'commander';
import { adminCommands } from './commands';

const env = loadEnv();
const { db, close } = createDb(env.DATABASE_URL, { max: 2, appName: 'admin' });
const cmd = adminCommands(createRepositories(db));
const program = new Command('recap-admin');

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
    run((o: { bot: string; phone: string; reason: 'banned' | 'retired'; by: string }) =>
      cmd.moveBotToNumber({ botId: o.bot, phone: o.phone, reason: o.reason, actorEmail: o.by }),
    ),
  );

program
  .command('slot:create')
  .requiredOption('--position <code>')
  .requiredOption('--at <iso>', 'mis. 2026-12-01T09:00:00+07:00')
  .option('--location <text>')
  .requiredOption('--by <email>')
  .action(
    run((o: { position: string; at: string; location?: string; by: string }) =>
      cmd.createSlot({
        position: o.position,
        at: o.at,
        actorEmail: o.by,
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
    run((o: { bot: string; slot: string; phone: string; name?: string; by: string }) =>
      cmd.invite({
        botId: o.bot,
        slotId: o.slot,
        phone: o.phone,
        actorEmail: o.by,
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
    run((o: { invitation: string; status: 'attended' | 'no_show'; by: string }) =>
      cmd.markAttendance({ invitationId: o.invitation, status: o.status, actorEmail: o.by }),
    ),
  );

program
  .command('rsvp:set')
  .requiredOption('--invitation <uuid>')
  .requiredOption('--to <status>', RSVP_STATUSES.join(' | '))
  .requiredOption('--by <email>')
  .option('--reason <text>')
  .action(
    run((o: { invitation: string; to: RsvpStatus; by: string; reason?: string }) =>
      cmd.setRsvp({
        invitationId: o.invitation,
        to: o.to,
        actorEmail: o.by,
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
    run((o: { key: string; value: string; bot?: string; by: string }) =>
      cmd.setSetting({
        key: o.key,
        value: o.value,
        actorEmail: o.by,
        ...(o.bot ? { botId: o.bot } : {}),
      }),
    ),
  );

await program.parseAsync();
