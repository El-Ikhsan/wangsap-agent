import { RSVP_STATUSES, type RsvpStatus } from '@recap/core';
import type { Command } from 'commander';
import type { CommandContext } from '../cli/command-context';

/** Slot, undangan, kehadiran, override RSVP. */
export function registerAttendanceCommands(
  program: Command,
  { run, as, services }: CommandContext,
) {
  program
    .command('slot:create')
    .requiredOption('--position <code>')
    .requiredOption('--at <iso>', 'mis. 2026-12-01T09:00:00+07:00')
    .option('--location <text>')
    .requiredOption('--by <email>')
    .action(
      run(async (o: { position: string; at: string; location?: string; by: string }) =>
        services.attendance.invitations.createSlot(await as(o.by), {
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
        services.attendance.invitations.invite(await as(o.by), {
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
        services.attendance.invitations.markAttendance(await as(o.by), {
          invitationId: o.invitation,
          status: o.status,
        }),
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
        services.attendance.invitations.setRsvp(await as(o.by), {
          invitationId: o.invitation,
          to: o.to,
          ...(o.reason ? { reason: o.reason } : {}),
        }),
      ),
    );
}
