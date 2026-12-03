import type { Command } from 'commander';
import type { CommandContext } from '../cli/command-context';
import { promptHidden } from '../cli/password-prompt';

/** Bootstrap & pemulihan akses Admin UI (satu-satunya hal yang tidak bisa dari UI itu sendiri). */
export function registerAccessCommands(program: Command, { run, services }: CommandContext) {
  program
    .command('user:create-admin')
    .description('buat akun admin pertama (password diminta lewat prompt)')
    .requiredOption('--email <email>')
    .option('--name <name>', 'nama tampilan', 'Admin')
    .action(
      run(async (o: { email: string; name: string }) => {
        const password = await promptHidden('Password: ');
        const again = await promptHidden('Ulangi password: ');
        if (password !== again) throw new Error('password tidak sama');
        const r = await services.access.auth.createAdmin({
          name: o.name,
          email: o.email,
          password,
        });
        console.log(`Admin ${r.email} dibuat. Login di Admin UI, lalu kelola semuanya dari sana.`);
      }),
    );
  program
    .command('user:set-password')
    .description(
      'pemulihan: set/reset password login Admin UI (lewat prompt); semua sesi lama dicabut',
    )
    .requiredOption('--email <email>')
    .action(
      run(async (o: { email: string }) => {
        const password = await promptHidden('Password baru: ');
        const again = await promptHidden('Ulangi password: ');
        if (password !== again) throw new Error('password tidak sama');
        const r = await services.access.auth.setPassword(o.email, password);
        console.log(`Password diset untuk ${o.email}; ${r.revokedSessions} sesi lama dicabut.`);
      }),
    );
  program
    .command('user:revoke-sessions')
    .description('cabut semua sesi login Admin UI milik user (paksa login ulang)')
    .requiredOption('--email <email>')
    .action(
      run(async (o: { email: string }) => {
        const r = await services.access.auth.revokeAllSessions(o.email);
        console.log(`${r.revokedSessions} sesi dicabut untuk ${o.email}.`);
      }),
    );
}
