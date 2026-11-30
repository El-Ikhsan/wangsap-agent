import { z } from 'zod';

export const loginSchema = z.object({
  email: z.email('Email tidak valid').max(254),
  password: z.string().min(1, 'Password wajib diisi').max(200),
});
export type LoginValues = z.infer<typeof loginSchema>;
