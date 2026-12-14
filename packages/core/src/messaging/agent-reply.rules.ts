import { normalizeText } from '../shared';
import { sameOffHoursPeriod } from './agent-profile.rules';
import type { AgentProfile, AgentTurn } from './messaging.types';

const QUESTION_WORDS =
  /\b(apa|apakah|bagaimana|gimana|gmn|kapan|dimana|di mana|mana|berapa|brp|boleh|bisa|bisakah|perlu|harus|kenapa|mengapa|siapa)\b/;

/** Heuristik ringan "pesan ini bertanya?" — dipakai bila LLM mati. */
export function looksLikeQuestion(text: string): boolean {
  if (text.includes('?')) return true;
  return QUESTION_WORDS.test(normalizeText(text));
}

/**
 * Asisten sudah memberi tahu kandidat "di luar jam kerja" pada malam/hari libur ini
 * (mis. digabung dengan pertanyaan lanjutan) → saat diteruskan ke recruiter tidak perlu
 * pemberitahuan kedua.
 */
export function offHoursNoticeGiven(
  p: Pick<AgentProfile, 'workDays' | 'workStart' | 'workEnd'>,
  history: AgentTurn[],
  now: Date,
): boolean {
  return history.some(
    (t) =>
      t.from === 'assistant' &&
      /jam kerja/.test(normalizeText(t.text)) &&
      sameOffHoursPeriod(p, t.at, now),
  );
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

/**
 * Gaya bahasa profil menyebut panggilan untuk kandidat ("panggil Kak", "sapa Mas/Mbak", …)?
 * Tanpa itu asisten tidak memakai panggilan sama sekali (default).
 */
export function styleHasAddressTerm(style: string): boolean {
  return /\b(panggil\w*|sapa\w*|kak|kakak|mas|mbak|mba|pak|bapak|bu|ibu|sis|bro|gan|saudara\w*)\b/i.test(
    style,
  );
}

/**
 * Buang panggilan "Kak"/"Kakak" (kebiasaan LLM) bila gaya bahasa tidak meminta panggilan:
 * "Baik Kak, …" → "Baik, …", "…ya Kak 🙏" → "…ya 🙏", "Kak, lokasinya…" → "Lokasinya…".
 */
export function stripAddressTerm(text: string): string {
  return text
    .replace(/^\s*kak(ak)?\b[\s,!.]*(\p{L})?/giu, (_m, _a, c: string | undefined) =>
      c ? c.toUpperCase() : '',
    )
    .replace(/[ \t]*,?[ \t]+kak(ak)?\b(?=[\s,.!?:;)🙏]|$)/giu, '')
    .replace(/[ \t]+([,.!?])/g, '$1')
    .replace(/,([.!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ');
}

/** Penanda stiker/lampiran yang tidak boleh ditulis asisten: "[stiker]", "[mengirim foto …]". */
const ATTACHMENT_MARKER =
  /\[(?:mengirim[^\]]*|stiker[^\]]*|sticker[^\]]*)\]|\((?:stiker|sticker)[^)]*\)/giu;

/** Balasan tanpa kata/angka (hanya emoji atau penanda stiker) — bukan balasan teks. */
export function isTextlessReply(text: string): boolean {
  return !/[\p{L}\p{N}]/u.test(text.replace(ATTACHMENT_MARKER, ''));
}

/**
 * Rapikan teks balasan LLM sebelum dikirim; null bila tidak layak kirim.
 * Guardrail: asisten hanya membalas dengan teks — penanda stiker/lampiran dibuang, dan
 * panggilan "Kak" dibuang bila `style` (gaya bahasa profil) tidak menyebut panggilan.
 */
export function sanitizeAgentText(text: string, style?: string): string | null {
  let t = text
    .replace(/\r/g, '')
    .replace(ATTACHMENT_MARKER, '')
    .replace(/\*\*(.+?)\*\*/g, '*$1*') // markdown tebal → format WhatsApp
    .replace(/^#+\s*/gm, '');
  if (style !== undefined && !styleHasAddressTerm(style)) t = stripAddressTerm(t);
  t = t
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!t || t.length > 1000) return null;
  // Placeholder template yang tidak terisi tidak boleh sampai ke kandidat.
  if (/\{\{.*?\}\}/.test(t)) return null;
  // Isinya hanya emoji/tanda baca (mis. pengganti stiker) → tidak layak kirim.
  if (isTextlessReply(t)) return null;
  return t;
}
