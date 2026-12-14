import { invitationMessage } from '@recap/core';
import { ClipboardCheck, MapPin } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { usePermission } from '@/access/auth.query';
import { Breadcrumbs } from '@/components/breadcrumbs.component';
import { columnHelper, DataTable } from '@/components/data-table.component';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import { StatusBadge } from '@/components/status-badge.component';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTime } from '@/lib/format';
import { InviteForm } from './invite-form.component';
import { positionPath, usePositionTitle } from './positions.query';
import { type SlotInvitation, useSlotDetailQuery } from './slots.query';

const c = columnHelper<SlotInvitation>();
const columns = c.columns([
  c.accessor('contact_name', { header: 'Nama', cell: (x) => x.getValue() ?? '—' }),
  c.accessor('phone_masked', {
    header: 'Nomor',
    cell: (x) => <span className="font-mono text-xs">{x.getValue()}</span>,
  }),
  c.accessor('bot_name', { header: 'Bot' }),
  c.accessor('rsvp_status', {
    header: 'Status',
    cell: (x) => <StatusBadge kind="rsvp" status={x.getValue()} />,
  }),
  c.accessor('attendance_status', {
    header: 'Kehadiran',
    cell: (x) => <StatusBadge kind="attendance" status={x.getValue()} />,
  }),
  c.accessor('needs_review', {
    header: 'Review',
    cell: (x) => (x.getValue() ? <span className="text-amber-800">Perlu dicek</span> : null),
  }),
]);

export function SlotDetailPage() {
  const { id = '' } = useParams();
  const detail = useSlotDetailQuery(id);
  const positionTitle = usePositionTitle();
  const canAttendance = usePermission('attendance:own', 'attendance:all');

  if (detail.isPending) return <LoadingState rows={5} />;
  if (detail.isError) return <ErrorState error={detail.error} onRetry={() => detail.refetch()} />;
  const { slot, items } = detail.data;

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'Lowongan', to: '/positions' },
          { label: positionTitle(slot.position_code), to: positionPath(slot.position_code) },
          { label: formatDateTime(slot.starts_at) },
        ]}
      />
      <PageHeader
        title={`Slot ${formatDateTime(slot.starts_at)}`}
        actions={
          canAttendance && (
            <Button asChild>
              <Link to={`/slots/${slot.id}/attendance`}>
                <ClipboardCheck /> Kehadiran hari-H
              </Link>
            </Button>
          )
        }
      />
      {slot.location && (
        <p className="-mt-2 mb-4 flex items-center gap-1 text-sm text-muted-foreground">
          <MapPin className="size-3.5" aria-hidden /> {slot.location}
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <section aria-labelledby="inv-title" className="min-w-0 space-y-2">
          <h2 id="inv-title" className="font-medium">
            Undangan ({items.length})
          </h2>
          {items.length === 0 ? (
            <EmptyState title="Belum ada kandidat diundang" />
          ) : (
            <DataTable
              caption="Undangan slot ini"
              columns={columns}
              data={items}
              getRowId={(r) => r.invitation_id}
            />
          )}
        </section>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Undang kandidat</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <InviteForm slotId={slot.id} />
            <details className="rounded-md border px-3 py-2 text-sm">
              <summary className="cursor-pointer text-muted-foreground">Pesan yang dikirim</summary>
              {slot.invitation_text ? (
                <p className="mt-2 whitespace-pre-wrap rounded-md bg-emerald-50 p-3 text-emerald-950">
                  {invitationMessage({
                    positionTitle: positionTitle(slot.position_code),
                    startsAt: new Date(slot.starts_at),
                    location: slot.location,
                    template: slot.invitation_text,
                  })}
                </p>
              ) : (
                <p className="mt-2 text-muted-foreground">
                  Slot ini memakai template undangan di Pengaturan.
                </p>
              )}
            </details>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
