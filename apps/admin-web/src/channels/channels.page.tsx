import { ArrowDownLeft, ArrowUpRight, Clock, OctagonAlert } from 'lucide-react';
import { usePermission } from '@/access/auth.query';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import { StatusBadge } from '@/components/status-badge.component';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { type Bot, useBotsQuery } from './channels.query';
import { MoveNumberDialog } from './move-number-dialog.component';

function BotCard(props: { bot: Bot; canManage: boolean; showOwner: boolean }) {
  const b = props.bot;
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          <span>{b.name}</span>
          <StatusBadge kind="wa" status={b.status} />
        </CardTitle>
        <p className="font-mono text-sm text-muted-foreground">
          {b.phone_masked ?? 'Tanpa nomor aktif'}
        </p>
        {props.showOwner && <p className="text-xs text-muted-foreground">Milik {b.owner_name}</p>}
      </CardHeader>
      <CardContent className="space-y-3">
        <dl className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-md bg-muted/60 p-2">
            <dt className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
              <ArrowDownLeft className="size-3" aria-hidden /> Masuk 24j
            </dt>
            <dd className="text-lg font-semibold tabular-nums">{b.in_24h}</dd>
          </div>
          <div className="rounded-md bg-muted/60 p-2">
            <dt className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
              <ArrowUpRight className="size-3" aria-hidden /> Keluar 24j
            </dt>
            <dd className="text-lg font-semibold tabular-nums">{b.out_24h}</dd>
          </div>
          <div className={cn('rounded-md p-2', b.outbox_failed > 0 ? 'bg-red-50' : 'bg-muted/60')}>
            <dt className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
              <OctagonAlert className="size-3" aria-hidden /> Gagal kirim
            </dt>
            <dd
              className={cn(
                'text-lg font-semibold tabular-nums',
                b.outbox_failed > 0 && 'text-red-700',
              )}
            >
              {b.outbox_failed}
            </dd>
          </div>
        </dl>
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="size-3" aria-hidden />
          Terakhir terhubung:{' '}
          {b.last_connected_at ? formatDateTime(b.last_connected_at) : 'belum pernah'}
        </p>
        {b.last_error && (
          <p className="rounded-md bg-red-50 p-2 text-xs text-red-900">
            Error terakhir: {b.last_error}
          </p>
        )}
        {props.canManage && <MoveNumberDialog bot={b} />}
      </CardContent>
    </Card>
  );
}

export function ChannelsPage() {
  const bots = useBotsQuery({ refetchInterval: 60_000 });
  const canManage = usePermission('channel:manage');
  const seesAll = usePermission('health:all');

  return (
    <>
      <PageHeader
        title="Nomor WhatsApp"
        description="Status koneksi dan aktivitas nomor bot. Diperbarui tiap menit."
      />
      {bots.isPending ? (
        <LoadingState rows={3} />
      ) : bots.isError ? (
        <ErrorState error={bots.error} onRetry={() => bots.refetch()} />
      ) : bots.data.length === 0 ? (
        <EmptyState title="Belum ada bot" description="Bot dibuat oleh admin lewat CLI." />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2" aria-label="Daftar bot">
          {bots.data.map((b) => (
            <li key={b.id}>
              <BotCard bot={b} canManage={canManage} showOwner={seesAll} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
