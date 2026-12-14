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
