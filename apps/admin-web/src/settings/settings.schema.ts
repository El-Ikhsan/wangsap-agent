import { SETTINGS } from '@recap/core';
import { z } from 'zod';

type Meta =
  | { kind: 'boolean'; label: string; help: string; confirmEnable?: string }
  | {
      kind: 'number';
      label: string;
      help: string;
      min: number;
      max: number;
      step: number;
      unit?: string;
    };

/** Penjelasan awam + batas nilai tiap pengaturan (kunci & nilai bawaan dari core). */
export const SETTING_META: Record<string, Meta> = {
  [SETTINGS.llmEnabled.key]: {
    kind: 'boolean',
    label: 'Klasifikasi dengan Gemini (AI Google)',
    help: 'Bila aturan sederhana tidak yakin, balasan kandidat dibaca AI Gemini untuk menebak maksudnya.',
    confirmEnable:
      'Isi pesan balasan kandidat akan dikirim ke Google (Gemini) untuk dianalisis. Nama dan nomor kandidat tidak dikirim. Pastikan hal ini sudah disetujui sesuai kebijakan privasi perusahaan.',
  },
  [SETTINGS.mlEnabled.key]: {
    kind: 'boolean',
    label: 'Klasifikasi dengan model lokal (ML)',
    help: 'Memakai model yang berjalan di server sendiri (tanpa mengirim data ke luar).',
  },
  [SETTINGS.autoReplyEnabled.key]: {
    kind: 'boolean',
    label: 'Balasan otomatis',
    help: 'Bot otomatis menjawab pertanyaan umum (lokasi, jam) dan mengirim konfirmasi.',
  },
  [SETTINGS.minConfidence.key]: {
    kind: 'number',
    label: 'Batas keyakinan klasifikasi',
    help: 'Status hanya diubah otomatis bila keyakinan ≥ nilai ini; di bawahnya masuk antrean review. Makin tinggi = makin hati-hati.',
    min: 0.5,
    max: 1,
    step: 0.01,
  },
  [SETTINGS.humanHoldMinutes.key]: {
    kind: 'number',
    label: 'Jeda setelah recruiter membalas manual',
    help: 'Balasan otomatis ditahan selama sekian menit setelah recruiter membalas sendiri dari HP.',
    min: 0,
    max: 240,
    step: 1,
    unit: 'menit',
  },
};

export const SETTING_KEYS = Object.values(SETTINGS).map((s) => s.key);
export const fallbackOf = (key: string): unknown =>
  Object.values(SETTINGS).find((s) => s.key === key)?.fallback;

/** Validasi nilai angka sesuai rentang kunci. */
export const numberSchema = (key: string) => {
  const m = SETTING_META[key];
  if (m?.kind !== 'number') throw new Error(`bukan pengaturan angka: ${key}`);
  return z.coerce
    .number({ error: 'Harus berupa angka' })
    .min(m.min, `Minimal ${m.min}`)
    .max(m.max, `Maksimal ${m.max}`);
};
