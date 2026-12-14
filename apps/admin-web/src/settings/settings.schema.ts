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
    label: 'AI Gemini (asisten & klasifikasi)',
    help: 'Asisten memakai Gemini untuk memahami chat dan menyusun balasan dari FAQ & jadwal. Saat OFF, asisten hanya menjawab lewat kata kunci FAQ dan meneruskan sisanya ke recruiter.',
    confirmEnable:
      'Isi chat dan nama kandidat, FAQ, serta data jadwal akan dikirim ke Google (Gemini) untuk menyusun balasan. Nomor telepon tidak dikirim. Pastikan hal ini sesuai kebijakan privasi perusahaan.',
  },
  [SETTINGS.mlEnabled.key]: {
    kind: 'boolean',
    label: 'Klasifikasi dengan model lokal (ML)',
    help: 'Memakai model yang berjalan di server sendiri (tanpa mengirim data ke luar).',
  },
  [SETTINGS.agentAutoResumeHours.key]: {
    kind: 'number',
    label: 'AI aktif lagi otomatis setelah',
    help: 'Membalas manual (dari dashboard atau langsung dari WhatsApp) menonaktifkan AI di chat itu. Sesudah sekian jam tanpa balasan manual, AI aktif lagi sendiri. 0 = hanya lewat tombol "Aktifkan AI".',
    min: 0,
    max: 168,
    step: 1,
    unit: 'jam',
  },
  [SETTINGS.minConfidence.key]: {
    kind: 'number',
    label: 'Batas keyakinan klasifikasi',
    help: 'Status hanya diubah otomatis bila keyakinan ≥ nilai ini; di bawahnya masuk antrean review. Makin tinggi = makin hati-hati.',
    min: 0.5,
    max: 1,
    step: 0.01,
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
