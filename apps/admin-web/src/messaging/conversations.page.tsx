import type { InboxFilter } from '@recap/core';
import { MessagesSquare } from 'lucide-react';
import { useParams, useSearchParams } from 'react-router';
import { usePermission } from '@/access/auth.query';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { cn } from '@/lib/utils';
import { ConversationList } from './conversation-list.component';
import { ConversationThread } from './conversation-thread.component';
import { useInboxQuery, useInboxSummaryQuery } from './conversations.query';

/** Filter yang ditampilkan di UI (filter "tidak merespons" API tidak dipakai lagi). */
type UiFilter = Extract<InboxFilter, 'attention' | 'ai_off' | 'all'>;

const FILTERS: { value: UiFilter; label: string }[] = [
  { value: 'attention', label: 'Perlu tindakan' },
  { value: 'ai_off', label: 'AI nonaktif' },
  { value: 'all', label: 'Semua' },
];

const EMPTY: Record<UiFilter, string> = {
  attention: 'Tidak ada chat yang menunggu Anda. 🎉',
  ai_off: 'Semua chat masih dibalas AI. Membalas manual akan menonaktifkan AI di chat itu.',
  all: 'Belum ada percakapan di nomor WhatsApp ini.',
};

const isFilter = (v: string | null): v is UiFilter =>
  v === 'attention' || v === 'ai_off' || v === 'all';

/**
 * Kotak masuk: daftar chat + isi chat. Desktop berdampingan; HP bergantian
 * (/conversations → daftar, /conversations/:id → isi chat).
 */
export function ConversationsPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const raw = params.get('filter');
  const filter: UiFilter = isFilter(raw) ? raw : 'attention';
  const list = useInboxQuery(filter);
  const summary = useInboxSummaryQuery();
  const showBot = usePermission('review:all');

  const count = (f: UiFilter) =>
    f === 'attention' ? summary.data?.attention : f === 'ai_off' ? summary.data?.ai_off : undefined;

  return (
    // Ala WhatsApp Web: memenuhi layar, tanpa bingkai. HP: tinggi layar dikurangi header (h-14).
    <div className="grid h-[calc(100svh-3.5rem)] bg-background md:h-svh md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
      <section
        aria-label="Kotak masuk"
        className={cn('flex min-h-0 flex-col md:border-r', id && 'hidden md:flex')}
      >
        <h1 className="px-4 pt-4 pb-2 text-xl font-bold">Percakapan</h1>
        <div role="tablist" aria-label="Filter" className="flex flex-wrap gap-2 px-4 pb-2">
          {FILTERS.map((f) => {
            const n = count(f.value);
            return (
              <button
                key={f.value}
                type="button"
                role="tab"
                aria-selected={filter === f.value}
                onClick={() => setParams(f.value === 'attention' ? {} : { filter: f.value })}
                className={cn(
                  'rounded-full px-3 py-1 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                  filter === f.value
                    ? 'bg-emerald-100 font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-muted text-muted-foreground hover:bg-muted/70',
                )}
              >
                {f.label}
                {n ? ` (${n})` : ''}
              </button>
            );
          })}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.isPending ? (
            <LoadingState rows={5} label="Memuat percakapan…" />
          ) : list.isError ? (
            <ErrorState error={list.error} onRetry={() => list.refetch()} />
          ) : list.data.length === 0 ? (
            <EmptyState title="Kosong" description={EMPTY[filter]} />
          ) : (
            <ConversationList items={list.data} showBot={showBot} />
          )}
        </div>
      </section>
      <section
        aria-label="Isi chat"
        className={cn('min-h-0 flex-col', id ? 'flex' : 'hidden md:flex')}
      >
        {id ? (
          <ConversationThread key={id} id={id} showBot={showBot} />
        ) : (
          <div className="grid flex-1 place-items-center bg-muted/50 p-6 text-center text-sm text-muted-foreground">
            <div className="grid justify-items-center gap-2">
              <MessagesSquare className="size-8" aria-hidden />
              Pilih percakapan untuk membaca & membalas.
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
