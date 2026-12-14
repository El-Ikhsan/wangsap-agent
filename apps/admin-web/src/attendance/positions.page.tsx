import { CalendarPlus, Download, EllipsisVertical, Pencil, Plus, Send } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { usePermission } from '@/access/auth.query';
import { columnHelper, DataTable } from '@/components/data-table.component';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { FilterSelect } from '@/components/filter-select.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { type Period, periodSearch, usePeriod } from '@/lib/period';
import { cn } from '@/lib/utils';
import { exportCsvUrl, type RecapCount, useRecapCountsQuery } from '@/recap/recap.query';
import { CreateSlotDialog } from './create-slot-dialog.component';
import { InterviewPeriodFilter } from './interview-period-filter.component';
import { InviteDialog } from './invite-dialog.component';
import { PositionDialog, usePositionEditor } from './position-dialog.component';
import { type PositionItem, positionPath, usePositionsQuery } from './positions.query';
import { useSlotsQuery } from './slots.query';

const ALL = '__all__';
const STATUS_OPTIONS = [
  { value: ALL, label: 'Semua status' },
  { value: 'open', label: 'Dibuka' },
  { value: 'closed', label: 'Ditutup' },
] as const;

/** Satu baris daftar lowongan: lowongan + angka pada periode terpilih. */
export interface PositionRow {
  position: PositionItem;
  slots: number;
  invited: number;
  confirmed: number;
  pending: number;
  declined: number;
  attended: number;
}

/** Gabungkan lowongan dengan jumlah slot & rekap per posisi (pada periode terpilih). */
export function positionRows(
  positions: readonly PositionItem[],
  counts: readonly RecapCount[],
  slotCodes: readonly string[],
): PositionRow[] {
  return positions.map((p) => {
    const mine = counts.filter((c) => c.position_code === p.code);
    const sum = (pred: (c: RecapCount) => boolean) =>
      mine.filter(pred).reduce((n, c) => n + c.count, 0);
    return {
      position: p,
      slots: slotCodes.filter((code) => code === p.code).length,
      // Undangan lama yang sudah dijadwalkan ulang tidak dihitung (kandidat ada di undangan baru).
      invited: sum((c) => c.rsvp_status !== 'rescheduled'),
      confirmed: sum((c) => c.rsvp_status === 'confirmed'),
      pending: sum((c) => c.rsvp_status === 'invited' || c.rsvp_status === 'no_response'),
      declined: sum((c) => c.rsvp_status === 'declined'),
      attended: sum((c) => c.attendance_status === 'attended'),
    };
  });
}

/** Angka; 0 dipudarkan supaya yang penting menonjol. */
const Count = (props: { n: number; className?: string }) => (
  <span
    className={cn('tabular-nums', props.n === 0 ? 'text-muted-foreground/50' : props.className)}
  >
    {props.n}
  </span>
);

const pc = columnHelper<PositionRow>();
function columns(period: Period, showSlots: boolean, menu: RowMenu | null) {
  return pc.columns([
    pc.accessor((r) => r.position.title, {
      id: 'title',
      header: 'Lowongan',
      cell: (x) => (
        <Link
          to={`${positionPath(x.row.original.position.code)}${periodSearch(period)}`}
          className="font-medium text-primary hover:underline"
        >
          {x.getValue()}
        </Link>
      ),
    }),
    pc.accessor((r) => r.position.is_open, {
      id: 'status',
      header: 'Status',
      cell: (x) => (
        <Badge variant={x.getValue() ? 'default' : 'outline'}>
          {x.getValue() ? 'Dibuka' : 'Ditutup'}
        </Badge>
      ),
    }),
    ...(showSlots
      ? [pc.accessor('slots', { header: 'Slot', cell: (x) => <Count n={x.getValue()} /> })]
      : []),
    pc.accessor('invited', {
      header: 'Diundang',
      cell: (x) => <Count n={x.getValue()} className="font-medium" />,
    }),
    pc.accessor('confirmed', {
      header: 'Konfirmasi',
      cell: (x) => <Count n={x.getValue()} className="text-emerald-700" />,
    }),
    pc.accessor('pending', {
      header: 'Belum jawab',
      cell: (x) => <Count n={x.getValue()} className="text-amber-700" />,
    }),
    pc.accessor('declined', {
      header: 'Tolak',
      cell: (x) => <Count n={x.getValue()} className="text-red-700" />,
    }),
    pc.accessor('attended', {
      header: 'Hadir',
      cell: (x) => <Count n={x.getValue()} className="text-emerald-700" />,
    }),
    ...(menu
      ? [
          pc.display({
            id: 'actions',
            header: () => <span className="sr-only">Aksi</span>,
            cell: (x) => <RowActions position={x.row.original.position} menu={menu} />,
          }),
        ]
      : []),
  ]);
}

/** Aksi per baris (menu ⋮); null = aksi tidak diizinkan. */
interface RowMenu {
  invite: ((p: PositionItem) => void) | null;
  createSlot: ((p: PositionItem) => void) | null;
  edit: ((p: PositionItem) => void) | null;
}

function RowActions(props: { position: PositionItem; menu: RowMenu }) {
  const { position: p, menu } = props;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className="size-8"
          aria-label={`Aksi lowongan ${p.title}`}
        >
          <EllipsisVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {menu.invite && (
          <DropdownMenuItem onSelect={() => menu.invite?.(p)}>
            <Send /> Undang kandidat
          </DropdownMenuItem>
        )}
        {menu.createSlot && (
          <DropdownMenuItem disabled={!p.is_open} onSelect={() => menu.createSlot?.(p)}>
            <CalendarPlus /> Buat slot
          </DropdownMenuItem>
        )}
        {menu.edit && (
          <DropdownMenuItem onSelect={() => menu.edit?.(p)}>
            <Pencil /> Ubah lowongan
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Pintu masuk alur rekrutmen (ala konsol cloud): daftar lowongan + angka periode terpilih.
 * Buka lowongan → buat slot → undang kandidat → pantau rekap, semuanya di halaman lowongan.
 */
export function PositionsPage() {
  const [period, setPeriod] = usePeriod();
  const navigate = useNavigate();
  const canManage = usePermission('settings:manage');
  const canInvite = usePermission('invite:own', 'invite:all');
  const canRecap = usePermission('recap:own', 'recap:all');
  const canExport = usePermission('export:all');
  const editor = usePositionEditor();

  const positions = usePositionsQuery();
  const counts = useRecapCountsQuery(period, { enabled: canRecap });
  const slots = useSlotsQuery(period, { enabled: canInvite });
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string>(ALL);

  // Dialog aksi baris: lowongan mana & aksi apa.
  const [action, setAction] = useState<{ kind: 'invite' | 'slot'; position: PositionItem } | null>(
    null,
  );
  const openEditor = editor.openDialog;
  const menu = useMemo<RowMenu | null>(
    () =>
      canInvite || canManage
        ? {
            invite: canInvite ? (p) => setAction({ kind: 'invite', position: p }) : null,
            createSlot: canInvite ? (p) => setAction({ kind: 'slot', position: p }) : null,
            edit: canManage ? openEditor : null,
          }
        : null,
    [canInvite, canManage, openEditor],
  );
  const cols = useMemo(() => columns(period, canInvite, menu), [period, canInvite, menu]);
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const all = positionRows(
      positions.data ?? [],
      counts.data ?? [],
      (slots.data ?? []).map((s) => s.position_code),
    );
    return all.filter(({ position: p }) => {
      if (status === 'open' && !p.is_open) return false;
      if (status === 'closed' && p.is_open) return false;
      if (term && !`${p.title} ${p.details.placement ?? ''}`.toLowerCase().includes(term))
        return false;
      return true;
    });
  }, [positions.data, counts.data, slots.data, q, status]);

  return (
    <>
      <PageHeader
        title="Lowongan"
        description="Buka lowongan untuk membuat slot, mengundang kandidat, dan melihat rekapnya."
        actions={
          <>
            {canExport && (
              <Button asChild variant="outline">
                <a href={exportCsvUrl(period)} download>
                  <Download /> Export CSV
                </a>
              </Button>
            )}
            {canManage && (
              <Button onClick={() => editor.openDialog(null)}>
                <Plus /> Buat lowongan
              </Button>
            )}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="period">Periode interview</Label>
          <InterviewPeriodFilter id="period" period={period} onChange={setPeriod} />
        </div>
        <FilterSelect
          id="position-status"
          label="Status"
          value={status}
          onChange={setStatus}
          options={STATUS_OPTIONS}
        />
        <div className="grid gap-1.5">
          <Label htmlFor="position-search">Cari</Label>
          <Input
            id="position-search"
            className="w-full sm:w-56"
            placeholder="Kode, posisi, penempatan"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>

      {positions.isPending ? (
        <LoadingState rows={3} />
      ) : positions.isError ? (
        <ErrorState error={positions.error} onRetry={() => positions.refetch()} />
      ) : counts.isError ? (
        <ErrorState error={counts.error} onRetry={() => counts.refetch()} />
      ) : positions.data.length === 0 ? (
        <EmptyState
          title="Belum ada lowongan"
          description={
            canManage
              ? 'Langkah pertama: buat lowongan, lalu buat slot dan undang kandidat.'
              : 'Minta admin membuat lowongan terlebih dahulu.'
          }
          action={
            canManage && (
              <Button className="mt-2" onClick={() => editor.openDialog(null)}>
                <Plus /> Buat lowongan
              </Button>
            )
          }
        />
      ) : (
        <DataTable
          caption="Daftar lowongan"
          columns={cols}
          data={rows}
          getRowId={(r) => r.position.code}
          empty="Tidak ada lowongan yang cocok dengan filter."
        />
      )}
      {canManage && (
        <PositionDialog
          open={editor.open}
          editing={editor.editing}
          onOpenChange={editor.setOpen}
          onSaved={(p) => navigate(`${positionPath(p.code)}${periodSearch(period)}`)}
        />
      )}
      {action && (
        <>
          <CreateSlotDialog
            key={`slot-${action.position.code}`}
            positionCode={action.position.code}
            positionTitle={action.position.title}
            open={action.kind === 'slot'}
            onOpenChange={(o) => !o && setAction(null)}
          />
          <InviteDialog
            positionCode={action.position.code}
            positionTitle={action.position.title}
            open={action.kind === 'invite'}
            onOpenChange={(o) => !o && setAction(null)}
            onCreateSlot={() => setAction({ kind: 'slot', position: action.position })}
          />
        </>
      )}
    </>
  );
}
