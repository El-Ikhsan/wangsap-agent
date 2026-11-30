/** Teks pesan ke kandidat ada di core (bukan di DB/app) supaya konsisten dan mudah dites. */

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

export function invitationMessage(o: {
  name?: string | undefined;
  positionCode: string;
  startsAt: Date;
  location: string | null;
}): string {
  const greet = o.name ? `Halo ${o.name}` : 'Halo';
  return (
    `${greet}, Anda diundang interview posisi ${o.positionCode} pada ${formatJakarta(o.startsAt)} ` +
    `di ${o.location ?? '-'}. Mohon balas "hadir" atau "tidak bisa". Terima kasih.`
  );
}

/** Isi placeholder {{nama}} pada template balasan. */
export function renderTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k: string) => vars[k] ?? '');
}

/** Cari template pertama yang kata kuncinya muncul di teks (teks sudah dinormalisasi). */
export function matchTemplate<T extends { keywords: string[] }>(
  normalizedText: string,
  templates: T[],
): T | undefined {
  return templates.find((t) => t.keywords.some((k) => normalizedText.includes(k)));
}
