import {
  assertCan,
  type ChannelHealthStore,
  type ChannelStore,
  can,
  maskPhone,
  ownerScope,
  PermissionDeniedError,
  type RecruiterStore,
  type Viewer,
} from '@recap/core';
import {
  ConflictError,
  NotFoundError,
  phoneOrThrow,
  type ServiceContext,
  ValidationError,
} from '../shared';

/** QR Baileys berganti ±20 detik; yang lebih tua dari ini dianggap basi (gateway mati/tertunda). */
export const QR_FRESH_MS = 60_000;

/** Bot & nomor WA: buat bot, tautkan (QR), pindah nomor, kesehatan nomor. */
export function createChannelService(
  deps: {
    channels: Pick<
      ChannelStore,
      'createBot' | 'moveToNumber' | 'ownerOf' | 'linkState' | 'relink' | 'botUsingPhone'
    >;
    health: ChannelHealthStore;
    recruiters: Pick<RecruiterStore, 'findById'>;
  },
  ctx: ServiceContext,
) {
  async function ownerOrThrow(botId: string) {
    const ownerId = await deps.channels.ownerOf(botId);
    if (!ownerId) throw new NotFoundError(`bot ${botId} tidak ditemukan`);
    return ownerId;
  }

  async function assertPhoneFree(phoneE164: string) {
    const usedBy = await deps.channels.botUsingPhone(phoneE164);
    if (usedBy) {
      throw new ConflictError(`nomor ${maskPhone(phoneE164)} sudah dipakai bot "${usedBy}"`);
    }
  }

  return {
    /** Buat bot + channel pending_qr (channel:manage). Gateway menampilkan QR dalam ±5 detik. */
    async createBot(viewer: Viewer, o: { name: string; ownerId: string; phone: string }) {
      assertCan(viewer, 'channel:manage');
      const name = o.name.trim();
      if (!name) throw new ValidationError('nama bot wajib diisi');
      const owner = await deps.recruiters.findById(o.ownerId);
      if (!owner) throw new NotFoundError('pemilik bot tidak ditemukan');
      // Satu akun = satu bot WhatsApp (juga dijaga index unik bots_owner_unique).
      const owned = await deps.health.listBots(owner.id);
      if (owned.length > 0)
        throw new ConflictError(
          `${owner.name} sudah punya bot "${owned[0]?.name}" — satu akun satu bot`,
        );
      const phoneE164 = phoneOrThrow(o.phone);
      await assertPhoneFree(phoneE164);
      const res = await deps.channels.createBot({ name, ownerId: owner.id, phoneE164 });
      await ctx.audit(viewer, 'bot:create', {
        botId: res.botId,
        ownerId: owner.id,
        phone: maskPhone(phoneE164),
      });
      return res;
    },

    async moveBotToNumber(
      viewer: Viewer,
      o: { botId: string; phone: string; reason: 'banned' | 'retired' },
    ) {
      assertCan(viewer, 'channel:manage');
      const phoneE164 = phoneOrThrow(o.phone);
      await assertPhoneFree(phoneE164);
      return deps.channels.moveToNumber({
        botId: o.botId,
        phoneE164,
        reason: o.reason,
        actorId: viewer.recruiterId,
        source: ctx.source, // repository mencatat audit dalam transaksi yang sama
      });
    },

    /**
     * Status penautan + QR untuk dialog "Hubungkan WhatsApp". Hanya channel:manage dan pemilik bot
     * (yang memegang HP-nya) — QR memberi kuasa menautkan perangkat, jadi supervisor (lihat-saja)
     * tidak boleh. QR basi tidak dikirim.
     */
    async linkState(viewer: Viewer, botId: string) {
      const ownerId = await ownerOrThrow(botId);
      if (!can(viewer, 'channel:manage') && ownerId !== viewer.recruiterId) {
        throw new PermissionDeniedError('channel:manage');
      }
      const s = await deps.channels.linkState(botId);
      if (!s) return null;
      const fresh =
        s.status === 'pending_qr' &&
        s.qr !== null &&
        s.qrUpdatedAt !== null &&
        ctx.clock.now().getTime() - s.qrUpdatedAt.getTime() < QR_FRESH_MS;
      return {
        status: s.status,
        phoneMasked: maskPhone(s.phoneE164),
        qr: fresh ? s.qr : null,
        qrUpdatedAt: fresh ? s.qrUpdatedAt : null,
        lastConnectedAt: s.lastConnectedAt,
        lastError: s.lastError,
      };
    },

    /** Tautkan ulang nomor yang sama (perangkat terlepas / ganti HP) — channel:manage. */
    async relinkBot(viewer: Viewer, botId: string) {
      assertCan(viewer, 'channel:manage');
      await ownerOrThrow(botId);
      const s = await deps.channels.linkState(botId);
      if (!s) throw new NotFoundError('bot tidak punya nomor aktif — pakai "Pindah nomor"');
      const res = await deps.channels.relink({
        waAccountId: s.waAccountId,
        reason: 'ditautkan ulang dari Admin UI',
        actorId: viewer.recruiterId,
        source: ctx.source,
      });
      if (!res) throw new ConflictError('nomor berubah bersamaan, muat ulang halaman');
      return res;
    },

    /** Scope dari Viewer (health:own/all), bukan dari parameter client. */
    botHealth: async (viewer: Viewer) => deps.health.botHealth(ownerScope(viewer, 'health')),

    /** Daftar bot (nomor tersamar) dalam scope health:own/all — halaman Nomor WA & dropdown bot. */
    listBots: async (viewer: Viewer) => deps.health.listBots(ownerScope(viewer, 'health')),
  };
}

export type ChannelService = ReturnType<typeof createChannelService>;
