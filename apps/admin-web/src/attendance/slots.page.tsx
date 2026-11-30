import { RSVP_STATUSES } from '@recap/core';
import { ChevronRight, MapPin } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { DateRangePicker } from '@/components/date-range-picker.component';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import { StatusBadge } from '@/components/status-badge.component';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { addDays, formatDate, formatTime, isYmd, jakartaYmd } from '@/lib/format';
import { CreateSlotDialog } from './create-slot-dialog.component';
import { usePositionsQuery } from './positions.query';
import { type Slot, type SlotFilter, useSlotsQuery } from './slots.query';

const ALL = '__all__';

/** Filter di URL; default hari ini s/d 14 hari ke depan. */
function useSlotFilter() {
  const [params, setParams] = useSearchParams();
  const filter = useMemo<SlotFilter>(() => {
    let from = params.get('date_from');
    let to = params.get('date_to');
    if (!isYmd(from)) from = jakartaYmd();
    if (!isYmd(to) || to < from) to = addDays(from, 14);
    return { date_from: from, date_to: to, position: params.get('position') || undefined };
  }, [params]);
  const setFilter = (patch: Partial<SlotFilter>) => {
    const next = { ...filter, ...patch };
    const sp = new URLSearchParams({ date_from: next.date_from, date_to: next.date_to });
    if (next.position) sp.set('position', next.position);
    setParams(sp, { replace: true });
  };
  return [filter, setFilter] as const;
}

function SlotCounts(props: { counts: Slot['invitation_counts'] }) {
  const total = RSVP_STATUSES.reduce((n, s) => n + props.counts[s], 0);
  if (total === 0) return <span className="text-sm text-muted-foreground">Belum ada undangan</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      <span className="text-sm font-medium">{total} undangan:</span>
      {RSVP_STATUSES.filter((s) => props.counts[s] > 0).map((s) => (
        <span key={s} className="inline-flex items-center gap-1 text-xs">
          <StatusBadge kind="rsvp" status={s} />
          <span className="tabular-nums">{props.counts[s]}</span>
        </span>
      ))}
    </div>
  );
}

export function SlotsPage() {
  const [filter, setFilter] = useSlotFilter();
  const slots = useSlotsQuery(filter);
  const positions = usePositionsQuery();

  return (
    <>
      <PageHeader
        title="Jadwal & Undangan"
        description="Slot interview dan undangan kandidat. Jam dalam WIB."
        actions={<CreateSlotDialog />}
      />
      <div className="mb-4 grid gap-3 sm:flex sm:items-end">
        <div className="grid gap-1.5">
          <Label htmlFor="slot-range">Rentang tanggal</Label>
          <DateRangePicker
            id="slot-range"
            from={filter.date_from}
            to={filter.date_to}
            onChange={(r) => setFilter({ date_from: r.from, date_to: r.to })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="slot-position">Posisi</Label>
          <Select
            value={filter.position ?? ALL}
            onValueChange={(v) => setFilter({ position: v === ALL ? undefined : v })}
          >
            <SelectTrigger id="slot-position" className="w-full sm:w-48">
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
      </div>

      {slots.isPending ? (
        <LoadingState rows={4} />
      ) : slots.isError ? (
        <ErrorState error={slots.error} onRetry={() => slots.refetch()} />
      ) : slots.data.length === 0 ? (
        <EmptyState
          title="Belum ada slot pada rentang ini"
          description="Buat slot baru lewat tombol “Buat slot”."
        />
      ) : (
        <ul className="grid gap-2" aria-label="Daftar slot">
          {slots.data.map((s) => (
            <li key={s.id}>
              <Card className="p-0">
                <Link
                  to={`/slots/${s.id}`}
                  className="flex items-center gap-3 rounded-xl p-4 outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <div className="w-24 shrink-0">
                    <p className="text-sm font-medium">{formatDate(s.starts_at)}</p>
                    <p className="text-lg font-semibold tabular-nums">{formatTime(s.starts_at)}</p>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-medium">Posisi {s.position_code}</p>
                    {s.location && (
                      <p className="flex items-center gap-1 truncate text-sm text-muted-foreground">
                        <MapPin className="size-3.5 shrink-0" aria-hidden /> {s.location}
                      </p>
                    )}
                    <SlotCounts counts={s.invitation_counts} />
                  </div>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
