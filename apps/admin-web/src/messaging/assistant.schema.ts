import { z } from 'zod';

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format HH:MM');
const req = (max: number) =>
  z.string().trim().min(1, 'Wajib diisi').max(max, `Maks. ${max} karakter`);

export const agentProfileSchema = z
  .object({
    enabled: z.boolean(),
    sender_name: req(60),
    company: z.string().trim().max(120, 'Maks. 120 karakter'),
    style: req(500),
    work_days: z.array(z.number().int().min(1).max(7)),
    work_start: HHMM,
    work_end: HHMM,
    holding_in_hours: req(500),
    holding_off_hours: req(500),
  })
  .refine((v) => v.work_start < v.work_end, {
    path: ['work_end'],
    message: 'Jam selesai harus setelah jam mulai',
  });
export type AgentProfileValues = z.infer<typeof agentProfileSchema>;

export const faqSchema = z.object({
  key: req(80),
  question: z.string().trim().max(500, 'Maks. 500 karakter'),
  /** Dipisah koma di form. */
  keywords: z.string().max(1000),
  body: req(2000),
});
export type FaqValues = z.infer<typeof faqSchema>;

export const splitKeywords = (s: string) =>
  s
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
