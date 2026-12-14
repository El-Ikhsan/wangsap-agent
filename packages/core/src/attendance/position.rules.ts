/** Batas kode posisi (kolom `positions.code`, dipakai slot, rekap, dan URL Admin UI). */
export const POSITION_CODE_MAX = 20;
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,19}$/;

export const isValidPositionCode = (code: string) => CODE_PATTERN.test(code);

/**
 * Kode posisi otomatis dari judul — pengguna cukup mengisi judul (ADR-17: operasi lewat UI).
 * "Concierge / Bell Boy" → "CONCIERGE-BELL-BOY"; bila sudah dipakai → "CONCIERGE-BELL-BOY-2", dst.
 * Kode tidak pernah berubah setelah dibuat, walau judulnya diganti.
 */
export function positionCodeFromTitle(title: string, taken: readonly string[]): string {
  const used = new Set(taken.map((c) => c.toUpperCase()));
  const base =
    title
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, POSITION_CODE_MAX)
      .replace(/-+$/, '') || 'POSISI';
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const head = base.slice(0, POSITION_CODE_MAX - suffix.length).replace(/-+$/, '');
    const code = `${head}${suffix}`;
    if (!used.has(code)) return code;
  }
}
