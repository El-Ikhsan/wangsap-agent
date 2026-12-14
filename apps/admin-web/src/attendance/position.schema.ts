import { z } from 'zod';

const detail = z.string().trim().max(1000, 'Maksimal 1000 karakter');

/**
 * Form lowongan. Hanya kode & judul yang wajib; detail lain boleh kosong — asisten lalu
 * menjawab "akan diinformasikan saat interview".
 */
export const positionSchema = z.object({
  title: z.string().trim().min(1, 'Judul wajib diisi').max(120, 'Maksimal 120 karakter'),
  is_open: z.boolean(),
  placement: detail,
  salary: detail,
  requirements: detail,
  working_hours: detail,
  benefits: detail,
  job_description: detail,
  notes: detail,
});
export type PositionValues = z.infer<typeof positionSchema>;

export const DETAIL_FIELDS = [
  {
    name: 'placement',
    label: 'Penempatan',
    placeholder: 'mis. Surabaya, Hotel Bumi Surabaya (bintang 5)',
  },
  {
    name: 'salary',
    label: 'Gaji',
    placeholder: 'mis. Rp185.000 per hari kerja (±Rp3.700.000/bulan); tidak masuk tidak digaji',
  },
  {
    name: 'requirements',
    label: 'Syarat / kualifikasi',
    placeholder: 'mis. Laki-laki, maks. 35 tahun, bisa mengemudi mobil, berpengalaman di hotel',
  },
  {
    name: 'working_hours',
    label: 'Jam & hari kerja',
    placeholder: 'mis. 8 jam/hari + 1 jam istirahat, 20 hari kerja/bulan',
  },
  { name: 'benefits', label: 'Fasilitas / tunjangan', placeholder: 'mis. Makan 1x, BPJS' },
  {
    name: 'job_description',
    label: 'Tugas / deskripsi pekerjaan',
    placeholder: 'mis. Menyambut tamu, membawakan barang, valet parking',
  },
  {
    name: 'notes',
    label: 'Info lain',
    placeholder: 'Info lain yang boleh disampaikan ke kandidat',
  },
] as const satisfies readonly { name: keyof PositionValues; label: string; placeholder: string }[];
