import { describe, expect, it } from 'vitest';
import { createSlotSchema, inviteSchema } from './slot.schema';

describe('skema form slot & undangan', () => {
  const now = () => new Date('2026-12-01T03:00:00Z'); // 10.00 WIB
  const base = { position_code: 'A', date: '2026-12-01', invitation_text: 'Tempat: Kantor' };

  it('jadwal di masa lalu (WIB) ditolak', () => {
    const r = createSlotSchema(now).safeParse({ ...base, time: '09:30' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('Jadwal tidak boleh di masa lalu');
    expect(createSlotSchema(now).safeParse({ ...base, time: '10:30' }).success).toBe(true);
  });

  it('pesan undangan wajib & penanda [alamat lengkap] harus diganti', () => {
    const at = { ...base, time: '10:30' };
    const msg = (invitation_text: string) =>
      createSlotSchema(now).safeParse({ ...at, invitation_text }).error?.issues[0]?.message;
    expect(msg('')).toBe('Pesan undangan wajib diisi');
    expect(msg('Tempat : [alamat lengkap]\n[link Google Maps]')).toBe(
      'Ganti [alamat lengkap] dan [link Google Maps] dulu',
    );
    expect(msg('Tempat : Kantor Pusat https://maps.app.goo.gl/x')).toBeUndefined();
  });

  it('undangan: minimal satu nomor', () => {
    const r = (recipients: { phone: string }[]) =>
      inviteSchema.safeParse({ slot_id: 's', bot_id: 'b', recipients }).success;
    expect(r([])).toBe(false);
    expect(r([{ phone: '+6281234567890' }])).toBe(true);
  });
});
