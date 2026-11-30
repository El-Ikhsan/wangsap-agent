import type { Logger } from '@recap/config';
import {
  type ChannelHandlers,
  type ChannelStore,
  type InboundEvent,
  type MessageStore,
  phoneFromJid,
} from '@recap/core';
import type { PgBoss } from 'pg-boss';
import qrcode from 'qrcode-terminal';

export const CLASSIFY_QUEUE = 'classify-message';

/** Menerjemahkan event channel → repository, lalu menjadwalkan klasifikasi di worker. */
export class InboundHandler {
  constructor(
    private readonly repos: {
      messages: MessageStore;
      channels: Pick<ChannelStore, 'recordConnection'>;
    },
    private readonly boss: PgBoss,
    private readonly log: Logger,
  ) {}

  handlers(): ChannelHandlers {
    return {
      onInbound: (e) => this.onInbound(e),
      onAck: (e) => this.repos.messages.updateDelivery(e),
      onConnection: async (waAccountId, s) => {
        if (s.state === 'qr') {
          this.log.warn(
            { waAccountId },
            'scan QR berikut dari WhatsApp di HP recruiter (Perangkat tertaut)',
          );
          qrcode.generate(s.qr, { small: true });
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
        if (s.loggedOut) this.log.error({ waAccountId }, 'nomor logout/banned — lihat runbook');
      },
    };
  }

  private async onInbound(e: InboundEvent) {
    const phoneE164 = phoneFromJid(e.fromJid);
    const lid = e.fromJid.endsWith('@lid') ? e.fromJid : null;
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
