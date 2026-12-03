import type { Command } from 'commander';
import type { CommandContext } from '../cli/command-context';

/** Perintah khusus development. */
export function registerDevCommands(program: Command, { run, seedDev }: CommandContext) {
  program
    .command('seed:dev')
    .description('development saja: isi data contoh (akun, posisi, template, pengaturan)')
    .action(run(() => seedDev()));
}
