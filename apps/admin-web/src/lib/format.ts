/**
 * Format tanggal/jam. Semua tanggal bisnis dalam Asia/Jakarta (WIB), apa pun zona perangkat.
 * Tanggal "YYYY-MM-DD" dianggap tanggal kalender Jakarta.
 */
const TZ = 'Asia/Jakarta';

const dateFmt = new Intl.DateTimeFormat('id-ID', {
  timeZone: TZ,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const timeFmt = new Intl.DateTimeFormat('id-ID', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const ymdFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const toDate = (d: Date | string) => (typeof d === 'string' ? new Date(d) : d);

/** "Sen, 1 Des 2026" */
export const formatDate = (d: Date | string) => dateFmt.format(toDate(d));
/** "09.00 WIB" */
export const formatTime = (d: Date | string) => `${timeFmt.format(toDate(d))} WIB`;
/** "Sen, 1 Des 2026 · 09.00 WIB" */
export const formatDateTime = (d: Date | string) => `${formatDate(d)} · ${formatTime(d)}`;

/** Tanggal kalender Jakarta "YYYY-MM-DD" dari sebuah instant. */
export const jakartaYmd = (d: Date = new Date()) => ymdFmt.format(d);

/** Geser tanggal kalender "YYYY-MM-DD" sebanyak n hari. */
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "2026-12-01" → "Sen, 1 Des 2026" (tanggal kalender, bukan instant). */
export const formatYmd = (ymd: string) => formatDate(new Date(`${ymd}T12:00:00+07:00`));

/** Tanggal + jam (WIB) dari form → ISO dengan zona, mis. "2026-12-01T09:00:00+07:00". */
export const jakartaIso = (ymd: string, hhmm: string) => `${ymd}T${hhmm}:00+07:00`;

/** "YYYY-MM-DD" valid? */
export const isYmd = (s: string | null | undefined): s is string =>
  !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime());

/**
 * Waktu singkat untuk daftar chat: "baru saja", "5 mnt", "3 jam", "Kemarin", lalu tanggal.
 * `now` disuntik agar bisa dites.
 */
export function formatRelative(d: Date | string, now: Date = new Date()): string {
  const t = toDate(d);
  const min = Math.floor((now.getTime() - t.getTime()) / 60_000);
  if (min < 1) return 'baru saja';
  if (min < 60) return `${min} mnt`;
  if (jakartaYmd(t) === jakartaYmd(now)) return `${Math.floor(min / 60)} jam`;
  if (jakartaYmd(t) === addDays(jakartaYmd(now), -1)) return 'Kemarin';
  return formatDate(t);
}
