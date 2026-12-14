import type { Logger } from '@recap/config';
import {
  type ChannelHandlers,
  type ChannelStore,
  type InboundEvent,
  type MessageStore,
  phoneFromJid,
} from '@recap/core';
import type { PgBoss } from 'pg-boss';

export const CLASSIFY_QUEUE = 'classify-message';

/** Menerjemahkan event channel → repository, lalu menjadwalkan klasifikasi di worker. */
export class InboundHandler {
  constructor(
    private readonly repos: {
      messages: MessageStore;
      channels: Pick<ChannelStore, 'recordConnection' | 'relink'>;
    },
    private readonly boss: PgBoss,
    private readonly log: Logger,
  ) {}

  handlers(): ChannelHandlers {
    return {
      onInbound: (e) => this.onInbound(e),
      onAck: (e) => this.repos.messages.updateDelivery(e),
      onContacts: (items) =>
        this.repos.messages.updateSavedContacts(
          items.map((c) => ({
            phoneE164: c.jids.map(phoneFromJid).find((p) => p !== null) ?? null,
            lid: c.jids.find((j) => j.endsWith('@lid')) ?? null,
            savedName: c.savedName,
            username: c.username,
          })),
        ),
      onConnection: async (waAccountId, s) => {
        if (s.state === 'qr') {
          // QR ditampilkan di Admin UI (Nomor WhatsApp → Hubungkan), bukan di terminal.
          await this.repos.channels.recordConnection(waAccountId, { state: 'qr', qr: s.qr });
          this.log.info({ waAccountId }, 'QR baru tersedia di Admin UI');
          return;
        }
        if (s.state === 'open') {
          await this.repos.channels.recordConnection(waAccountId, { state: 'open' });
          return;
        }
        await this.repos.channels.recordConnection(waAccountId, {
          state: 'closed',
          error: `closed:${s.reason}${s.loggedOut ? ':logged_out' : ''}`,
        });
        if (s.loggedOut) {
          // Perangkat dilepas dari HP / sesi dicabut WhatsApp. Channel baru (nomor sama) dibuat
          // dalam status pending_qr → gateway menampilkan QR baru di Admin UI dalam ±5 detik.
          // Bila nomornya diblokir, admin memakai "Pindah nomor".
          const res = await this.repos.channels.relink({
            waAccountId,
            reason: `logged_out:${s.reason}`,
            actorId: null,
            source: 'system',
          });
          this.log.error(
            { waAccountId, newWaAccountId: res?.newWaAccountId },
            'nomor logout/terlepas — perlu scan QR ulang dari Admin UI (atau pindah nomor bila diblokir)',
          );
        }
      },
    };
  }

  private async onInbound(e: InboundEvent) {
    // Pesan dari alamat LID membawa JID nomor di altJid (dan sebaliknya): ambil keduanya supaya
    // balasan tetap tersambung ke kontak yang diundang lewat nomor telepon.
    const jids = [e.fromJid, e.altJid].filter((j): j is string => Boolean(j));
    const phoneE164 = jids.map(phoneFromJid).find((p) => p !== null) ?? null;
    const lid = jids.find((j) => j.endsWith('@lid')) ?? null;
    if (!phoneE164 && !lid) {
      this.log.warn({ waAccountId: e.waAccountId }, 'JID tidak dikenali, pesan diabaikan');
      return;
    }

    const saved = await this.repos.messages.saveInbound(e, { phoneE164, lid });

    // null = duplikat (redeliver) → abaikan. Hanya pesan kandidat berisi teks yang diklasifikasi.
    if (saved && !e.fromMe && e.text) {
      await this.boss.send(
        CLASSIFY_QUEUE,
        { messageId: saved.messageId, botId: saved.botId, contactId: saved.contactId },
        { singletonKey: saved.messageId, retryLimit: 3 },
      );
    }
  }
}
