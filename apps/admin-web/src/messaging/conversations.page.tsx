import type { InboxFilter } from '@recap/core';
import { MessagesSquare } from 'lucide-react';
import { useParams, useSearchParams } from 'react-router';
import { usePermission } from '@/access/auth.query';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import { cn } from '@/lib/utils';
import { ConversationList } from './conversation-list.component';
import { ConversationThread } from './conversation-thread.component';
import { useInboxQuery, useInboxSummaryQuery } from './conversations.query';

const FILTERS: { value: InboxFilter; label: string }[] = [
  { value: 'attention', label: 'Perlu tindakan' },
  { value: 'no_response', label: 'Tidak merespons' },
  { value: 'all', label: 'Semua' },
];

const EMPTY: Record<InboxFilter, string> = {
  attention: 'Tidak ada chat yang menunggu Anda. 🎉',
  no_response: 'Semua kandidat sudah membalas dalam 24 jam.',
  all: 'Belum ada percakapan di nomor WhatsApp ini.',
};

const isFilter = (v: string | null): v is InboxFilter =>
  v === 'attention' || v === 'no_response' || v === 'all';

/**
 * Kotak masuk: daftar chat + isi chat. Desktop berdampingan; HP bergantian
 * (/conversations → daftar, /conversations/:id → isi chat).
 */
export function ConversationsPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const raw = params.get('filter');
  const filter: InboxFilter = isFilter(raw) ? raw : 'attention';
  const list = useInboxQuery(filter);
  const summary = useInboxSummaryQuery();
  const showBot = usePermission('review:all');

  const count = (f: InboxFilter) =>
    f === 'attention'
      ? summary.data?.attention
      : f === 'no_response'
        ? summary.data?.no_response
        : undefined;

  return (
    <>
      <div className={cn(id && 'hidden md:block')}>
        <PageHeader
          title="Percakapan"
          description="Semua chat kandidat di nomor bot. Balas langsung dari sini — terkirim dari nomor bot."
        />
      </div>
      <div className="grid overflow-hidden rounded-lg border bg-card md:h-[calc(100svh-12rem)] md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <section
          aria-label="Kotak masuk"
          className={cn('flex min-h-0 flex-col md:border-r', id && 'hidden md:flex')}
        >
          <div role="tablist" aria-label="Filter" className="flex gap-1 border-b p-2">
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
                    'rounded-md px-2.5 py-1.5 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                    filter === f.value
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-muted',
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
          className={cn(
            'min-h-0',
            id ? 'flex h-[calc(100svh-6rem)] flex-col md:h-auto' : 'hidden md:flex md:flex-col',
          )}
        >
          {id ? (
            <ConversationThread key={id} id={id} showBot={showBot} />
          ) : (
            <div className="grid flex-1 place-items-center p-6 text-center text-sm text-muted-foreground">
              <div className="grid justify-items-center gap-2">
                <MessagesSquare className="size-8" aria-hidden />
                Pilih percakapan untuk membaca & membalas.
              </div>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
