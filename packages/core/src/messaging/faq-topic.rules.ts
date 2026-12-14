import type { PositionDetailField } from '../attendance';
import { normalizeText } from '../shared';

/**
 * Topik lowongan yang sumber kebenarannya form posisi, bukan FAQ. 'position' = nama posisi /
 * ketersediaan lowongan (judul & status dibuka).
 */
export type PositionTopic = 'position' | Exclude<PositionDetailField, 'notes'>;

/** Pola per topik — frasa spesifik supaya FAQ umum (jam interview, lokasi interview) tidak kena. */
const TOPIC_PATTERNS: [PositionTopic, RegExp][] = [
  ['salary', /\b(gaji\w*|upah|salary|bayaran|penghasilan|thr|honor)\b/],
  [
    'placement',
    /\b(penempatan|ditempatkan|lokasi kerja|tempat kerja|kerja di ?mana|kerjanya di ?mana|nama hotel|nama pt|nama perusahaan)\b/,
  ],
  [
    'requirements',
    /\b(syarat\w*|kualifikasi|kriteria|usia|umur|jenis kelamin|gender|pengalaman|sim|mengemudi|nyetir|menyetir|pendidikan|ijazah|lulusan|tinggi badan)\b/,
  ],
  ['workingHours', /\b(jam kerja|hari kerja|shift|libur|lembur|istirahat|off)\b/],
  ['benefits', /\b(fasilitas|tunjangan|bpjs|mess|asrama|uang makan|benefit|bonus|insentif)\b/],
  ['jobDescription', /\b(tugas|jobdesk|job desk|jobdesc|deskripsi pekerjaan|tanggung jawab)\b/],
  ['position', /\b(posisi|lowongan|loker|formasi)\b/],
];

/**
 * Topik lowongan yang dibahas sebuah FAQ (dari judul, contoh pertanyaan & kata kunci), atau null
 * untuk FAQ umum (berkas, dress code, cara melamar, …). FAQ yang memakai data jadwal
 * ({{slot.*}}) selalu umum — itu soal interview, bukan lowongan.
 *
 * Dipakai agar FAQ tidak bentrok dengan form lowongan: bila ada data lowongan, FAQ bertopik
 * lowongan tidak diberikan ke asisten (form lowongan yang berlaku), dan Admin UI menandainya.
 */
export function faqPositionTopic(f: {
  key: string;
  question?: string | null;
  keywords: readonly string[];
  body: string;
}): PositionTopic | null {
  if (/\{\{\s*slot\./.test(f.body)) return null;
  const text = normalizeText([f.key, f.question ?? '', ...f.keywords].join(' | '));
  for (const [topic, re] of TOPIC_PATTERNS) if (re.test(text)) return topic;
  return null;
}
