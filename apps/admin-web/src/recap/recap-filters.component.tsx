import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { usePositionsQuery } from '@/attendance/positions.query';
import { useBotsQuery } from '@/channels/channels.query';
import { DateRangePicker } from '@/components/date-range-picker.component';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { addDays, isYmd, jakartaYmd } from '@/lib/format';
import type { RecapFilter } from './recap.query';

const ALL = '__all__';

/**
 * Filter rekap disimpan di URL (?date_from&date_to&position&bot_id) agar bisa dibagikan via link.
 * Default: hari ini s/d 7 hari ke depan (WIB).
 */
export function useRecapFilter() {
  const [params, setParams] = useSearchParams();
  const filter = useMemo<RecapFilter>(() => {
    const today = jakartaYmd();
    let from = params.get('date_from');
    let to = params.get('date_to');
    if (!isYmd(from)) from = today;
    if (!isYmd(to)) to = addDays(from, 7);
    if (to < from) to = from;
    return {
      date_from: from,
      date_to: to,
      position: params.get('position') || undefined,
      bot_id: params.get('bot_id') || undefined,
    };
  }, [params]);

  const setFilter = (patch: Partial<RecapFilter>) => {
    const next = { ...filter, ...patch };
    const sp = new URLSearchParams();
    sp.set('date_from', next.date_from);
    sp.set('date_to', next.date_to);
    if (next.position) sp.set('position', next.position);
    if (next.bot_id) sp.set('bot_id', next.bot_id);
    setParams(sp, { replace: true });
  };
  return [filter, setFilter] as const;
}

export function RecapFilters(props: {
  filter: RecapFilter;
  onChange: (patch: Partial<RecapFilter>) => void;
}) {
  const positions = usePositionsQuery();
  const bots = useBotsQuery();
  return (
    <div className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
      <div className="grid gap-1.5">
        <Label htmlFor="recap-range">Rentang tanggal</Label>
        <DateRangePicker
          id="recap-range"
          from={props.filter.date_from}
          to={props.filter.date_to}
          onChange={(r) => props.onChange({ date_from: r.from, date_to: r.to })}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="recap-position">Posisi</Label>
        <Select
          value={props.filter.position ?? ALL}
          onValueChange={(v) => props.onChange({ position: v === ALL ? undefined : v })}
        >
          <SelectTrigger id="recap-position" className="w-full sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Semua posisi</SelectItem>
            {positions.data?.map((p) => (
              <SelectItem key={p.code} value={p.code}>
                {p.code} — {p.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="recap-bot">Bot</Label>
        <Select
          value={props.filter.bot_id ?? ALL}
          onValueChange={(v) => props.onChange({ bot_id: v === ALL ? undefined : v })}
        >
          <SelectTrigger id="recap-bot" className="w-full sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Semua bot</SelectItem>
            {bots.data?.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
