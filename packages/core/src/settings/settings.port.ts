import type { Uuid } from '../shared';
import type { SettingRow } from './settings.types';

/** Port baca: pengaturan per-bot menimpa global. */
export interface SettingsReader {
  get<T>(key: string, fallback: T, botId?: string): Promise<T>;
}

/** Port tulis (Admin UI/CLI); `set` mencatat audit dalam transaksi yang sama. */
export interface SettingsStore extends SettingsReader {
  set(o: {
    key: string;
    value: unknown;
    botId?: Uuid;
    actorId: Uuid;
    source?: 'admin' | 'ui';
  }): Promise<void>;
  /** Semua pengaturan (global + per bot) untuk halaman admin. */
  list(): Promise<SettingRow[]>;
  /** Hapus nilai (kembali ke global / bawaan); audit dalam transaksi yang sama. */
  unset(o: { key: string; botId?: Uuid; actorId: Uuid; source?: 'admin' | 'ui' }): Promise<void>;
}
