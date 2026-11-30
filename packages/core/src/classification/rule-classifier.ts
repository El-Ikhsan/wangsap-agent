import type { ClassificationInput, ClassificationResult, IntentClassifier } from './classifier';

const DECLINE = [
  /\b(tidak|tdk|gak|ga|g|nggak|ngga|enggak|engga|gk)\s+(bisa|bs|dapat|dpt|hadir|datang|dtg|jadi)\b/,
  /\b(berhalangan|batal|membatalkan|mengundurkan diri|mundur)\b/,
];
const RESCHEDULE = [
  /\b(ganti|pindah|undur|mundurkan|ubah|reschedule)\s*(jadwal|hari|tanggal|tgl|jam|waktu)?\b/,
  /\b(hari|tanggal|tgl|jam|waktu)\s+lain\b/,
];
const QUESTION = [
  /\?/,
  /\b(di ?mana|lokasi\w*|alamat\w*|jam berapa|kapan|bawa apa|dress ?code|pakai(an)? apa|parkir|maps?|share ?loc)\b/,
];
/** Konfirmasi kuat: tetap dianggap konfirmasi meski ada pertanyaan. */
const STRONG_CONFIRM =
  /\b(siap|hadir|insya ?allah|insha ?allah|in ?sya ?allah|otw|konfirmasi|confirm|saya akan datang)\b/;
/** Konfirmasi lemah: hanya dihitung bila tidak ada pertanyaan. */
const WEAK_CONFIRM = /\b(bisa|oke|ok|okey|okay|oce|baik|iya|ya|y|sip|siip|datang|noted|mantap)\b/;

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/(.)\1{2,}/g, '$1') // "siaaap" → "siap"
    .replace(/[^\p{L}\p{N}?\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Klasifier berbasis aturan: gratis, deterministik, tanpa ML.
 * Menangani balasan pendek yang berpola; sisanya dilempar ke klasifier berikutnya.
 */
export class RuleClassifier implements IntentClassifier {
  readonly name = 'rules';

  async classify({ text }: ClassificationInput): Promise<ClassificationResult> {
    const t = normalizeText(text);
    const words = t.split(' ').filter(Boolean).length;
    const hasQuestion = QUESTION.some((r) => r.test(t));
    const base = { hasQuestion, classifier: this.name, model: 'rules-v1' };

    if (DECLINE.some((r) => r.test(t))) return { ...base, intent: 'decline', confidence: 0.95 };
    if (RESCHEDULE.some((r) => r.test(t)))
      return { ...base, intent: 'reschedule', confidence: 0.9 };

    const strong = STRONG_CONFIRM.test(t);
    if (hasQuestion) {
      // "siap kak, alamatnya di mana?" → konfirmasi + pertanyaan, tapi kurang pasti.
      if (strong) return { ...base, intent: 'confirm', confidence: 0.8 };
      return { ...base, intent: 'question', confidence: 0.9 };
    }
    if (strong || WEAK_CONFIRM.test(t)) {
      // Pesan pendek lebih bisa dipercaya; pesan panjang mungkin punya nuansa lain.
      return { ...base, intent: 'confirm', confidence: words <= 6 ? 0.95 : 0.7 };
    }
    return { ...base, intent: 'other', confidence: 0 };
  }
}
