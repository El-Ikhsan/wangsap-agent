import type { RsvpStatus } from '@recap/core';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCheck,
  Clock,
  SendHorizontal,
} from 'lucide-react';
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ReasonDialog } from '@/attendance/reason-dialog.component';
import { useReviewDecisionMutation } from '@/attendance/review.query';
import { actionRule, REVIEW_ACTIONS } from '@/attendance/review-card.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { RSVP_LABEL, StatusBadge } from '@/components/status-badge.component';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatDateTime, formatTime, jakartaYmd } from '@/lib/format';
import { notifyError, notifySuccess } from '@/lib/notify';
import { cn } from '@/lib/utils';
import { ConversationBadges, displayName, MEDIA_LABEL } from './conversation-list.component';
import {
  type ChatMessage,
  type ConversationDetail,
  useConversationQuery,
  useReplyMutation,
  useResolveMutation,
} from './conversations.query';

const SENDER_LABEL = { candidate: null, assistant: 'Asisten', recruiter: 'Recruiter' } as const;

function DeliveryIcon(props: { status: string | null }) {
  const s = props.status;
  const cls = 'size-3.5 shrink-0';
  if (s === 'pending') return <Clock className={cls} aria-label="Menunggu dikirim" />;
  if (s === 'failed')
    return <AlertCircle className={cn(cls, 'text-red-600')} aria-label="Gagal terkirim" />;
  if (s === 'read')
    return <CheckCheck className={cn(cls, 'text-sky-600')} aria-label="Sudah dibaca" />;
  if (s === 'delivered') return <CheckCheck className={cls} aria-label="Terkirim" />;
  if (s === 'sent') return <Check className={cls} aria-label="Terkirim ke server" />;
  return null;
}

function Bubble(props: { m: ChatMessage }) {
  const { m } = props;
  const mine = m.from !== 'candidate';
  const label = SENDER_LABEL[m.from];
  return (
    <li className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] rounded-lg px-3 py-2 text-sm shadow-xs sm:max-w-[70%]',
          mine ? 'bg-emerald-50 dark:bg-emerald-950' : 'bg-card border',
          m.status === 'pending' && 'opacity-70',
        )}
      >
        {label && (
          <p
            className={cn(
              'mb-0.5 text-xs font-medium',
              m.from === 'assistant' ? 'text-violet-700 dark:text-violet-300' : 'text-emerald-700',
            )}
          >
            {label}
          </p>
        )}
        {/* Teks biasa — React meng-escape isinya; jangan pernah dirender sebagai HTML. */}
        <p className="whitespace-pre-wrap break-words">
          {m.text ?? (
            <span className="italic text-muted-foreground">{MEDIA_LABEL[m.type] ?? 'Pesan'}</span>
          )}
        </p>
        <p className="mt-1 flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
          <time dateTime={m.at}>{formatTime(m.at).replace(' WIB', '')}</time>
          {mine && <DeliveryIcon status={m.status} />}
        </p>
      </div>
    </li>
  );
}

/** Gelembung chat dengan pemisah tanggal (WIB). */
function Messages(props: { messages: ChatMessage[] }) {
  const end = useRef<HTMLDivElement>(null);
  const last = props.messages.at(-1)?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: gulir hanya saat ada pesan baru
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [last]);
  let day = '';
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30 px-3 py-3">
      {props.messages.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Belum ada pesan.</p>
      ) : (
        <ol className="grid gap-2" aria-label="Isi percakapan">
          {props.messages.flatMap((m) => {
            const d = jakartaYmd(new Date(m.at));
            const sep =
              d !== day ? (
                <li key={`d-${d}`} className="py-1 text-center">
                  <span className="rounded-full bg-background px-2 py-0.5 text-xs text-muted-foreground shadow-xs">
                    {formatDate(m.at)}
                  </span>
                </li>
              ) : null;
            day = d;
            return sep ? [sep, <Bubble key={m.id} m={m} />] : [<Bubble key={m.id} m={m} />];
          })}
        </ol>
      )}
      <div ref={end} />
    </div>
  );
}

/** Undangan kandidat; bila perlu review, keputusan RSVP bisa diambil di sini. */
function Invitations(props: { items: ConversationDetail['invitations'] }) {
  const decide = useReviewDecisionMutation();
  const [pending, setPending] = useState<{ id: string; from: string; to: RsvpStatus } | null>(null);
  if (props.items.length === 0) return null;
  return (
    <section aria-label="Undangan" className="grid gap-2 border-b px-3 py-2">
      {props.items.slice(0, 2).map((inv) => (
        <div key={inv.invitation_id} className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <CalendarClock className="size-4 text-muted-foreground" aria-hidden />
            <span>
              {inv.position_title ?? `Posisi ${inv.position_code}`} ·{' '}
              {formatDateTime(inv.starts_at)}
            </span>
            <StatusBadge kind="rsvp" status={inv.rsvp_status} />
          </div>
          {inv.needs_review && (
            <div className="flex flex-wrap gap-2">
              {REVIEW_ACTIONS.map((a) => {
                const rule = actionRule(inv.rsvp_status, a.to);
                return (
                  <Button
                    key={a.to}
                    size="sm"
                    variant={a.variant}
                    disabled={decide.isPending || rule === 'same'}
                    onClick={() =>
                      rule === 'needs_reason'
                        ? setPending({ id: inv.invitation_id, from: inv.rsvp_status, to: a.to })
                        : decide.mutate({ invitationId: inv.invitation_id, to: a.to })
                    }
                  >
                    {a.label}
                  </Button>
                );
              })}
            </div>
          )}
        </div>
      ))}
      <ReasonDialog
        open={pending !== null}
        title={pending ? `Ubah ke "${RSVP_LABEL[pending.to].label}"?` : ''}
        description="Perubahan ini di luar alur normal. Tuliskan alasannya — tercatat di riwayat."
        onCancel={() => setPending(null)}
        onSubmit={(reason) => {
          if (pending) decide.mutate({ invitationId: pending.id, to: pending.to, reason });
          setPending(null);
        }}
      />
    </section>
  );
}

function Composer(props: { id: string }) {
  const reply = useReplyMutation(props.id);
  const [text, setText] = useState('');
  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const t = text.trim();
    if (!t || reply.isPending) return;
    reply.mutate(
      { text: t, clientId: crypto.randomUUID() },
      {
        onSuccess: () => setText(''),
        onError: (err) => notifyError('Pesan gagal dikirim', err),
      },
    );
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter = kirim, Shift+Enter = baris baru (seperti WhatsApp Web).
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send();
    if (e.key === 'Enter' && !e.shiftKey) e.preventDefault();
  };
  return (
    <form onSubmit={send} className="grid gap-1 border-t bg-background p-2">
      <div className="flex items-end gap-2">
        <Textarea
          aria-label="Tulis balasan"
          placeholder="Tulis balasan…"
          rows={1}
          maxLength={2000}
          className="max-h-40 min-h-10 flex-1 resize-none"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
        />
        <Button
          type="submit"
          size="icon"
          className="size-10"
          disabled={!text.trim() || reply.isPending}
          aria-label="Kirim"
        >
          <SendHorizontal />
        </Button>
      </div>
      <p className="px-1 text-xs text-muted-foreground">
        Dikirim dari nomor bot. Setelah Anda membalas, asisten diam sementara.
      </p>
    </form>
  );
}

export function ConversationThread(props: { id: string; showBot: boolean }) {
  const q = useConversationQuery(props.id);
  const resolve = useResolveMutation(props.id);

  if (q.isPending) return <LoadingState rows={5} label="Memuat percakapan…" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const { conversation: c, messages, invitations } = q.data;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-start gap-2 border-b px-2 py-2">
        <Button asChild variant="ghost" size="icon" className="md:hidden" aria-label="Kembali">
          <Link to="/conversations">
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{displayName(c)}</h2>
          <p className="truncate font-mono text-xs text-muted-foreground">
            {c.contact_name ? c.phone_masked : ''}
            {props.showBot ? `${c.contact_name ? ' · ' : ''}${c.bot_name}` : ''}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            <ConversationBadges item={c} />
          </div>
        </div>
      </header>
      {c.escalation && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 border-b bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-50"
        >
          <p className="min-w-0 flex-1">
            <span className="font-medium">Diteruskan asisten</span> (
            {formatDateTime(c.escalation.since)})
            {c.escalation.reason ? `: ${c.escalation.reason}` : ''}
          </p>
          <Button
            size="sm"
            variant="outline"
            disabled={resolve.isPending}
            onClick={() =>
              resolve.mutate(undefined, {
                onSuccess: () => notifySuccess('Ditandai selesai'),
                onError: (e) => notifyError('Gagal menandai selesai', e),
              })
            }
          >
            Tandai selesai
          </Button>
        </div>
      )}
      <Invitations items={invitations} />
      <Messages messages={messages} />
      <Composer id={props.id} />
    </div>
  );
}
