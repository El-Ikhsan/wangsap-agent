import type { SettingRow, SettingsStore } from '@recap/core';
import { and, asc, eq, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '../../client';
import { appSettings, auditLog } from '../../schema';
import { NIL_UUID } from '../../schema/_helpers';

/**
 * Pengaturan per-bot menimpa pengaturan global.
 * Cache singkat (default 10 detik) supaya saklar dari UI/CLI terasa langsung
 * tanpa membebani DB di setiap pesan.
 */
export class SettingsRepository implements SettingsStore {
  private cache = new Map<string, { value: unknown; at: number }>();

  constructor(
    private readonly db: Db,
    private readonly ttlMs = 10_000,
  ) {}

  async get<T>(key: string, fallback: T, botId?: string): Promise<T> {
    const cacheKey = `${key}|${botId ?? '*'}`;
    const hit = this.cache.get(cacheKey);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.value as T;

    const rows = await this.db
      .select({ botId: appSettings.botId, value: appSettings.value })
      .from(appSettings)
      .where(
        and(
          eq(appSettings.key, key),
          botId
            ? or(eq(appSettings.botId, botId), isNull(appSettings.botId))
            : isNull(appSettings.botId),
        ),
      );
    const specific = rows.find((r) => r.botId !== null);
    const value = (specific ?? rows[0])?.value ?? fallback;
    this.cache.set(cacheKey, { value, at: Date.now() });
    return value as T;
  }

  /** Upsert berbasis index ekspresi (key + coalesce(bot_id)) → ditulis dengan SQL. */
  async set(o: {
    key: string;
    value: unknown;
    botId?: string;
    actorId: string;
    source?: 'admin' | 'ui';
  }) {
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`
        insert into app_settings (key, bot_id, value, updated_by)
        values (${o.key}, ${o.botId ?? null}, ${JSON.stringify(o.value)}::jsonb, ${o.actorId})
        on conflict (key, coalesce(bot_id, ${sql.raw(`'${NIL_UUID}'`)}::uuid))
        do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`);
      await tx.insert(auditLog).values({
        recruiterId: o.actorId,
        source: o.source ?? 'admin',
        action: 'settings:set',
        params: { key: o.key, value: o.value, botId: o.botId ?? null },
      });
    });
    this.cache.clear();
  }

  async unset(o: { key: string; botId?: string; actorId: string; source?: 'admin' | 'ui' }) {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(appSettings)
        .where(
          and(
            eq(appSettings.key, o.key),
            o.botId ? eq(appSettings.botId, o.botId) : isNull(appSettings.botId),
          ),
        );
      await tx.insert(auditLog).values({
        recruiterId: o.actorId,
        source: o.source ?? 'admin',
        action: 'settings:unset',
        params: { key: o.key, botId: o.botId ?? null },
      });
    });
    this.cache.clear();
  }

  /** Semua pengaturan (global + per bot) untuk halaman admin. */
  async list(): Promise<SettingRow[]> {
    return this.db
      .select({
        key: appSettings.key,
        botId: appSettings.botId,
        value: appSettings.value,
        updatedAt: appSettings.updatedAt,
      })
      .from(appSettings)
      .orderBy(asc(appSettings.key), asc(appSettings.botId));
  }
}
