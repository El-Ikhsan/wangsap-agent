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
