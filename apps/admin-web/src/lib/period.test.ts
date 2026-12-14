import { describe, expect, it } from 'vitest';
import { addMonths, formatMonth, monthPeriod, periodMonth } from './period';

describe('periode bulanan', () => {
  it('monthPeriod mencakup tanggal 1 s/d akhir bulan (termasuk kabisat)', () => {
    expect(monthPeriod('2026-12')).toEqual({ date_from: '2026-12-01', date_to: '2026-12-31' });
    expect(monthPeriod('2028-02')).toEqual({ date_from: '2028-02-01', date_to: '2028-02-29' });
  });

  it('periodMonth hanya untuk satu bulan penuh', () => {
    expect(periodMonth({ date_from: '2026-11-01', date_to: '2026-11-30' })).toBe('2026-11');
    expect(periodMonth({ date_from: '2026-11-01', date_to: '2026-11-29' })).toBeNull();
    expect(periodMonth({ date_from: '2026-11-02', date_to: '2026-11-30' })).toBeNull();
  });

  it('addMonths melewati batas tahun; formatMonth berbahasa Indonesia', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(formatMonth('2026-12')).toBe('Desember 2026');
  });
});
