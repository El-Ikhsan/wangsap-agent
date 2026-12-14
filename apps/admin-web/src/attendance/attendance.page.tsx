import { canRecordAttendance } from '@recap/core';
import { Check, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { Breadcrumbs } from '@/components/breadcrumbs.component';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import { StatusBadge } from '@/components/status-badge.component';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatDateTime, formatTime } from '@/lib/format';
import { notifyError, notifySuccess } from '@/lib/notify';
import { cn } from '@/lib/utils';
import { positionPath, usePositionTitle } from './positions.query';
import { type SlotInvitation, useAttendanceMutation, useSlotDetailQuery } from './slots.query';

/** Jam sekarang, diperbarui tiap 30 detik (tombol aktif tepat saat jadwal dimulai). */
function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** Cari berdasarkan nama atau 4 digit terakhir nomor. */
export const matchesSearch = (i: Pick<SlotInvitation, 'contact_name' | 'phone'>, q: string) => {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  if (/^\d{1,4}$/.test(s)) return i.phone.endsWith(s);
  return (i.contact_name ?? '').toLowerCase().includes(s);
};

function AttendanceRow(props: {
  item: SlotInvitation;
  enabled: boolean;
  pending: boolean;
  onMark: (status: 'attended' | 'no_show') => void;
}) {
  const { item } = props;
  const current = item.attendance_status;
  return (
    <Card className="gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium">{item.contact_name ?? 'Tanpa nama'}</p>
          <p className="font-mono text-xs text-muted-foreground">{item.phone}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <StatusBadge kind="rsvp" status={item.rsvp_status} />
          <StatusBadge kind="attendance" status={current} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button
          className={cn('h-12 text-base', current === 'attended' && 'ring-2 ring-emerald-600')}
          variant={current === 'attended' ? 'default' : 'outline'}
          disabled={!props.enabled || props.pending}
          aria-pressed={current === 'attended'}
          onClick={() => props.onMark('attended')}
        >
          <Check /> Hadir
        </Button>
        <Button
          className={cn('h-12 text-base', current === 'no_show' && 'ring-2 ring-red-600')}
          variant={current === 'no_show' ? 'destructive' : 'outline'}
          disabled={!props.enabled || props.pending}
          aria-pressed={current === 'no_show'}
          onClick={() => props.onMark('no_show')}
        >
          <X /> Tidak datang
        </Button>
      </div>
    </Card>
  );
}

/** Kehadiran hari-H — mobile-first. Aturan waktu dari core (canRecordAttendance). */
export function AttendancePage() {
  const { id = '' } = useParams();
  const detail = useSlotDetailQuery(id);
  const positionTitle = usePositionTitle();
  const mark = useAttendanceMutation(id);
  const now = useNow();
  const [q, setQ] = useState('');

  if (detail.isPending) return <LoadingState rows={5} />;
  if (detail.isError) return <ErrorState error={detail.error} onRetry={() => detail.refetch()} />;
  const { slot } = detail.data;
  // Undangan yang sudah dipindah jadwal dicatat di slot barunya, bukan di sini.
  const items = detail.data.items.filter((i) => i.rsvp_status !== 'rescheduled');
  const enabled = canRecordAttendance(new Date(slot.starts_at), now);
  const shown = items.filter((i) => matchesSearch(i, q));
  const done = items.filter((i) => i.attendance_status).length;

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'Lowongan', to: '/positions' },
          { label: positionTitle(slot.position_code), to: positionPath(slot.position_code) },
          { label: formatDateTime(slot.starts_at), to: `/slots/${slot.id}` },
          { label: 'Kehadiran' },
        ]}
      />
      <PageHeader
        title="Kehadiran hari-H"
        description={`${positionTitle(slot.position_code)} · ${formatDateTime(slot.starts_at)} · ${done}/${items.length} tercatat`}
      />
      {!enabled && (
        <p role="status" className="mb-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          Bisa diisi mulai pukul {formatTime(slot.starts_at)}.
        </p>
      )}
      <div className="mb-3 grid gap-1.5">
        <Label htmlFor="att-search">Cari nama / 4 digit terakhir nomor</Label>
        <div className="relative">
          <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input
            id="att-search"
            className="pl-8"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      {items.length === 0 ? (
        <EmptyState title="Belum ada kandidat di slot ini" />
      ) : shown.length === 0 ? (
        <EmptyState title="Tidak ada yang cocok dengan pencarian" />
      ) : (
        <ul className="grid gap-2 md:grid-cols-2" aria-label="Daftar kandidat">
          {shown.map((item) => (
            <li key={item.invitation_id}>
              <AttendanceRow
                item={item}
                enabled={enabled}
                pending={mark.isPending && mark.variables?.invitationId === item.invitation_id}
                onMark={(status) =>
                  mark.mutate(
                    { invitationId: item.invitation_id, status },
                    {
                      onSuccess: () =>
                        notifySuccess(
                          `${item.contact_name ?? 'Kandidat'}: ${status === 'attended' ? 'Hadir' : 'Tidak datang'}`,
                        ),
                      onError: (e) => notifyError('Gagal mencatat kehadiran', e),
                    },
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
