import {
  type AgentProfile,
  assertCan,
  assertCanActOn,
  type ChannelStore,
  DEFAULT_AGENT_PROFILE,
  type FaqEntry,
  type FaqStore,
  normalizeText,
  parseAgentProfile,
  SETTINGS,
  type SettingsStore,
  type Viewer,
} from '@recap/core';
import { ConflictError, NotFoundError, type ServiceContext, ValidationError } from '../shared';

const KEY = SETTINGS.agentProfile.key;

/** Sumber profil efektif: override bot, default global, atau bawaan aplikasi. */
export type ProfileSource = 'bot' | 'global' | 'default';

/**
 * Profil asisten & FAQ. Cakupan `botId`:
 *  - null  = default global / FAQ global → settings:manage (admin);
 *  - botId = bot tertentu → admin atau pemilik bot (izin invite:own/all).
 */
export function createAssistantService(
  deps: {
    settings: Pick<SettingsStore, 'set' | 'unset' | 'list'>;
    faq: FaqStore;
    channels: Pick<ChannelStore, 'ownerOf'>;
  },
  ctx: ServiceContext,
) {
  async function assertScope(viewer: Viewer, botId: string | null) {
    if (botId === null) return assertCan(viewer, 'settings:manage');
    const ownerId = await deps.channels.ownerOf(botId);
    if (!ownerId) throw new NotFoundError(`bot ${botId} tidak ditemukan`);
    assertCanActOn(viewer, 'invite', ownerId);
  }

  async function storedProfiles(botId: string | null) {
    const rows = (await deps.settings.list()).filter((r) => r.key === KEY);
    const pick = (id: string | null) => {
      const v = rows.find((r) => r.botId === id)?.value;
      const p = v === undefined ? null : parseAgentProfile(v);
      return p?.ok ? p.value : null;
    };
    return { global: pick(null), bot: botId ? pick(botId) : null };
  }

  function cleanFaq(o: {
    key: string;
    question?: string | null;
    keywords: string[];
    body: string;
  }) {
    const key = o.key.trim();
    const body = o.body.trim();
    if (!key || key.length > 80) throw new ValidationError('judul FAQ wajib (maks. 80 karakter)');
    if (!body || body.length > 2000)
      throw new ValidationError('jawaban wajib (maks. 2000 karakter)');
    const question = o.question?.trim() || null;
    if (question && question.length > 500) throw new ValidationError('contoh pertanyaan maks. 500');
    // Kata kunci dinormalisasi sama seperti pesan masuk supaya pencocokan aturan konsisten.
    const keywords = [...new Set(o.keywords.map(normalizeText).filter(Boolean))].slice(0, 30);
    return { key, question, keywords, body };
  }

  async function faqOrThrow(viewer: Viewer, id: string): Promise<FaqEntry> {
    const f = await deps.faq.get(id);
    if (!f) throw new NotFoundError('FAQ tidak ditemukan');
    await assertScope(viewer, f.botId);
    return f;
  }

  return {
    /** Profil efektif + asalnya (untuk menampilkan "memakai default global"). */
    async getProfile(
      viewer: Viewer,
      botId: string | null,
    ): Promise<{ profile: AgentProfile; source: ProfileSource }> {
      await assertScope(viewer, botId);
      const { global, bot } = await storedProfiles(botId);
      if (bot) return { profile: bot, source: 'bot' };
      if (global) return { profile: global, source: 'global' };
      return { profile: DEFAULT_AGENT_PROFILE, source: 'default' };
    },

    async saveProfile(viewer: Viewer, botId: string | null, value: unknown) {
      await assertScope(viewer, botId);
      const parsed = parseAgentProfile(value);
      if (!parsed.ok) throw new ValidationError(parsed.error);
      await deps.settings.set({
        key: KEY,
        value: parsed.value,
        actorId: viewer.recruiterId,
        source: ctx.source,
        ...(botId ? { botId } : {}),
      });
      return parsed.value;
    },

    /** Hapus profil khusus bot → kembali memakai default global. */
    async resetProfile(viewer: Viewer, botId: string) {
      await assertScope(viewer, botId);
      await deps.settings.unset({
        key: KEY,
        botId,
        actorId: viewer.recruiterId,
        source: ctx.source,
      });
    },

    async listFaq(viewer: Viewer, botId: string | null) {
      await assertScope(viewer, botId);
      return deps.faq.list(botId);
    },

    async createFaq(
      viewer: Viewer,
      botId: string | null,
      o: { key: string; question?: string | null; keywords: string[]; body: string },
    ) {
      await assertScope(viewer, botId);
      const clean = cleanFaq(o);
      if ((await deps.faq.list(botId)).some((f) => f.key.toLowerCase() === clean.key.toLowerCase()))
        throw new ConflictError(`FAQ "${clean.key}" sudah ada`);
      const id = await deps.faq.create({ botId, ...clean });
      await ctx.audit(viewer, 'faq:create', { faqId: id, botId });
      return { id };
    },

    async updateFaq(
      viewer: Viewer,
      id: string,
      o: { key: string; question?: string | null; keywords: string[]; body: string },
    ) {
      const f = await faqOrThrow(viewer, id);
      const clean = cleanFaq(o);
      const dup = (await deps.faq.list(f.botId)).some(
        (x) => x.id !== id && x.key.toLowerCase() === clean.key.toLowerCase(),
      );
      if (dup) throw new ConflictError(`FAQ "${clean.key}" sudah ada`);
      await deps.faq.update(id, clean);
      await ctx.audit(viewer, 'faq:update', { faqId: id, botId: f.botId });
    },

    async deleteFaq(viewer: Viewer, id: string) {
      const f = await faqOrThrow(viewer, id);
      await deps.faq.delete(id);
      await ctx.audit(viewer, 'faq:delete', { faqId: id, botId: f.botId });
    },
  };
}

export type AssistantService = ReturnType<typeof createAssistantService>;
