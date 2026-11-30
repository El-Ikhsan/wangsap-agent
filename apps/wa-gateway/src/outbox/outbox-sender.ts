import type { Logger } from '@recap/config';
import type { ChannelProvider } from '@recap/core';
import type { ClaimedOutbox, Repositories } from '@recap/db';

const POLL_MS = 2_000;
const MAX_ATTEMPTS = 5;

/**
 * Satu-satunya jalur pesan keluar. Rate limit sederhana: maksimal satu pesan per
 * channel per siklus + jeda acak. Atur ulang angka setelah pengamatan production.
 */
export class OutboxSender {
  private timer: NodeJS.Timeout | null = null;
  private busy = false;

  constructor(
    private readonly outbox: Repositories['outbox'],
    private readonly channel: ChannelProvider,
    private readonly log: Logger,
  ) {}

  start() {
    this.timer = setInterval(() => void this.tick(), POLL_MS);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const batch = await this.outbox.claimReady();
      for (const item of batch) {
        await sleep(1_500 + Math.random() * 3_500); // jeda acak antar pesan
        await this.send(item);
      }
    } catch (e) {
      this.log.error({ err: e }, 'outbox tick gagal');
    } finally {
      this.busy = false;
    }
  }

  private async send(item: ClaimedOutbox) {
    try {
      const { waMessageId } = await this.channel.sendText(
        item.wa_account_id,
        item.to_jid,
        item.body,
      );
      await this.outbox.markSent(item, waMessageId);
    } catch (e) {
      this.log.warn({ err: e, outboxId: item.id }, 'kirim gagal, dijadwalkan ulang');
      await this.outbox.markAttemptFailed(item.id, MAX_ATTEMPTS);
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
