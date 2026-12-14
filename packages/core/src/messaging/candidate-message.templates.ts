/** Teks pesan ke kandidat ada di core (bukan di DB/app) supaya konsisten dan mudah dites. */
import { formatJakartaDate, formatJakartaTime } from '../shared';

/**
 * Template undangan bawaan (admin bisa menggantinya di Pengaturan, kunci `invitation.template`).
 * Recruiter cukup mengisi satu kolom "Pesan undangan" per slot: alamat & link Maps ditulis
 * langsung di teks; {{posisi}}, {{hari_tanggal}}, {{jam}}, {{nama}} diisi otomatis saat kirim.
 * Teks [dalam kurung siku] di bawah wajib diganti sebelum slot disimpan.
 */
export const DEFAULT_INVITATION_TEMPLATE = `*[UNDANGAN INTERVIEW TAHAP 1]*

Berdasarkan lamaran yang telah anda ajukan kepada kami, maka kami mengundang anda untuk menghadiri interview guna kebutuhan posisi *{{posisi}}*, yang mana proses interview akan dilaksanakan pada :

Hari/Tanggal : {{hari_tanggal}}
Pukul : {{jam}} (Sudah berada di tempat)
Tempat : [alamat lengkap]

[link Google Maps]

* Harap membawa berkas lamaran yang telah dicetak dan alat tulis
* Berpakaian rapi dan sopan serta bersepatu
* Jika menggunakan kendaraan pribadi harap dilengkapi dengan STNK

Sekian undangan interview dari kami

Selanjutnya kami memohon konfirmasi dari anda apakah bisa hadir atau tidak

Hormat kami,
Tim Recruitment`;

/** Isian yang tersedia di template undangan (untuk bantuan di Admin UI). */
export const INVITATION_PLACEHOLDERS = [
  { key: 'nama', label: 'Nama kandidat (kosong bila tidak diisi)' },
  { key: 'posisi', label: 'Judul lowongan' },
  { key: 'hari_tanggal', label: 'mis. Selasa, 8 Desember 2026' },
  { key: 'jam', label: 'mis. 10.00 WIB' },
] as const;

/** Penanda di template bawaan yang wajib diganti recruiter (mis. "[alamat lengkap]"). */
const UNFILLED = /\[(alamat lengkap|link Google Maps)\]/gi;

/** Penanda yang belum diganti di teks undangan — kosong = siap dikirim. */
export const unfilledInvitationParts = (text: string): string[] => [
  ...new Set([...text.matchAll(UNFILLED)].map((m) => m[0])),
];

/**
 * Pesan undangan ke kandidat dari template. Baris yang hanya berisi isian kosong (mis. {{maps}}
 * saat slot tanpa link) dibuang, dan baris kosong berlebih dirapikan.
 */
export function invitationMessage(o: {
  template?: string | undefined;
  name?: string | undefined;
  positionTitle: string;
  startsAt: Date;
  /** Hanya untuk template lama yang masih memakai {{lokasi}}. */
  location?: string | null | undefined;
}): string {
  const vars: Record<string, string> = {
    nama: o.name?.trim() ?? '',
    posisi: o.positionTitle,
    hari_tanggal: formatJakartaDate(o.startsAt),
    jam: formatJakartaTime(o.startsAt),
    lokasi: o.location?.trim() || '-',
  };
  const tpl = o.template?.trim() ? o.template : DEFAULT_INVITATION_TEMPLATE;
  const lines = tpl.split('\n').flatMap((line) => {
    const onlyPlaceholders = /^\s*(\{\{\s*[\w.]+\s*\}\}\s*)+$/.test(line);
    const out = renderTemplate(line, vars);
    return onlyPlaceholders && !out.trim() ? [] : [out.trimEnd()];
  });
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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
