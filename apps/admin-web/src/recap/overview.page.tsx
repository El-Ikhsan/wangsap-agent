import { ChevronRight, MessageSquareWarning, Smartphone } from 'lucide-react';
import { Link } from 'react-router';
import { usePermission } from '@/access/auth.query';
import { useBotHealthQuery } from '@/channels/channels.query';
import { ErrorState } from '@/components/error-state.component';
import { PageHeader } from '@/components/page-header.component';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { addDays, formatYmd, jakartaYmd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useInboxSummaryQuery } from '@/messaging/conversations.query';
import { type RecapCount, useRecapCountsQuery } from './recap.query';

/** Muat ulang tiap 60 detik — TanStack Query hanya menjalankannya saat tab aktif. */
const REFRESH = { refetchInterval: 60_000 };

const GROUPS = [
  { label: 'Hadir/Konfirmasi', statuses: ['confirmed'], tone: 'text-emerald-700' },
  { label: 'Menolak', statuses: ['declined'], tone: 'text-red-700' },
  { label: 'Minta jadwal ulang', statuses: ['reschedule_requested'], tone: 'text-amber-700' },
  { label: 'Belum membalas', statuses: ['invited', 'no_response'], tone: 'text-zinc-700' },
] as const;

export const groupDay = (items: readonly RecapCount[], date: string) =>
  GROUPS.map((g) => ({
    ...g,
    count: items
      .filter(
        (i) =>
          i.interview_date === date && (g.statuses as readonly string[]).includes(i.rsvp_status),
      )
      .reduce((n, i) => n + i.count, 0),
  }));

function DayCard(props: { title: string; date: string; items: readonly RecapCount[] }) {
  const groups = groupDay(props.items, props.date);
  const total = groups.reduce((n, g) => n + g.count, 0);
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-baseline justify-between gap-2">
          <span>{props.title}</span>
          <span className="text-sm font-normal text-muted-foreground">{formatYmd(props.date)}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-sm text-muted-foreground">
          {total === 0 ? 'Tidak ada interview' : `${total} kandidat diundang`}
        </p>
        <dl className="grid grid-cols-2 gap-3">
          {groups.map((g) => (
            <div key={g.label} className="rounded-md bg-muted/60 p-2">
              <dt className="text-xs text-muted-foreground">{g.label}</dt>
              <dd className={cn('text-2xl font-semibold tabular-nums', g.tone)}>{g.count}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

/** Chat yang perlu tindakan recruiter (review/eskalasi) — dikerjakan di Percakapan. */
function ReviewCard() {
  const canReview = usePermission('review:own', 'review:all');
  const summary = useInboxSummaryQuery({ enabled: canReview });
  if (!canReview) return null;
  return (
    <Link
      to="/conversations"
      className="rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <Card className="h-full gap-2 transition-colors hover:bg-muted/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquareWarning className="size-4" aria-hidden /> Perlu tindakan
            <ChevronRight className="ml-auto size-4 text-muted-foreground" aria-hidden />
          </CardTitle>
        </CardHeader>
        <CardContent>
          {summary.isPending ? (
            <Skeleton className="h-8 w-16" />
          ) : summary.isError ? (
            <p className="text-sm text-destructive">Gagal memuat</p>
          ) : (
            <p className="text-3xl font-semibold tabular-nums">{summary.data.attention}</p>
          )}
          <p className="text-sm text-muted-foreground">chat perlu dicek di Percakapan</p>
        </CardContent>
      </Card>
    </Link>
  );
}

function ChannelCard() {
  const canSee = usePermission('health:own', 'health:all');
  const health = useBotHealthQuery({ ...REFRESH, enabled: canSee });
  if (!canSee) return null;
  const items = health.data ?? [];
  const active = items.filter((b) => b.status === 'active').length;
  const ok = items.length > 0 && active === items.length;
  return (
    <Link
      to="/channels"
      className="rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <Card className="h-full gap-2 transition-colors hover:bg-muted/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Smartphone className="size-4" aria-hidden /> Nomor WhatsApp
            <ChevronRight className="ml-auto size-4 text-muted-foreground" aria-hidden />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {health.isPending ? (
            <Skeleton className="h-6 w-24" />
          ) : health.isError ? (
            <p className="text-sm text-destructive">Gagal memuat</p>
          ) : (
            <>
              <Badge
                variant="outline"
                className={
                  ok
                    ? 'border-emerald-200 bg-emerald-100 text-emerald-900'
                    : 'border-red-200 bg-red-100 text-red-900'
                }
              >
                {ok ? 'Semua terhubung' : 'Perlu perhatian'}
              </Badge>
              <p className="text-sm text-muted-foreground">
                {items.length === 0
                  ? 'Belum ada nomor bot'
                  : `${active} dari ${items.length} nomor aktif`}
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}

export function OverviewPage() {
  const today = jakartaYmd();
  const tomorrow = addDays(today, 1);
  const counts = useRecapCountsQuery({ date_from: today, date_to: tomorrow }, REFRESH);

  return (
    <>
      <PageHeader title="Ringkasan" description="Diperbarui otomatis tiap menit." />
      {counts.isError ? (
        <ErrorState error={counts.error} onRetry={() => counts.refetch()} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {counts.isPending ? (
            <>
              <Skeleton className="h-56" />
              <Skeleton className="h-56" />
            </>
          ) : (
            <>
              <DayCard title="Hari ini" date={today} items={counts.data} />
              <DayCard title="Besok" date={tomorrow} items={counts.data} />
            </>
          )}
        </div>
      )}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <ReviewCard />
        <ChannelCard />
      </div>
    </>
  );
}
