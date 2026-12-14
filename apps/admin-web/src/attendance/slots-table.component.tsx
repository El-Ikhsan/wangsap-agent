import { RSVP_STATUSES } from '@recap/core';
import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { columnHelper, DataTable } from '@/components/data-table.component';
import { FilterSelect } from '@/components/filter-select.component';
import { Button } from '@/components/ui/button';
import { formatDate, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Slot } from './slots.query';

const ALL = '__all__';

const pending = (c: Slot['invitation_counts']) => c.invited + c.no_response;
/** Jumlah kandidat diundang — undangan lama yang sudah dijadwalkan ulang tidak dihitung. */
export const totalOf = (c: Slot['invitation_counts']) =>
  RSVP_STATUSES.reduce((n, s) => (s === 'rescheduled' ? n : n + c[s]), 0);
/** Slot lama yang semua kandidatnya sudah dipindah jadwal — hanya riwayat, tidak perlu tampil. */
export const isMovedOnly = (c: Slot['invitation_counts']) => totalOf(c) === 0 && c.rescheduled > 0;

/** Angka per kolom; 0 ditampilkan pudar supaya yang penting menonjol. */
const Count = (props: { n: number; className?: string }) => (
  <span
    className={cn('tabular-nums', props.n === 0 ? 'text-muted-foreground/50' : props.className)}
  >
    {props.n}
  </span>
);

const sc = columnHelper<Slot>();
const slotColumns = sc.columns([
  sc.accessor('starts_at', {
    header: 'Jadwal',
    cell: (x) => (
      <Link
        to={`/slots/${x.row.original.id}`}
        className="whitespace-nowrap font-medium text-primary hover:underline"
      >
        {formatDate(x.getValue())} · {formatTime(x.getValue())}
      </Link>
    ),
  }),
  sc.display({
    id: 'total',
    header: 'Diundang',
    cell: (x) => <Count n={totalOf(x.row.original.invitation_counts)} className="font-medium" />,
  }),
  sc.display({
    id: 'confirmed',
    header: 'Konfirmasi',
    cell: (x) => (
      <Count n={x.row.original.invitation_counts.confirmed} className="text-emerald-700" />
    ),
  }),
  sc.display({
    id: 'pending',
    header: 'Belum jawab',
    cell: (x) => <Count n={pending(x.row.original.invitation_counts)} className="text-amber-700" />,
  }),
  sc.display({
    id: 'reschedule',
    header: 'Ganti jadwal',
    cell: (x) => <Count n={x.row.original.invitation_counts.reschedule_requested} />,
  }),
  sc.display({
    id: 'declined',
    header: 'Tolak',
    cell: (x) => <Count n={x.row.original.invitation_counts.declined} className="text-red-700" />,
  }),
  sc.display({
    id: 'actions',
    header: () => <span className="sr-only">Aksi</span>,
    cell: (x) => (
      <Button asChild size="sm" variant="ghost">
        <Link to={`/slots/${x.row.original.id}`} aria-label="Detail slot">
          Detail <ChevronRight />
        </Link>
      </Button>
    ),
  }),
]);

const WHEN = [
  { value: ALL, label: 'Semua waktu' },
  { value: 'upcoming', label: 'Akan datang' },
  { value: 'past', label: 'Sudah lewat' },
] as const;
const INVITES = [
  { value: ALL, label: 'Semua undangan' },
  { value: 'pending', label: 'Ada yang belum jawab' },
  { value: 'reschedule', label: 'Ada yang minta ganti jadwal' },
  { value: 'empty', label: 'Belum ada undangan' },
] as const;

/** Tabel slot satu lowongan; klik jadwal → halaman slot (undang & kehadiran). */
export function SlotsTable(props: { slots: Slot[] }) {
  const [when, setWhen] = useState<string>(ALL);
  const [invites, setInvites] = useState<string>(ALL);

  const visible = useMemo(
    () => props.slots.filter((s) => !isMovedOnly(s.invitation_counts)),
    [props.slots],
  );
  const hidden = props.slots.length - visible.length;

  const rows = useMemo(() => {
    const now = Date.now();
    return visible.filter((s) => {
      const at = new Date(s.starts_at).getTime();
      if (when === 'upcoming' && at < now) return false;
      if (when === 'past' && at >= now) return false;
      const c = s.invitation_counts;
      if (invites === 'pending' && pending(c) === 0) return false;
      if (invites === 'reschedule' && c.reschedule_requested === 0) return false;
      if (invites === 'empty' && totalOf(c) > 0) return false;
      return true;
    });
  }, [visible, when, invites]);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <FilterSelect id="slot-when" label="Waktu" value={when} onChange={setWhen} options={WHEN} />
        <FilterSelect
          id="slot-invites"
          label="Undangan"
          value={invites}
          onChange={setInvites}
          options={INVITES}
        />
      </div>
      <DataTable
        caption="Daftar slot"
        columns={slotColumns}
        data={rows}
        getRowId={(s) => s.id}
        empty="Tidak ada slot yang cocok dengan filter."
      />
      {hidden > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {hidden} slot lama disembunyikan — semua kandidatnya sudah dijadwalkan ulang.
        </p>
      )}
    </>
  );
}
