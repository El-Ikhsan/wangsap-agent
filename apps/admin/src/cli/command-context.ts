import type { Services } from '@recap/services';

/** Yang dibutuhkan setiap perintah CLI; dirakit di index.ts (composition root). */
export interface CommandContext {
  services: Services;
  /** Bungkus aksi: cetak hasil JSON, pesan error ringkas + exit code 1, tutup koneksi DB. */
  run<T>(fn: (o: T) => Promise<unknown>): (o: T) => Promise<void>;
  seedDev(): Promise<unknown>;
}

export function commandContext(o: {
  services: Services;
  seedDev: () => Promise<unknown>;
  close: () => Promise<void>;
}): CommandContext {
  return {
    services: o.services,
    run:
      <T>(fn: (o: T) => Promise<unknown>) =>
      async (opts: T) => {
        try {
          const out = await fn(opts);
          if (out !== undefined) console.log(JSON.stringify(out, null, 2));
        } catch (e) {
          console.error('Gagal:', e instanceof Error ? e.message : e);
          process.exitCode = 1;
        } finally {
          await o.close();
        }
      },
    seedDev: o.seedDev,
  };
}
