import { RSVP_STATUSES, type RsvpStatus } from '@recap/core';
import { AlertCircle } from 'lucide-react';
import { columnHelper, DataTable } from '@/components/data-table.component';
import { RSVP_LABEL, StatusBadge } from '@/components/status-badge.component';
import { formatDateTime, formatYmd } from '@/lib/format';
import type { RecapCount, RecapDetail } from './recap.query';

/** Satu baris tabel ringkasan: tanggal × posisi, kolom per status. */
export interface SummaryRow {
  key: string;
  date: string;
  position: string;
  rsvp: Record<RsvpStatus, number>;
  attended: number;
  noShow: number;
  total: number;
}

const emptyRsvp = () =>
  Object.fromEntries(RSVP_STATUSES.map((s) => [s, 0])) as Record<RsvpStatus, number>;

export function pivotCounts(items: readonly RecapCount[]): SummaryRow[] {
  const rows = new Map<string, SummaryRow>();
  for (const it of items) {
    const key = `${it.interview_date}|${it.position_code}`;
    let row = rows.get(key);
    if (!row) {
      row = {
        key,
        date: it.interview_date,
        position: it.position_code,
        rsvp: emptyRsvp(),
        attended: 0,
        noShow: 0,
        total: 0,
      };
      rows.set(key, row);
    }
    if (it.rsvp_status in row.rsvp) row.rsvp[it.rsvp_status as RsvpStatus] += it.count;
    if (it.attendance_status === 'attended') row.attended += it.count;
    if (it.attendance_status === 'no_show') row.noShow += it.count;
    row.total += it.count;
  }
  return [...rows.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.position.localeCompare(b.position),
  );
}

const s = columnHelper<SummaryRow>();
const summaryColumns = s.columns([
  s.accessor('date', { header: 'Tanggal', cell: (c) => formatYmd(c.getValue()) }),
  s.accessor('position', { header: 'Posisi' }),
  ...RSVP_STATUSES.map((st) =>
    s.accessor((r) => r.rsvp[st], {
      id: st,
      header: RSVP_LABEL[st].label,
      cell: (c) => <span className="tabular-nums">{c.getValue()}</span>,
    }),
  ),
  s.accessor('attended', {
    header: 'Hadir',
    cell: (c) => <span className="tabular-nums">{c.getValue()}</span>,
  }),
  s.accessor('noShow', {
    header: 'Tidak datang',
    cell: (c) => <span className="tabular-nums">{c.getValue()}</span>,
  }),
  s.accessor('total', {
    header: 'Total',
    cell: (c) => <span className="font-medium tabular-nums">{c.getValue()}</span>,
  }),
]);

export function RecapSummaryTable(props: { items: readonly RecapCount[] }) {
  return (
    <DataTable
      caption="Ringkasan per tanggal dan posisi"
      columns={summaryColumns}
      data={pivotCounts(props.items)}
      getRowId={(r) => r.key}
    />
  );
}

const d = columnHelper<RecapDetail>();
const detailColumns = d.columns([
  d.accessor('contact_name', { header: 'Nama', cell: (c) => c.getValue() ?? '—' }),
  d.accessor('phone_masked', {
    header: 'Nomor',
    cell: (c) => <span className="font-mono text-xs">{c.getValue()}</span>,
  }),
  d.accessor('position_code', { header: 'Posisi' }),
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

export function RecapDetailTable(props: { items: RecapDetail[] }) {
  return <DataTable caption="Daftar kandidat" columns={detailColumns} data={props.items} />;
}
