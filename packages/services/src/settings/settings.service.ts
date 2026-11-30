import { assertCan, SETTINGS, type SettingsStore, type Viewer } from '@recap/core';
import { type ServiceContext, ValidationError } from '../shared';

const KNOWN_SETTINGS = new Map<string, unknown>(
  Object.values(SETTINGS).map((s) => [s.key, s.fallback]),
);

/** Hanya kunci yang dikenal core, dengan tipe nilai sama dengan nilai bawaannya. */
function validateSetting(key: string, value: unknown) {
  if (!KNOWN_SETTINGS.has(key)) {
    throw new ValidationError(
      `kunci pengaturan tidak dikenal: ${key} (pilihan: ${[...KNOWN_SETTINGS.keys()].join(', ')})`,
    );
  }
  const expected = typeof KNOWN_SETTINGS.get(key);
  if (typeof value !== expected || (expected === 'number' && !Number.isFinite(value))) {
    throw new ValidationError(`nilai ${key} harus bertipe ${expected}`);
  }
}

/** Saklar runtime (app_settings). Semua butuh settings:manage. */
export function createSettingsService(
  deps: { settings: Pick<SettingsStore, 'set' | 'list'> },
  ctx: ServiceContext,
) {
  /** API: nilai sudah berupa JSON. */
  const setSettingValue = async (
    viewer: Viewer,
    o: { key: string; value: unknown; botId?: string },
  ) => {
    assertCan(viewer, 'settings:manage');
    validateSetting(o.key, o.value);
    await deps.settings.set({
      key: o.key,
      value: o.value,
      actorId: viewer.recruiterId,
      source: ctx.source, // repository mencatat audit dalam transaksi yang sama
      ...(o.botId ? { botId: o.botId } : {}),
    });
  };

  return {
    async listSettings(viewer: Viewer) {
      assertCan(viewer, 'settings:manage');
      return deps.settings.list();
    },

    /** CLI: `value` berupa teks JSON; bila bukan JSON valid disimpan sebagai string apa adanya. */
    async setSetting(viewer: Viewer, o: { key: string; value: string; botId?: string }) {
      let value: unknown;
      try {
        value = JSON.parse(o.value);
      } catch {
        value = o.value;
      }
      await setSettingValue(viewer, { key: o.key, value, ...(o.botId ? { botId: o.botId } : {}) });
    },

    setSettingValue,
  };
}

export type SettingsService = ReturnType<typeof createSettingsService>;
