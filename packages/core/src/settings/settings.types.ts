import type { Uuid } from '../shared';

/** Satu baris pengaturan (botId null = global). */
export interface SettingRow {
  key: string;
  botId: Uuid | null;
  value: unknown;
  updatedAt: Date;
}
