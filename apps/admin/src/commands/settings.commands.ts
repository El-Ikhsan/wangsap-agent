import type { Command } from 'commander';
import type { CommandContext } from '../cli/command-context';

/** Saklar runtime. */
export function registerSettingsCommands(program: Command, { run, as, services }: CommandContext) {
  program
    .command('settings:set')
    .description('mis. --key llm.enabled --value true')
    .requiredOption('--key <key>')
    .requiredOption('--value <json>')
    .option('--bot <uuid>', 'kosong = global')
    .requiredOption('--by <email>')
    .action(
      run(async (o: { key: string; value: string; bot?: string; by: string }) =>
        services.settings.settings.setSetting(await as(o.by), {
          key: o.key,
          value: o.value,
          ...(o.bot ? { botId: o.bot } : {}),
        }),
      ),
    );
}
