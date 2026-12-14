import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { addDays, isYmd, jakartaYmd } from './format';

export interface Period {
  date_from: string;
  date_to: string;
}

/** Lama periode bawaan (hari) — hari ini s/d 14 hari ke depan (WIB). */
export const DEFAULT_PERIOD_DAYS = 14;

/**
 * Periode tanggal di URL (?date_from&date_to) — dipakai bersama halaman Lowongan & detailnya,
 * jadi rentang yang dipilih ikut terbawa saat membuka lowongan dan bisa dibagikan via link.
 * Parameter URL lain (mis. ?tab) dipertahankan.
 */
export function usePeriod() {
  const [params, setParams] = useSearchParams();
  const from = params.get('date_from');
  const to = params.get('date_to');
  const period = useMemo<Period>(() => {
    const f = isYmd(from) ? from : jakartaYmd();
    const t = isYmd(to) && to >= f ? to : addDays(f, DEFAULT_PERIOD_DAYS);
    return { date_from: f, date_to: t };
  }, [from, to]);
  const setPeriod = (p: Period) =>
    setParams(
      (prev) => {
        const sp = new URLSearchParams(prev);
        sp.set('date_from', p.date_from);
        sp.set('date_to', p.date_to);
        return sp;
      },
      { replace: true },
    );
  return [period, setPeriod] as const;
}

/** Query string periode untuk link antarhalaman (mis. ke detail lowongan). */
export const periodSearch = (p: Period) =>
  `?${new URLSearchParams({ date_from: p.date_from, date_to: p.date_to })}`;

const ymParts = (ym: string) => [Number(ym.slice(0, 4)), Number(ym.slice(5, 7))] as const;

/** "YYYY-MM" → periode satu bulan penuh (tanggal 1 s/d tanggal terakhir). */
export function monthPeriod(ym: string): Period {
  const [y, m] = ymParts(ym);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { date_from: `${ym}-01`, date_to: `${ym}-${String(last).padStart(2, '0')}` };
}

/** "YYYY-MM" bila periode tepat satu bulan penuh, selain itu null. */
export function periodMonth(p: Period): string | null {
  const ym = p.date_from.slice(0, 7);
  const full = monthPeriod(ym);
  return full.date_from === p.date_from && full.date_to === p.date_to ? ym : null;
}

/** Geser "YYYY-MM" sebanyak n bulan. */
export function addMonths(ym: string, n: number): string {
  const [y, m] = ymParts(ym);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

const monthFmt = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

/** "2026-12" → "Desember 2026". */
export function formatMonth(ym: string): string {
  const [y, m] = ymParts(ym);
  return monthFmt.format(new Date(Date.UTC(y, m - 1, 15)));
}
