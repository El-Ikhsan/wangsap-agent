import type { FaqEntry, FaqStore } from '@recap/core';
import { asc, eq, isNull } from 'drizzle-orm';
import type { Db } from '../../client';
import { replyTemplates } from '../../schema';

const cols = {
  id: replyTemplates.id,
  botId: replyTemplates.botId,
  key: replyTemplates.key,
  question: replyTemplates.question,
  keywords: replyTemplates.keywords,
  body: replyTemplates.body,
  updatedAt: replyTemplates.updatedAt,
};

/** FAQ (reply_templates) untuk Admin UI. Dibaca asisten lewat ConversationStore.templatesFor. */
export class FaqRepository implements FaqStore {
  constructor(private readonly db: Db) {}

  async list(botId: string | null): Promise<FaqEntry[]> {
    return this.db
      .select(cols)
      .from(replyTemplates)
      .where(botId ? eq(replyTemplates.botId, botId) : isNull(replyTemplates.botId))
      .orderBy(asc(replyTemplates.key));
  }

  async get(id: string): Promise<FaqEntry | null> {
    const [row] = await this.db.select(cols).from(replyTemplates).where(eq(replyTemplates.id, id));
    return row ?? null;
  }

  async create(o: Omit<FaqEntry, 'id' | 'updatedAt'>) {
    const [row] = await this.db
      .insert(replyTemplates)
      .values(o)
      .returning({ id: replyTemplates.id });
    return row!.id;
  }

  async update(id: string, o: Omit<FaqEntry, 'id' | 'updatedAt' | 'botId'>) {
    await this.db
      .update(replyTemplates)
      .set({ ...o, updatedAt: new Date() })
      .where(eq(replyTemplates.id, id));
  }

  async delete(id: string) {
    await this.db.delete(replyTemplates).where(eq(replyTemplates.id, id));
  }
}
