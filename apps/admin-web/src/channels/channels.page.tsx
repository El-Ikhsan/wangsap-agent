import { ArrowDownLeft, ArrowUpRight, Clock, OctagonAlert, QrCode, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { usePermission } from '@/access/auth.query';
import { ConfirmDialog } from '@/components/confirm-dialog.component';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import { StatusBadge } from '@/components/status-badge.component';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTime } from '@/lib/format';
import { notifyError } from '@/lib/notify';
import { cn } from '@/lib/utils';
import { type Bot, useBotsQuery, useRelinkMutation } from './channels.query';
import { CreateBotDialog } from './create-bot-dialog.component';
import { LinkDialog } from './link-dialog.component';
import { MoveNumberDialog } from './move-number-dialog.component';

function BotCard(props: { bot: Bot; canManage: boolean; canLink: boolean; showOwner: boolean }) {
  const b = props.bot;
  const [linkOpen, setLinkOpen] = useState(false);
  const [confirmRelink, setConfirmRelink] = useState(false);
  const relink = useRelinkMutation();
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
        <div className="flex flex-wrap gap-2">
          {props.canLink && b.status === 'pending_qr' && (
            <Button size="sm" onClick={() => setLinkOpen(true)}>
              <QrCode /> Scan QR
            </Button>
          )}
          {props.canManage && b.status === 'active' && (
            <Button variant="outline" size="sm" onClick={() => setConfirmRelink(true)}>
              <RefreshCw /> Tautkan ulang
            </Button>
          )}
          {props.canManage && <MoveNumberDialog bot={b} />}
        </div>
        <LinkDialog bot={b} open={linkOpen} onOpenChange={setLinkOpen} />
        <ConfirmDialog
          open={confirmRelink}
          onOpenChange={setConfirmRelink}
          title={`Tautkan ulang “${b.name}”?`}
          description={
            <>
              <p>
                Pakai bila HP bot diganti atau perangkat tertaut terhapus. Koneksi saat ini diputus
                dan bot tidak bisa mengirim pesan sampai QR baru di-scan.
              </p>
              <p>Nomor tetap sama; riwayat percakapan tidak hilang.</p>
            </>
          }
          confirmLabel="Ya, tautkan ulang"
          destructive
          pending={relink.isPending}
          onConfirm={() =>
            relink.mutate(b.id, {
              onSuccess: () => {
                setConfirmRelink(false);
                setLinkOpen(true);
              },
              onError: (e) => notifyError('Gagal menautkan ulang', e),
            })
          }
        />
      </CardContent>
    </Card>
  );
}

export function ChannelsPage() {
  const bots = useBotsQuery({ refetchInterval: 60_000 });
  const canManage = usePermission('channel:manage');
  // Pemilik bot (health:own) memegang HP-nya sendiri; supervisor (lihat-saja) tidak.
  const canLink = usePermission('channel:manage', 'health:own');
  const seesAll = usePermission('health:all');

  return (
    <>
      <PageHeader
        title="Nomor WhatsApp"
        description="Status koneksi dan aktivitas nomor bot. Diperbarui tiap menit."
        actions={canManage ? <CreateBotDialog /> : undefined}
      />
      {bots.isPending ? (
        <LoadingState rows={3} />
      ) : bots.isError ? (
        <ErrorState error={bots.error} onRetry={() => bots.refetch()} />
      ) : bots.data.length === 0 ? (
        <EmptyState
          title="Belum ada bot"
          description={
            canManage
              ? 'Tambah bot pertama, lalu scan QR dari HP nomor tersebut.'
              : 'Minta admin menambahkan bot untuk nomor WhatsApp Anda.'
          }
        />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2" aria-label="Daftar bot">
          {bots.data.map((b) => (
            <li key={b.id}>
              <BotCard bot={b} canManage={canManage} canLink={canLink} showOwner={seesAll} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
