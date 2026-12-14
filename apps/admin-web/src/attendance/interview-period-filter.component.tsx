import { useMemo, useState } from 'react';
import { usePermission } from '@/access/auth.query';
import { PeriodFilter } from '@/components/period-filter.component';
import { addDays, jakartaYmd } from '@/lib/format';
import { monthPeriod, type Period } from '@/lib/period';
import { useSlotsQuery } from './slots.query';

/**
 * Filter "Periode interview" (bulan / rentang tanggal). Di kalender, tanggal yang punya slot
 * interview diberi warna — dimuat per bulan yang sedang tampil (± seminggu untuk tanggal di luar bulan).
 * `position` membatasi penanda ke satu lowongan (halaman detail lowongan).
 */
export function InterviewPeriodFilter(props: {
  id?: string;
  period: Period;
  onChange: (p: Period) => void;
  position?: string;
}) {
  const canSeeSlots = usePermission('invite:own', 'invite:all');
  const [ym, setYm] = useState(() => props.period.date_from.slice(0, 7));
  const month = monthPeriod(ym);
  const slots = useSlotsQuery(
    {
      date_from: addDays(month.date_from, -7),
      date_to: addDays(month.date_to, 7),
      position: props.position,
    },
    { enabled: canSeeSlots },
  );
  const marked = useMemo(
    () => new Set((slots.data ?? []).map((s) => jakartaYmd(new Date(s.starts_at)))),
    [slots.data],
  );

  return (
    <PeriodFilter
      id={props.id}
      period={props.period}
      onChange={props.onChange}
      markedDays={canSeeSlots ? marked : undefined}
      markedLabel="Ada jadwal interview"
      onVisibleMonthChange={setYm}
    />
  );
}
