import { normalizeText } from '../shared';

const QUESTION_WORDS =
  /\b(apa|apakah|bagaimana|gimana|gmn|kapan|dimana|di mana|mana|berapa|brp|boleh|bisa|bisakah|perlu|harus|kenapa|mengapa|siapa)\b/;

/** Heuristik ringan "pesan ini bertanya?" — dipakai bila LLM mati. */
export function looksLikeQuestion(text: string): boolean {
  if (text.includes('?')) return true;
  return QUESTION_WORDS.test(normalizeText(text));
}

/**
 * Jeda sebelum balasan dikirim agar terasa seperti diketik manusia:
 * ±8 detik + 1 detik per ~6 karakter + acak 0–10 detik, dibatasi 10–60 detik.
 * `rand` ∈ [0,1) (disuntik agar bisa dites).
 */
export function humanReplyDelayMs(text: string, rand: number): number {
  const s = 8 + text.length / 6 + rand * 10;
  return Math.round(Math.min(60, Math.max(10, s)) * 1000);
}

/** Jeda sebelum chat "dibuka" (centang biru) sesudah asisten memproses pesan: 3–15 detik. */
export function readDelayMs(rand: number): number {
  return Math.round((3 + rand * 12) * 1000);
}

/** Lama status "sedang mengetik" sebelum pesan terkirim: ±40 ms/karakter, 2–9 detik. */
export function typingMs(text: string, rand: number): number {
  const ms = 1500 + text.length * 40 + rand * 1500;
  return Math.round(Math.min(9000, Math.max(2000, ms)));
}

/** Rapikan teks balasan LLM sebelum dikirim; null bila tidak layak kirim. */
export function sanitizeAgentText(text: string): string | null {
  const t = text
    .replace(/\r/g, '')
    .replace(/\*\*(.+?)\*\*/g, '*$1*') // markdown tebal → format WhatsApp
    .replace(/^#+\s*/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!t || t.length > 1000) return null;
  // Placeholder template yang tidak terisi tidak boleh sampai ke kandidat.
  if (/\{\{.*?\}\}/.test(t)) return null;
  return t;
}
