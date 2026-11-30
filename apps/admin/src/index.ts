/**
 * Admin CLI — operasi yang mengubah state & sulit di-undo. Sengaja TIDAK diekspos ke MCP/LLM.
 * Contoh:  bun run admin bot:move-number --bot <uuid> --phone 0812xxxx --reason banned --by admin@example.com
 */
import { loadEnv } from '@recap/config';
import { RSVP_STATUSES, type RsvpStatus } from '@recap/core';
import { createDb, createRepositories, seedDev } from '@recap/db';
import { createServices } from '@recap/services';
import { Command } from 'commander';
import { promptHidden } from './prompt';

const env = loadEnv();
const { db, close } = createDb(env.DATABASE_URL, { max: 2, appName: 'admin' });
const repos = createRepositories(db);
const services = createServices(repos, { source: 'admin' });
const { auth } = services.access;
const { channels } = services.channels;
const { invitations } = services.attendance;
const { settings } = services.settings;
const program = new Command('recap-admin');
/** Identitas operator CLI = recruiter dengan email `--by`. */
const as = (email: string) => auth.viewerByEmail(email);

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
      channels.createBot({ name: o.name, ownerEmail: o.owner, phone: o.phone }),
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
      channels.moveBotToNumber(await as(o.by), { botId: o.bot, phone: o.phone, reason: o.reason }),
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
      invitations.createSlot(await as(o.by), {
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
      invitations.invite(await as(o.by), {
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
      invitations.markAttendance(await as(o.by), { invitationId: o.invitation, status: o.status }),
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
      invitations.setRsvp(await as(o.by), {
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
      settings.setSetting(await as(o.by), {
        key: o.key,
        value: o.value,
        ...(o.bot ? { botId: o.bot } : {}),
      }),
    ),
  );

program
  .command('user:set-password')
  .description('set/reset password login Admin UI (diminta lewat prompt); semua sesi lama dicabut')
  .requiredOption('--email <email>')
  .action(
    run(async (o: { email: string }) => {
      const password = await promptHidden('Password baru: ');
      const again = await promptHidden('Ulangi password: ');
      if (password !== again) throw new Error('password tidak sama');
      const r = await auth.setPassword(o.email, password);
      console.log(`Password diset untuk ${o.email}; ${r.revokedSessions} sesi lama dicabut.`);
    }),
  );

program
  .command('user:revoke-sessions')
  .description('cabut semua sesi login Admin UI milik user (paksa login ulang)')
  .requiredOption('--email <email>')
  .action(
    run(async (o: { email: string }) => {
      const r = await auth.revokeAllSessions(o.email);
      console.log(`${r.revokedSessions} sesi dicabut untuk ${o.email}.`);
    }),
  );

await program.parseAsync();
