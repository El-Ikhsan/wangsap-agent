import type { WaAuthStore } from '@recap/core';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../client';
import { waAuthState } from '../../schema';

/** Penyimpanan auth state Baileys (nilai sudah terenkripsi oleh pemanggil). */
export class WaAuthRepository implements WaAuthStore {
  constructor(private readonly db: Db) {}

  async get(waAccountId: string, key: string): Promise<Buffer | null> {
    const [row] = await this.db
      .select({ v: waAuthState.valueEnc })
      .from(waAuthState)
      .where(and(eq(waAuthState.waAccountId, waAccountId), eq(waAuthState.key, key)));
    return row?.v ?? null;
  }

  async put(waAccountId: string, key: string, valueEnc: Buffer) {
    await this.db
      .insert(waAuthState)
      .values({ waAccountId, key, valueEnc, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: [waAuthState.waAccountId, waAuthState.key],
        set: { valueEnc, updatedAt: new Date() },
      });
  }

  async delete(waAccountId: string, key: string) {
    await this.db
      .delete(waAuthState)
      .where(and(eq(waAuthState.waAccountId, waAccountId), eq(waAuthState.key, key)));
  }
}
