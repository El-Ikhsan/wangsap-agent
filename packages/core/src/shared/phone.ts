/**
 * Normalisasi nomor telepon Indonesia ke E.164 (+62...).
 * Mengembalikan null jika tidak valid — pemanggil wajib menangani.
 */
export function normalizePhone(raw: string, defaultCountryCode = '62'): string | null {
  let digits = raw.trim().replace(/[\s\-().]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = defaultCountryCode + digits.slice(1);
  else if (digits.startsWith('8')) digits = defaultCountryCode + digits;

  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  return `+${digits}`;
}

/**
 * Ambil nomor dari JID WhatsApp, mis. "6281234567890:12@s.whatsapp.net".
 * JID berbasis LID ("...@lid") tidak memuat nomor → kembalikan null.
 */
export function phoneFromJid(jid: string): string | null {
  const [user, server] = jid.split('@');
  if (!user || server !== 's.whatsapp.net') return null;
  const number = user.split(':')[0] ?? '';
  return normalizePhone(`+${number}`);
}

/** Samarkan nomor untuk tampilan/log: +62812****0001 */
export function maskPhone(e164: string): string {
  if (e164.length < 9) return '****';
  return `${e164.slice(0, 6)}****${e164.slice(-4)}`;
}
