import { AlertCircle } from 'lucide-react';
import { columnHelper, DataTable } from '@/components/data-table.component';
import { StatusBadge } from '@/components/status-badge.component';
import { formatDateTime } from '@/lib/format';
import type { RecapDetail } from './recap.query';

const d = columnHelper<RecapDetail>();
const detailColumns = d.columns([
  d.accessor('contact_name', { header: 'Nama', cell: (c) => c.getValue() ?? '—' }),
  d.accessor('phone_masked', {
    header: 'Nomor',
    cell: (c) => <span className="font-mono text-xs">{c.getValue()}</span>,
  }),
  d.accessor('starts_at', {
    header: 'Jadwal',
    cell: (c) => <span className="whitespace-nowrap">{formatDateTime(c.getValue())}</span>,
  }),
  d.accessor('rsvp_status', {
    header: 'Status',
    cell: (c) => <StatusBadge kind="rsvp" status={c.getValue()} />,
  }),
  d.accessor('attendance_status', {
    header: 'Kehadiran',
    cell: (c) => <StatusBadge kind="attendance" status={c.getValue()} />,
  }),
  d.accessor('needs_review', {
    header: 'Review',
    cell: (c) =>
      c.getValue() ? (
        <span className="inline-flex items-center gap-1 text-amber-800">
          <AlertCircle className="size-4" aria-hidden /> Perlu dicek
        </span>
      ) : null,
  }),
]);

/** Daftar kandidat satu lowongan pada periode terpilih (tab Kandidat). */
export function RecapDetailTable(props: { items: RecapDetail[] }) {
  return <DataTable caption="Daftar kandidat" columns={detailColumns} data={props.items} />;
}
