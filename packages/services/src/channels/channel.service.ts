import {
  assertCan,
  type ChannelHealthStore,
  type ChannelStore,
  ownerScope,
  type RecruiterStore,
  type Viewer,
} from '@recap/core';
import { NotFoundError, phoneOrThrow, type ServiceContext } from '../shared';

/** Bot & nomor WA: buat bot, pindah nomor, kesehatan nomor. */
export function createChannelService(
  deps: {
    channels: Pick<ChannelStore, 'createBot' | 'moveToNumber'>;
    health: ChannelHealthStore;
    recruiters: Pick<RecruiterStore, 'findViewerByEmail'>;
  },
  ctx: ServiceContext,
) {
  return {
    /**
     * Buat bot untuk recruiter `ownerEmail`. Belum ada cek izin (perilaku lama dipertahankan;
     * lihat pertanyaan terbuka di revisi-01 Fase 1).
     */
    async createBot(o: { name: string; ownerEmail: string; phone: string }) {
      const owner = await deps.recruiters.findViewerByEmail(o.ownerEmail);
      if (!owner) throw new NotFoundError(`recruiter ${o.ownerEmail} tidak ditemukan`);
      return deps.channels.createBot({
        name: o.name,
        ownerId: owner.recruiterId,
        phoneE164: phoneOrThrow(o.phone),
      });
    },

    async moveBotToNumber(
      viewer: Viewer,
      o: { botId: string; phone: string; reason: 'banned' | 'retired' },
    ) {
      assertCan(viewer, 'channel:manage');
      return deps.channels.moveToNumber({
        botId: o.botId,
        phoneE164: phoneOrThrow(o.phone),
        reason: o.reason,
        actorId: viewer.recruiterId,
        source: ctx.source, // repository mencatat audit dalam transaksi yang sama
      });
    },

    /** Scope dari Viewer (health:own/all), bukan dari parameter client. */
    botHealth: async (viewer: Viewer) => deps.health.botHealth(ownerScope(viewer, 'health')),

    /** Daftar bot (nomor tersamar) dalam scope health:own/all — halaman Nomor WA & dropdown bot. */
    listBots: async (viewer: Viewer) => deps.health.listBots(ownerScope(viewer, 'health')),
  };
}

export type ChannelService = ReturnType<typeof createChannelService>;
