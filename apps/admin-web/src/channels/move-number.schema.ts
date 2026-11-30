import { normalizePhone } from '@recap/core';
import { z } from 'zod';

export const moveNumberSchema = z.object({
  phone: z
    .string()
    .trim()
    .min(1, 'Nomor baru wajib diisi')
    .refine((v) => normalizePhone(v) !== null, 'Nomor tidak valid (contoh: 0812 3456 7890)'),
  reason: z.enum(['banned', 'retired']),
});
export type MoveNumberValues = z.infer<typeof moveNumberSchema>;
