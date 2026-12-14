import { unfilledInvitationParts } from '@recap/core';
import { z } from 'zod';
import { jakartaIso } from '@/lib/format';

/** Form buat slot. Tanggal & jam dalam WIB; tidak boleh di masa lalu. */
export const createSlotSchema = (now: () => Date = () => new Date()) =>
  z
    .object({
      position_code: z.string().min(1, 'Pilih posisi'),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pilih tanggal'),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Isi jam (HH:MM)'),
      invitation_text: z
        .string()
        .trim()
        .min(1, 'Pesan undangan wajib diisi')
        .max(4000, 'Maksimal 4000 karakter')
        .superRefine((v, ctx) => {
          const unfilled = unfilledInvitationParts(v);
          if (unfilled.length > 0)
            ctx.addIssue({ code: 'custom', message: `Ganti ${unfilled.join(' dan ')} dulu` });
        }),
    })
    .refine((v) => new Date(jakartaIso(v.date, v.time)).getTime() > now().getTime(), {
      message: 'Jadwal tidak boleh di masa lalu',
      path: ['time'],
    });
export type CreateSlotValues = z.infer<ReturnType<typeof createSlotSchema>>;

/** Form undang kandidat: banyak nomor sekaligus (sudah dinormalisasi E.164 oleh kolom nomor). */
export const inviteSchema = z.object({
  slot_id: z.string().min(1, 'Pilih slot'),
  bot_id: z.string().min(1, 'Pilih bot pengirim'),
  recipients: z
    .array(z.object({ phone: z.string(), name: z.string().optional() }))
    .min(1, 'Tambahkan minimal satu nomor')
    .max(100, 'Maksimal 100 nomor sekali kirim'),
});
export type InviteValues = z.infer<typeof inviteSchema>;
