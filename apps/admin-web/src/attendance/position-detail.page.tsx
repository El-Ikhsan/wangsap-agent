import { CalendarPlus, Check, Download, Pencil, Send } from 'lucide-react';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { usePermission } from '@/access/auth.query';
import { Breadcrumbs } from '@/components/breadcrumbs.component';
import { DateRangePicker } from '@/components/date-range-picker.component';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import { PageTabs } from '@/components/page-tabs.component';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { periodSearch, usePeriod } from '@/lib/period';
import { cn } from '@/lib/utils';
import {
  exportCsvUrl,
  type RecapCount,
  useRecapCountsQuery,
  useRecapDetailsQuery,
} from '@/recap/recap.query';
import { RecapDetailTable } from '@/recap/recap-tables.component';
import { CreateSlotDialog } from './create-slot-dialog.component';
import { InviteDialog } from './invite-dialog.component';
import { DETAIL_FIELDS } from './position.schema';
import { PositionDialog, usePositionEditor } from './position-dialog.component';
import { type PositionItem, usePositionsQuery } from './positions.query';
import { type Slot, useSlotsQuery } from './slots.query';
import { SlotsTable } from './slots-table.component';

/** Ringkasan angka satu lowongan pada periode terpilih (dari data rekap). */
export function summarize(counts: readonly RecapCount[]) {
  const sum = (pred: (c: RecapCount) => boolean) =>
    counts.filter(pred).reduce((n, c) => n + c.count, 0);
  return [
    { label: 'Diundang', value: sum(() => true), tone: '' },
    {
      label: 'Konfirmasi',
      value: sum((c) => c.rsvp_status === 'confirmed'),
      tone: 'text-emerald-700',
    },
    {
      label: 'Belum jawab',
      value: sum((c) => c.rsvp_status === 'invited' || c.rsvp_status === 'no_response'),
      tone: 'text-amber-700',
    },
    {
      label: 'Ganti jadwal',
      value: sum((c) => c.rsvp_status === 'reschedule_requested'),
      tone: 'text-amber-700',
    },
    { label: 'Tolak', value: sum((c) => c.rsvp_status === 'declined'), tone: 'text-red-700' },
    {
      label: 'Hadir',
      value: sum((c) => c.attendance_status === 'attended'),
      tone: 'text-emerald-700',
    },
    {
      label: 'Tidak datang',
      value: sum((c) => c.attendance_status === 'no_show'),
      tone: 'text-red-700',
    },
  ];
}

function SummaryStrip(props: { counts: readonly RecapCount[] }) {
  return (
    <dl
      aria-label="Ringkasan lowongan"
      className="mb-4 grid grid-cols-2 divide-y rounded-lg border sm:grid-cols-4 sm:divide-y-0 lg:grid-cols-7 lg:divide-x"
    >
      {summarize(props.counts).map((s) => (
        <div key={s.label} className="px-4 py-3">
          <dt className="text-xs text-muted-foreground">{s.label}</dt>
          <dd
            className={cn(
              'text-xl font-semibold tabular-nums',
              s.value === 0 ? 'text-muted-foreground/50' : s.tone,
            )}
          >
            {s.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Langkah awal ala "Getting started" konsol cloud: lowongan → slot → undang.
 * Disembunyikan bila semua langkah sudah selesai pada periode ini.
 */
function GettingStarted(props: { slots: Slot[]; invited: number }) {
  const steps = [
    { label: 'Buat lowongan', done: true, hint: 'Sudah dibuat.' },
    {
      label: 'Buat slot interview',
      done: props.slots.length > 0,
      hint: 'Tombol “Buat slot” di kanan atas.',
    },
    {
      label: 'Undang kandidat',
      done: props.invited > 0,
      hint: 'Tombol “Undang kandidat” di kanan atas.',
    },
  ];
  if (steps.every((s) => s.done)) return null;
  const current = steps.findIndex((s) => !s.done);
  return (
    <ol
      aria-label="Langkah"
      className="mb-4 grid gap-2 rounded-lg border bg-muted/30 p-4 sm:grid-cols-3"
    >
      {steps.map((s, i) => (
        <li key={s.label} className="flex gap-3" aria-current={i === current ? 'step' : undefined}>
          <span
            aria-hidden
            className={cn(
              'grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold',
              s.done && 'border-emerald-600 bg-emerald-600 text-white',
              i === current && 'border-primary text-primary',
            )}
          >
            {s.done ? <Check className="size-3.5" /> : i + 1}
          </span>
          <span className="min-w-0">
            <span
              className={cn(
                'block text-sm font-medium',
                !s.done && i !== current && 'text-muted-foreground',
              )}
            >
              {s.label}
            </span>
            {i === current && <span className="block text-xs text-muted-foreground">{s.hint}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

function InfoTab(props: { position: PositionItem }) {
  const d = props.position.details as Record<string, string | null | undefined>;
  return (
    <dl className="divide-y rounded-lg border">
      {DETAIL_FIELDS.map((f) => (
        <div key={f.name} className="grid gap-1 px-4 py-3 sm:grid-cols-[12rem_1fr]">
          <dt className="text-sm text-muted-foreground">{f.label}</dt>
          <dd className="whitespace-pre-line text-sm">
            {d[f.name] || (
              <span className="text-muted-foreground/60">
                — (asisten menjawab “akan diinformasikan saat interview”)
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

type Tab = 'slots' | 'candidates' | 'info';

/**
 * Satu halaman untuk satu lowongan: buat slot → undang kandidat → pantau rekap.
 * Tab di URL (?tab=), periode di URL (?date_from&date_to) — bisa dibagikan via link.
 */
export function PositionDetailPage() {
  const code = useParams().code ?? '';
  const [params, setParams] = useSearchParams();
  const [period, setPeriod] = usePeriod();
  const canManage = usePermission('settings:manage');
  const canInvite = usePermission('invite:own', 'invite:all');
  const canRecap = usePermission('recap:own', 'recap:all');
  const canExport = usePermission('export:all');
  const editor = usePositionEditor();
  const [dialog, setDialog] = useState<'slot' | 'invite' | null>(null);

  const filter = { ...period, position: code };
  const positions = usePositionsQuery();
  const counts = useRecapCountsQuery(filter, { enabled: canRecap });
  const slots = useSlotsQuery(filter, { enabled: canInvite });

  const tabs = [
    ...(canInvite ? [{ value: 'slots' as const, label: 'Jadwal' }] : []),
    ...(canRecap ? [{ value: 'candidates' as const, label: 'Kandidat' }] : []),
    { value: 'info' as const, label: 'Info lowongan' },
  ];
  const asked = params.get('tab');
  const tab: Tab = tabs.find((t) => t.value === asked)?.value ?? tabs[0]?.value ?? 'info';
  const setTab = (t: Tab) =>
    setParams(
      (prev) => {
        const sp = new URLSearchParams(prev);
        if (t === tabs[0]?.value) sp.delete('tab');
        else sp.set('tab', t);
        return sp;
      },
      { replace: true },
    );

  if (positions.isPending) return <LoadingState rows={5} />;
  if (positions.isError)
    return <ErrorState error={positions.error} onRetry={() => positions.refetch()} />;
  const position = positions.data.find((p) => p.code === code);
  const crumbs = [
    { label: 'Lowongan', to: `/positions${periodSearch(period)}` },
    { label: position?.title ?? 'Tidak ditemukan' },
  ];
  if (!position)
    return (
      <>
        <Breadcrumbs items={crumbs} />
        <EmptyState title="Lowongan tidak ditemukan" />
      </>
    );

  const invited = (counts.data ?? []).reduce((n, c) => n + c.count, 0);

  return (
    <>
      <Breadcrumbs items={crumbs} />
      <PageHeader
        title={position.title}
        description={position.details.placement ?? undefined}
        actions={
          <>
            {canManage && (
              <Button variant="outline" onClick={() => editor.openDialog(position)}>
                <Pencil /> Ubah
              </Button>
            )}
            {canExport && (
              <Button asChild variant="outline">
                <a href={exportCsvUrl(filter)} download>
                  <Download /> Export CSV
                </a>
              </Button>
            )}
            {canInvite && (
              <>
                <Button
                  variant="outline"
                  disabled={!position.is_open}
                  onClick={() => setDialog('slot')}
                >
                  <CalendarPlus /> Buat slot
                </Button>
                <Button onClick={() => setDialog('invite')}>
                  <Send /> Undang kandidat
                </Button>
              </>
            )}
          </>
        }
      />
      <div className="-mt-2 mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Badge variant={position.is_open ? 'default' : 'outline'}>
          {position.is_open ? 'Dibuka' : 'Ditutup'}
        </Badge>
        {!position.is_open && canInvite && (
          <span className="text-muted-foreground">
            Lowongan ditutup — slot baru tidak bisa dibuat.
          </span>
        )}
      </div>

      <div className="mb-4 grid gap-1.5">
        <Label htmlFor="period">Periode interview</Label>
        <DateRangePicker
          id="period"
          from={period.date_from}
          to={period.date_to}
          onChange={(r) => setPeriod({ date_from: r.from, date_to: r.to })}
        />
      </div>

      {canRecap &&
        (counts.isError ? (
          <ErrorState error={counts.error} onRetry={() => counts.refetch()} />
        ) : (
          <SummaryStrip counts={counts.data ?? []} />
        ))}
      {canInvite && position.is_open && slots.isSuccess && counts.isSuccess && (
        <GettingStarted slots={slots.data} invited={invited} />
      )}

      <PageTabs label="Bagian lowongan" value={tab} onChange={setTab} tabs={tabs} />
      {tab === 'slots' && <SlotsSection query={slots} />}
      {tab === 'candidates' && <CandidatesSection filter={filter} />}
      {tab === 'info' && <InfoTab position={position} />}

      {canManage && (
        <PositionDialog open={editor.open} editing={editor.editing} onOpenChange={editor.setOpen} />
      )}
      {canInvite && (
        <>
          <CreateSlotDialog
            positionCode={code}
            positionTitle={position.title}
            open={dialog === 'slot'}
            onOpenChange={(o) => setDialog(o ? 'slot' : null)}
          />
          <InviteDialog
            positionCode={code}
            positionTitle={position.title}
            open={dialog === 'invite'}
            onOpenChange={(o) => setDialog(o ? 'invite' : null)}
            {...(position.is_open ? { onCreateSlot: () => setDialog('slot') } : {})}
          />
        </>
      )}
    </>
  );
}

function SlotsSection(props: { query: ReturnType<typeof useSlotsQuery> }) {
  const { query } = props;
  if (query.isPending) return <LoadingState rows={3} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (query.data.length === 0)
    return (
      <EmptyState
        title="Belum ada slot pada periode ini"
        description="Buat slot lewat tombol “Buat slot”, lalu “Undang kandidat”."
      />
    );
  return <SlotsTable slots={query.data} />;
}

function CandidatesSection(props: { filter: Parameters<typeof useRecapDetailsQuery>[0] }) {
  const details = useRecapDetailsQuery(props.filter);
  if (details.isPending) return <LoadingState rows={5} />;
  if (details.isError)
    return <ErrorState error={details.error} onRetry={() => details.refetch()} />;
  if (details.data.length === 0) return <EmptyState title="Belum ada kandidat pada periode ini" />;
  return <RecapDetailTable items={details.data} />;
}
