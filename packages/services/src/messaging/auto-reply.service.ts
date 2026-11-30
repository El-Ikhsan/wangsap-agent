import {
  type ConversationStore,
  formatJakarta,
  matchTemplate,
  normalizeText,
  type OutboxStore,
  renderTemplate,
  SETTINGS,
  type SettingsReader,
} from '@recap/core';
import type { ServiceLogger } from '../shared';

/**
 * Tier 1: template berbasis kata kunci, diisi data slot (jam, lokasi).
 * Tidak cocok → eskalasi ke recruiter (Tier 3). Agent LLM (Tier 4) nanti ditambahkan di sini.
 */
export class AutoReplyService {
  constructor(
    private readonly repos: {
      conversations: ConversationStore;
      outbox: Pick<OutboxStore, 'enqueue'>;
    },
    private readonly settings: SettingsReader,
    private readonly log: ServiceLogger,
  ) {}

  async handleQuestion(conversationId: string, text: string, botId: string) {
    const { conversations, outbox } = this.repos;

    const enabled = await this.settings.get(
      SETTINGS.autoReplyEnabled.key,
      SETTINGS.autoReplyEnabled.fallback,
      botId,
    );
    if (!enabled) return conversations.escalate(conversationId, 'auto-reply dimatikan');

    // Tahan jika recruiter baru saja membalas manual dari HP.
    const holdMin = await this.settings.get(
      SETTINGS.humanHoldMinutes.key,
      SETTINGS.humanHoldMinutes.fallback,
      botId,
    );
    if (await conversations.hasRecentHumanReply(conversationId, holdMin)) return;

    const tpl = matchTemplate(normalizeText(text), await conversations.templatesFor(botId));
    if (!tpl) return conversations.escalate(conversationId, 'pertanyaan tidak cocok template');

    const slot = await conversations.upcomingSlot(conversationId);
    if (!slot) return conversations.escalate(conversationId, 'tidak ada jadwal aktif');

    await outbox.enqueue({
      conversationId,
      kind: 'template',
      templateKey: tpl.key,
      body: renderTemplate(tpl.body, {
        'slot.location': slot.location ?? '-',
        'slot.position': slot.positionCode,
        'slot.starts_at': formatJakarta(slot.startsAt),
      }),
    });
    this.log.info({ conversationId, template: tpl.key }, 'auto-reply dijadwalkan');
  }
}
