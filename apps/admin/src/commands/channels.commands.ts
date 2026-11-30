import type { Command } from 'commander';
import type { CommandContext } from '../cli/command-context';

/** Bot & nomor WA. */
export function registerChannelsCommands(program: Command, { run, as, services }: CommandContext) {
  program
    .command('bot:create')
    .requiredOption('--name <name>')
    .requiredOption('--owner <email>', 'email recruiter pemilik')
    .requiredOption('--phone <phone>')
    .action(
      run((o: { name: string; owner: string; phone: string }) =>
        services.channels.channels.createBot({ name: o.name, ownerEmail: o.owner, phone: o.phone }),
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
        services.channels.channels.moveBotToNumber(await as(o.by), {
          botId: o.bot,
          phone: o.phone,
          reason: o.reason,
        }),
      ),
    );
}
