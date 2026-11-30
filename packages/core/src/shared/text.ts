/** Normalisasi teks bebas untuk pencocokan pola: huruf kecil, huruf berulang dirapatkan, tanpa tanda baca. */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/(.)\1{2,}/g, '$1') // "siaaap" → "siap"
    .replace(/[^\p{L}\p{N}?\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
