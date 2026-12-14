import type { AgentProfile } from './messaging.types';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_NAMES = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'] as const;

/** Hari (1=Senin..7=Minggu) & menit-dalam-hari pada zona Asia/Jakarta. */
function jakartaClock(now: Date): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')) + 1;
  const hour = Number(get('hour')) % 24;
  return { day, minutes: hour * 60 + Number(get('minute')) };
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':');
  return Number(h) * 60 + Number(m);
};

/** Sedang jam kerja (WIB) menurut profil? */
export function isWorkingTime(
  p: Pick<AgentProfile, 'workDays' | 'workStart' | 'workEnd'>,
  now: Date,
) {
  const { day, minutes } = jakartaClock(now);
  return (
    p.workDays.includes(day) && minutes >= toMinutes(p.workStart) && minutes < toMinutes(p.workEnd)
  );
}

/**
 * `since` dan `now` berada di rentang luar jam kerja yang sama (malam/hari libur yang sama,
 * belum ada jam kerja di antaranya). Dicek per 15 menit; lebih dari 4 hari → false.
 */
export function sameOffHoursPeriod(
  p: Pick<AgentProfile, 'workDays' | 'workStart' | 'workEnd'>,
  since: Date,
  now: Date,
): boolean {
  const step = 15 * 60_000;
  if (now.getTime() < since.getTime() || now.getTime() - since.getTime() > 4 * 86_400_000)
    return false;
  for (let t = since.getTime(); t < now.getTime(); t += step)
    if (isWorkingTime(p, new Date(t))) return false;
  return !isWorkingTime(p, now);
}

/**
 * Kapan recruiter bisa menindaklanjuti, untuk teks "di luar jam kerja":
 * "nanti" (hari kerja ini, sebelum jam mulai), "besok", atau nama hari ("Senin").
 */
export function nextWorkingLabel(
  p: Pick<AgentProfile, 'workDays' | 'workStart'>,
  now: Date,
): string {
  if (p.workDays.length === 0) return 'secepatnya';
  const { day, minutes } = jakartaClock(now);
  if (p.workDays.includes(day) && minutes < toMinutes(p.workStart)) return 'nanti pagi';
  for (let i = 1; i <= 7; i++) {
    const d = ((day - 1 + i) % 7) + 1;
    if (p.workDays.includes(d)) return i === 1 ? 'besok' : `hari ${DAY_NAMES[d]}`;
  }
  return 'secepatnya';
}

/** Teks balasan tunggu sesuai jam kerja, placeholder sudah diisi. */
export function holdingMessage(p: AgentProfile, now: Date): string {
  if (isWorkingTime(p, now)) return p.holdingInHours;
  return p.holdingOffHours.replaceAll('{{hari_kerja_berikutnya}}', nextWorkingLabel(p, now));
}

/**
 * Validasi nilai 'agent.profile' dari luar (Admin UI). Mengembalikan profil yang sudah
 * dirapikan, atau pesan error berbahasa Indonesia.
 */
export function parseAgentProfile(
  v: unknown,
): { ok: true; value: AgentProfile } | { ok: false; error: string } {
  if (!v || typeof v !== 'object' || Array.isArray(v))
    return { ok: false, error: 'profil harus objek' };
  const o = v as Record<string, unknown>;
  const str = (k: string, max: number, required: boolean): string | null => {
    const x = o[k];
    if (typeof x !== 'string') return null;
    const t = x.trim();
    if ((required && !t) || t.length > max) return null;
    return t;
  };
  if (typeof o.enabled !== 'boolean') return { ok: false, error: 'enabled harus true/false' };
  const senderName = str('senderName', 60, true);
  if (senderName === null) return { ok: false, error: 'nama pengirim wajib (maks. 60 karakter)' };
  const company = str('company', 120, false);
  if (company === null) return { ok: false, error: 'nama perusahaan maks. 120 karakter' };
  const style = str('style', 500, true);
  if (style === null) return { ok: false, error: 'gaya bahasa wajib (maks. 500 karakter)' };
  const days = o.workDays;
  if (
    !Array.isArray(days) ||
    !days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7) ||
    new Set(days).size !== days.length
  )
    return { ok: false, error: 'hari kerja harus daftar angka 1 (Senin) – 7 (Minggu)' };
  const workStart = str('workStart', 5, true);
  const workEnd = str('workEnd', 5, true);
  if (!workStart || !workEnd || !HHMM.test(workStart) || !HHMM.test(workEnd))
    return { ok: false, error: 'jam kerja harus format HH:MM' };
  if (toMinutes(workStart) >= toMinutes(workEnd))
    return { ok: false, error: 'jam mulai harus sebelum jam selesai' };
  const holdingInHours = str('holdingInHours', 500, true);
  const holdingOffHours = str('holdingOffHours', 500, true);
  if (!holdingInHours || !holdingOffHours)
    return { ok: false, error: 'pesan tunggu wajib diisi (maks. 500 karakter)' };
  return {
    ok: true,
    value: {
      enabled: o.enabled,
      senderName,
      company,
      style,
      workDays: [...(days as number[])].sort((a, b) => a - b),
      workStart,
      workEnd,
      holdingInHours,
      holdingOffHours,
    },
  };
}
