import { normalizePhone } from '@recap/core';
import { z } from 'zod';
import { jakartaIso } from '@/lib/format';

/** Form buat slot. Tanggal & jam dalam WIB; tidak boleh di masa lalu. */
export const createSlotSchema = (now: () => Date = () => new Date()) =>
  z
    .object({
      position_code: z.string().min(1, 'Pilih posisi'),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pilih tanggal'),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Isi jam (HH:MM)'),
      location: z.string().trim().max(300, 'Lokasi maksimal 300 karakter'),
    })
    .refine((v) => new Date(jakartaIso(v.date, v.time)).getTime() > now().getTime(), {
      message: 'Jadwal tidak boleh di masa lalu',
      path: ['time'],
    });
export type CreateSlotValues = z.infer<ReturnType<typeof createSlotSchema>>;

/** Form undang kandidat. Nomor divalidasi dengan aturan yang sama seperti core (normalizePhone). */
export const inviteSchema = z.object({
  bot_id: z.string().min(1, 'Pilih bot pengirim'),
  phone: z
    .string()
    .trim()
    .min(1, 'Nomor HP wajib diisi')
    .refine((v) => normalizePhone(v) !== null, 'Nomor HP tidak valid (contoh: 0812 3456 7890)'),
  name: z.string().trim().max(100, 'Nama maksimal 100 karakter'),
});
export type InviteValues = z.infer<typeof inviteSchema>;
