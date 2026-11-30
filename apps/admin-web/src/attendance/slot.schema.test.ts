import { describe, expect, it } from 'vitest';
import { createSlotSchema, inviteSchema } from './slot.schema';

describe('skema form slot & undangan', () => {
  const now = () => new Date('2026-12-01T03:00:00Z'); // 10.00 WIB
  const base = { position_code: 'A', date: '2026-12-01', location: '' };

  it('jadwal di masa lalu (WIB) ditolak', () => {
    const r = createSlotSchema(now).safeParse({ ...base, time: '09:30' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('Jadwal tidak boleh di masa lalu');
    expect(createSlotSchema(now).safeParse({ ...base, time: '10:30' }).success).toBe(true);
  });

  it('nomor divalidasi dengan normalizePhone core', () => {
    const ok = (phone: string) => inviteSchema.safeParse({ bot_id: 'b', phone, name: '' }).success;
    expect(ok('0812 3456 7890')).toBe(true);
    expect(ok('+62 812-3456-7890')).toBe(true);
    expect(ok('12345')).toBe(false);
    expect(ok('abc')).toBe(false);
  });
});
