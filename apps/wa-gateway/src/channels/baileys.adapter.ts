import type { Logger } from '@recap/config';
import type { ChannelHandlers, ChannelProvider, InboundEvent, WaAuthStore } from '@recap/core';
import makeWASocket, {
  type Contact,
  DisconnectReason,
  fetchLatestWaWebVersion,
  type WAMessage,
  type WASocket,
  type WAVersion,
} from 'baileys';
import { buildLinkPreview } from './link-preview.adapter';
import { useWaAuthState } from './wa-auth-state.adapter';

/** Jeda percobaan ulang menyimpan pesan masuk saat DB terganggu sesaat (total ±45 detik). */
const INBOUND_RETRY_MS = [1_000, 3_000, 10_000, 30_000] as const;

type State = 'connecting' | 'qr' | 'open' | 'closed';

/** Implementasi ChannelProvider di atas Baileys. Satu socket per wa_account. */
export class BaileysProvider implements ChannelProvider {
  readonly kind = 'baileys' as const;
  private sockets = new Map<string, WASocket>();
  private states = new Map<string, State>();
  private stopping = new Set<string>();
  private version: Promise<WAVersion | undefined> | undefined;

  constructor(
    private readonly authStore: WaAuthStore,
    private readonly encKey: Buffer,
    private readonly log: Logger,
  ) {}

  connectionStates(): Record<string, State> {
    return Object.fromEntries(this.states);
  }

  /**
   * Jalankan handler event; gangguan sesaat (mis. Postgres menolak koneksi) dicoba ulang dengan
   * jeda, lalu dicatat — tidak boleh menjadi unhandled rejection yang mematikan gateway.
   */
  private async guard(
    label: string,
    fn: () => Promise<void>,
    retryDelaysMs: readonly number[] = [],
  ) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fn();
      } catch (err) {
        const wait = retryDelaysMs[attempt];
        if (wait === undefined) {
          this.log.error({ err, attempt }, `${label} gagal — dilewati`);
          return;
        }
        this.log.warn({ err, attempt, retryInMs: wait }, `${label} gagal — dicoba ulang`);
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }

  async start(waAccountId: string, h: ChannelHandlers): Promise<void> {
    this.stopping.delete(waAccountId);
    const { state, saveCreds } = await useWaAuthState(this.authStore, waAccountId, this.encKey);
    const version = await this.waWebVersion();
    const sock = makeWASocket({
      auth: state,
      markOnlineOnConnect: false,
      ...(version ? { version } : {}),
    });
    this.sockets.set(waAccountId, sock);
    this.states.set(waAccountId, 'connecting');

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (u) => {
      const qr = u.qr;
      if (qr) {
        this.states.set(waAccountId, 'qr');
        await this.guard('simpan QR', () => h.onConnection(waAccountId, { state: 'qr', qr }));
      }
      if (u.connection === 'open') {
        this.states.set(waAccountId, 'open');
        await this.guard('catat koneksi terbuka', () =>
          h.onConnection(waAccountId, { state: 'open' }),
        );
      }
      if (u.connection === 'close') {
        this.states.set(waAccountId, 'closed');
        const code = (u.lastDisconnect?.error as { output?: { statusCode?: number } })?.output
          ?.statusCode;
        const loggedOut = code === DisconnectReason.loggedOut;
        if (loggedOut) {
          // Kredensial tidak berlaku lagi; penautan ulang = channel baru (lihat InboundHandler).
          this.sockets.delete(waAccountId);
          this.states.delete(waAccountId);
        }
        // Gagal mencatat ke DB tidak boleh menggagalkan penyambungan ulang di bawah.
        await this.guard('catat koneksi tertutup', () =>
          h.onConnection(waAccountId, { state: 'closed', reason: String(code), loggedOut }),
        );
        if (!loggedOut && !this.stopping.has(waAccountId)) {
          // Reconnect dengan jeda; event yang terlewat akan dikirim ulang → idempoten di DB.
          // Juga setelah QR kedaluwarsa (408) → QR baru untuk Admin UI.
          setTimeout(() => {
            if (!this.stopping.has(waAccountId)) void this.start(waAccountId, h);
          }, 5_000);
        }
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify' && type !== 'append') return;
      for (const m of messages) {
        const e = this.toInbound(waAccountId, m);
        // Pesan masuk dicoba ulang lebih lama: kalau gagal disimpan, pesan kandidat hilang.
        if (e) await this.guard('simpan pesan masuk', () => h.onInbound(e), INBOUND_RETRY_MS);
      }
    });

    // Buku alamat nomor bot (sinkron WhatsApp): nama yang disimpan di HP & username (@…).
    // Pasif — hanya mendengarkan, tidak ada permintaan ke server WhatsApp.
    const onContacts = async (list: Partial<Contact>[]) => {
      const items = list
        .map((c) => ({
          waAccountId,
          jids: [c.id, c.lid, c.phoneNumber].filter((j): j is string => Boolean(j)),
          savedName: c.name ?? null,
          username: c.username ?? null,
        }))
        .filter((c) => c.jids.length > 0 && (c.savedName || c.username));
      if (items.length > 0) await this.guard('simpan kontak', () => h.onContacts(items));
    };
    sock.ev.on('contacts.upsert', onContacts);
    sock.ev.on('contacts.update', onContacts);

    sock.ev.on('messages.update', async (updates) => {
      for (const u of updates) {
        const status = u.update.status;
        if (!u.key.id || status == null) continue;
        // Mapping status numerik Baileys → status kita (2=server ack, 3=delivered, 4=read)
        const mapped =
          status >= 4 ? 'read' : status === 3 ? 'delivered' : status === 2 ? 'sent' : null;
        if (!mapped) continue;
        const ack = { waAccountId, waMessageId: u.key.id, status: mapped } as const;
        await this.guard('catat status kirim', () => h.onAck(ack));
      }
    });
  }

  /**
   * Versi WhatsApp Web terkini, diambil sekali per proses. Versi bawaan Baileys cepat usang dan
   * server WA lalu menolak koneksi ("Connection Failure") sebelum QR sempat dibuat.
   * Gagal mengambil → pakai versi bawaan Baileys.
   */
  private waWebVersion(): Promise<WAVersion | undefined> {
    this.version ??= fetchLatestWaWebVersion({ signal: AbortSignal.timeout(10_000) })
      .then((r) => {
        if (r.error) throw r.error;
        this.log.info({ version: r.version.join('.') }, 'versi WhatsApp Web');
        return r.version;
      })
      .catch((err: unknown) => {
        this.log.warn({ err }, 'gagal mengambil versi WhatsApp Web — memakai versi bawaan Baileys');
        this.version = undefined; // coba lagi saat reconnect berikutnya
        return undefined;
      });
    return this.version;
  }

  async stop(waAccountId: string): Promise<void> {
    this.stopping.add(waAccountId);
    this.sockets.get(waAccountId)?.end(undefined);
    this.sockets.delete(waAccountId);
    this.states.delete(waAccountId);
  }

  /** Channel yang sedang dijalankan provider ini (termasuk yang sedang reconnect). */
  runningIds(): string[] {
    return [...this.sockets.keys()];
  }

  private openSocket(waAccountId: string): WASocket {
    const sock = this.sockets.get(waAccountId);
    if (!sock || this.states.get(waAccountId) !== 'open')
      throw new Error('channel tidak terhubung');
    return sock;
  }

  async sendText(
    waAccountId: string,
    toJid: string,
    text: string,
    opts: { typingMs?: number } = {},
  ) {
    const sock = this.openSocket(waAccountId);
    // Siapkan pratinjau link (mis. peta Google Maps) dulu, seperti menunggu gambar muncul di HP.
    const linkPreview = await buildLinkPreview(text, sock.waUploadToServer, this.log);
    const typing = opts.typingMs ?? 0;
    if (typing > 0) {
      // "sedang mengetik…" seperti orang. Gagal presence tidak boleh menggagalkan kirim.
      try {
        await sock.sendPresenceUpdate('available');
        await sock.presenceSubscribe(toJid).catch(() => undefined);
        await sock.sendPresenceUpdate('composing', toJid);
        await new Promise((r) => setTimeout(r, typing));
        await sock.sendPresenceUpdate('paused', toJid);
      } catch (err) {
        this.log.debug({ err }, 'presence gagal — lanjut kirim');
      }
    }
    const sent = await sock.sendMessage(toJid, linkPreview ? { text, linkPreview } : { text });
    if (typing > 0) void sock.sendPresenceUpdate('unavailable').catch(() => undefined);
    if (!sent?.key.id) throw new Error('tidak ada message id dari WhatsApp');
    return { waMessageId: sent.key.id };
  }

  async markRead(waAccountId: string, keys: { remoteJid: string; id: string }[]) {
    if (keys.length === 0) return;
    const sock = this.openSocket(waAccountId);
    await sock.readMessages(keys.map((k) => ({ remoteJid: k.remoteJid, id: k.id, fromMe: false })));
  }

  private toInbound(waAccountId: string, m: WAMessage): InboundEvent | null {
    const jid = m.key.remoteJid;
    if (!jid || !m.key.id || jid.endsWith('@g.us') || jid === 'status@broadcast') return null;
    const msg = m.message;
    // Dokumen berketerangan (mis. CV + "dengan ini saya lampirkan…") dibungkus pesan terpisah.
    const doc = msg?.documentMessage ?? msg?.documentWithCaptionMessage?.message?.documentMessage;
    const text =
      msg?.conversation ??
      msg?.extendedTextMessage?.text ??
      msg?.imageMessage?.caption ??
      msg?.videoMessage?.caption ??
      doc?.caption ??
      null;
    const type: InboundEvent['type'] =
      msg?.conversation || msg?.extendedTextMessage
        ? 'text'
        : msg?.imageMessage
          ? 'image'
          : doc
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
      altJid: m.key.remoteJidAlt ?? null,
      fromMe: Boolean(m.key.fromMe),
      type,
      text,
      pushName: m.key.fromMe ? null : (m.pushName ?? null),
      username: m.key.remoteJidUsername ?? null,
      timestamp: new Date(Number(m.messageTimestamp ?? Date.now() / 1000) * 1000),
      raw: m,
    };
  }
}
