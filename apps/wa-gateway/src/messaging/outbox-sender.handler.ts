import type { Logger } from '@recap/config';
import { type ChannelProvider, type ClaimedOutbox, type OutboxStore, typingMs } from '@recap/core';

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
    private readonly outbox: OutboxStore,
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
    // Recruiter keburu membalas sejak balasan asisten diantrekan → jangan menimpali.
    if (
      item.kind === 'agent' &&
      (await this.outbox.humanReplySince(item.conversation_id, new Date(item.created_at)))
    ) {
      await this.outbox.markCancelled(item.id);
      this.log.info({ outboxId: item.id }, 'balasan asisten dibatalkan — recruiter sudah membalas');
      return;
    }
    // Kandidat mengirim pesan baru sebelum balasan asisten terkirim (mis. meralat "tidak bisa"
    // → "bisa lagi") → balasan lama basi; job asisten untuk pesan terbaru yang memutuskan.
    if (
      item.kind === 'agent' &&
      (await this.outbox.inboundSince(item.conversation_id, new Date(item.created_at)))
    ) {
      await this.outbox.markCancelled(item.id);
      this.log.info(
        { outboxId: item.id },
        'balasan asisten dibatalkan — kandidat mengirim pesan baru',
      );
      return;
    }
    // Balasan asisten/recruiter & item 'read': buka chat dulu (centang biru) seperti orang.
    if (item.kind === 'read' || item.kind === 'agent' || item.kind === 'manual') {
      const justRead = await this.readChat(item);
      if (item.kind === 'read') {
        await this.outbox.markDone(item.id);
        return;
      }
      if (justRead) await sleep(1_500 + Math.random() * 2_500); // baca dulu, baru mengetik
    }
    try {
      const { waMessageId } = await this.channel.sendText(
        item.wa_account_id,
        item.to_jid,
        item.body,
        item.kind === 'agent' ? { typingMs: typingMs(item.body, Math.random()) } : {},
      );
      await this.outbox.markSent(item, waMessageId);
    } catch (e) {
      this.log.warn({ err: e, outboxId: item.id }, 'kirim gagal, dijadwalkan ulang');
      await this.outbox.markAttemptFailed(item.id, MAX_ATTEMPTS);
    }
  }

  /** Tandai pesan masuk yang belum dibaca; true bila ada yang baru dibaca. Gagal → tidak fatal. */
  private async readChat(item: ClaimedOutbox): Promise<boolean> {
    try {
      const unread = await this.outbox.unreadInbound(item.conversation_id);
      if (unread.length === 0) return false;
      await this.channel.markRead(
        item.wa_account_id,
        unread.map((u) => ({ remoteJid: u.remoteJid ?? item.to_jid, id: u.waMessageId })),
      );
      await this.outbox.markInboundRead(unread.map((u) => u.id));
      return true;
    } catch (e) {
      this.log.warn({ err: e, outboxId: item.id }, 'gagal menandai chat dibaca');
      return false;
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
