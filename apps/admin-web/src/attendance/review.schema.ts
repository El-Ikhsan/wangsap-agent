import { z } from 'zod';

/** Alasan wajib untuk transisi di luar alur normal (mis. membalik penolakan). */
export const reasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Alasan wajib diisi (minimal 3 karakter)')
    .max(500, 'Alasan maksimal 500 karakter'),
});
export type ReasonValues = z.infer<typeof reasonSchema>;
