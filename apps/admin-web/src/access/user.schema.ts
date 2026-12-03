import { ROLES } from '@recap/core';
import { z } from 'zod';

const password = z.string().min(10, 'Minimal 10 karakter').max(200);

export const createUserSchema = z.object({
  name: z.string().trim().min(1, 'Nama wajib diisi').max(120),
  email: z.email('Email tidak valid').max(254),
  role: z.enum(ROLES),
  password: z.union([z.literal(''), password]),
});
export type CreateUserValues = z.infer<typeof createUserSchema>;

export const setPasswordSchema = z
  .object({ password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Password tidak sama' });
export type SetPasswordValues = z.infer<typeof setPasswordSchema>;

export const changeOwnPasswordSchema = z
  .object({ current: z.string().min(1, 'Wajib diisi'), password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Password tidak sama' });
export type ChangeOwnPasswordValues = z.infer<typeof changeOwnPasswordSchema>;

const name = z.string().trim().min(1, 'Nama wajib diisi').max(120);
const email = z.email('Email tidak valid').max(254);

export const editUserSchema = z.object({ name, email });
export type EditUserValues = z.infer<typeof editUserSchema>;

export const profileSchema = z.object({ name, email, current: z.string().max(200) });
export type ProfileValues = z.infer<typeof profileSchema>;
