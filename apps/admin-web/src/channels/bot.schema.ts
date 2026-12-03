import { normalizePhone } from '@recap/core';
import { z } from 'zod';

export const createBotSchema = z.object({
  name: z.string().trim().min(1, 'Nama bot wajib diisi').max(80, 'Maksimal 80 karakter'),
  owner_id: z.string().min(1, 'Pilih pemilik bot'),
  phone: z
    .string()
    .trim()
    .min(1, 'Nomor WhatsApp wajib diisi')
    .refine((v) => normalizePhone(v) !== null, 'Nomor tidak valid (contoh: 0812 3456 7890)'),
});
export type CreateBotValues = z.infer<typeof createBotSchema>;
