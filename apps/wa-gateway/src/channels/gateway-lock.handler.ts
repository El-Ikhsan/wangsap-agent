import type { Logger } from '@recap/config';
import type { GatewayLock } from '@recap/core';

export interface AcquireOptions {
  /** Jumlah percobaan total. Default 15 × 2 detik ≈ 30 detik. */
  attempts?: number;
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Ambil kunci eksklusif wa-gateway, dengan menunggu sebentar: saat `tsx watch` me-restart atau
 * deploy ulang, proses lama mungkin belum selesai melepas kunci. Bila tetap dipegang proses lain,
 * kembalikan false — pemanggil WAJIB berhenti tanpa membuka koneksi WhatsApp.
 */
export async function acquireGatewayLock(
  lock: GatewayLock,
  log: Pick<Logger, 'info' | 'warn'>,
  opts: AcquireOptions = {},
): Promise<boolean> {
  const attempts = opts.attempts ?? 15;
  const delayMs = opts.delayMs ?? 2_000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  for (let i = 1; i <= attempts; i++) {
    if (await lock.tryAcquire()) {
      log.info('kunci wa-gateway didapat');
      return true;
    }
    if (i === 1) log.warn('wa-gateway lain sedang memegang kunci — menunggu dilepas');
    if (i < attempts) await sleep(delayMs);
  }
  return false;
}
