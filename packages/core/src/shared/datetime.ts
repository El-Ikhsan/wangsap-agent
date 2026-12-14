/** Format tanggal-jam bisnis (Asia/Jakarta) untuk teks ke kandidat, mis. "Selasa, 1 Desember 09.00 WIB". */
export function formatJakarta(d: Date): string {
  return `${new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)} WIB`;
}

/** Hari & tanggal (Asia/Jakarta) untuk undangan, mis. "Selasa, 8 Desember 2026". */
export function formatJakartaDate(d: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

/** Jam (Asia/Jakarta) untuk undangan, mis. "10.00 WIB". */
export function formatJakartaTime(d: Date): string {
  const t = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
  return `${t.replace(':', '.')} WIB`;
}
