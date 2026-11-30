import type { Logger } from '@recap/config';
import type { ChannelHandlers, ChannelProvider, InboundEvent } from '@recap/core';
import type { Repositories } from '@recap/db';
import makeWASocket, { DisconnectReason, type WAMessage, type WASocket } from 'baileys';
import { usePgAuthState } from './pg-auth-state';

type State = 'connecting' | 'qr' | 'open' | 'closed';

/** Implementasi ChannelProvider di atas Baileys. Satu socket per wa_account. */
export class BaileysProvider implements ChannelProvider {
  readonly kind = 'baileys' as const;
  private sockets = new Map<string, WASocket>();
  private states = new Map<string, State>();
  private stopping = new Set<string>();

  constructor(
    private readonly authStore: Repositories['waAuth'],
    private readonly encKey: Buffer,
    private readonly log: Logger,
  ) {}

  connectionStates(): Record<string, State> {
    return Object.fromEntries(this.states);
  }

  async start(waAccountId: string, h: ChannelHandlers): Promise<void> {
    this.stopping.delete(waAccountId);
    const { state, saveCreds } = await usePgAuthState(this.authStore, waAccountId, this.encKey);
    const sock = makeWASocket({ auth: state, markOnlineOnConnect: false });
    this.sockets.set(waAccountId, sock);
    this.states.set(waAccountId, 'connecting');

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (u) => {
      if (u.qr) {
        this.states.set(waAccountId, 'qr');
        await h.onConnection(waAccountId, { state: 'qr', qr: u.qr });
      }
      if (u.connection === 'open') {
        this.states.set(waAccountId, 'open');
        await h.onConnection(waAccountId, { state: 'open' });
      }
      if (u.connection === 'close') {
        this.states.set(waAccountId, 'closed');
        const code = (u.lastDisconnect?.error as { output?: { statusCode?: number } })?.output
          ?.statusCode;
        const loggedOut = code === DisconnectReason.loggedOut;
        await h.onConnection(waAccountId, { state: 'closed', reason: String(code), loggedOut });
        if (!loggedOut && !this.stopping.has(waAccountId)) {
          // Reconnect dengan jeda; event yang terlewat akan dikirim ulang → idempoten di DB.
          setTimeout(() => void this.start(waAccountId, h), 5_000);
        }
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify' && type !== 'append') return;
      for (const m of messages) {
        const e = this.toInbound(waAccountId, m);
        if (e) await h.onInbound(e);
      }
    });

    sock.ev.on('messages.update', async (updates) => {
      for (const u of updates) {
        const status = u.update.status;
        if (!u.key.id || status == null) continue;
        // Mapping status numerik Baileys → status kita (2=server ack, 3=delivered, 4=read)
        const mapped =
          status >= 4 ? 'read' : status === 3 ? 'delivered' : status === 2 ? 'sent' : null;
        if (mapped) await h.onAck({ waAccountId, waMessageId: u.key.id, status: mapped });
      }
    });
  }

  async stop(waAccountId: string): Promise<void> {
    this.stopping.add(waAccountId);
    this.sockets.get(waAccountId)?.end(undefined);
    this.sockets.delete(waAccountId);
  }

  async sendText(waAccountId: string, toJid: string, text: string) {
    const sock = this.sockets.get(waAccountId);
    if (!sock || this.states.get(waAccountId) !== 'open')
      throw new Error('channel tidak terhubung');
    const sent = await sock.sendMessage(toJid, { text });
    if (!sent?.key.id) throw new Error('tidak ada message id dari WhatsApp');
    return { waMessageId: sent.key.id };
  }

  private toInbound(waAccountId: string, m: WAMessage): InboundEvent | null {
    const jid = m.key.remoteJid;
    if (!jid || !m.key.id || jid.endsWith('@g.us') || jid === 'status@broadcast') return null;
    const msg = m.message;
    const text =
      msg?.conversation ?? msg?.extendedTextMessage?.text ?? msg?.imageMessage?.caption ?? null;
    const type: InboundEvent['type'] =
      msg?.conversation || msg?.extendedTextMessage
        ? 'text'
        : msg?.imageMessage
          ? 'image'
          : msg?.documentMessage
            ? 'document'
            : msg?.audioMessage
              ? 'audio'
              : msg?.locationMessage
                ? 'location'
                : msg?.stickerMessage
                  ? 'sticker'
                  : 'other';
    return {
      waAccountId,
      waMessageId: m.key.id,
      fromJid: jid,
      fromMe: Boolean(m.key.fromMe),
      type,
      text,
      timestamp: new Date(Number(m.messageTimestamp ?? Date.now() / 1000) * 1000),
      raw: m,
    };
  }
}
