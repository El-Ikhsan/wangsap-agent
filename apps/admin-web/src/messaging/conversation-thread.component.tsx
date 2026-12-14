import type { RsvpStatus } from '@recap/core';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  BotOff,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronDown,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatDateTime, formatTime, jakartaYmd } from '@/lib/format';
import { notifyError, notifySuccess } from '@/lib/notify';
import { cn } from '@/lib/utils';
import {
  ContactAvatar,
  displayName,
  MEDIA_LABEL,
  needsAction,
  phoneLabel,
  REVIEW_HINT,
  ReviewLabel,
  showsPhoneInSubtitle,
} from './conversation-list.component';
import {
  type ChatMessage,
  type ConversationDetail,
  useAgentToggleMutation,
  useConversationQuery,
  useMarkSeen,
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
          'min-w-0 max-w-[85%] rounded-lg px-2.5 py-1.5 text-sm shadow-xs sm:max-w-[65%]',
          mine
            ? 'rounded-tr-none bg-[#d9fdd3] text-[#111b21] dark:bg-[#005c4b] dark:text-[#e9edef]'
            : 'rounded-tl-none bg-white text-[#111b21] dark:bg-[#202c33] dark:text-[#e9edef]',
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
        {/* Isi chat tampil utuh; kata/tautan sangat panjang dipatahkan agar tidak keluar gelembung. */}
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
          {m.text ?? (
            <span className="italic text-muted-foreground">{MEDIA_LABEL[m.type] ?? 'Pesan'}</span>
          )}
        </p>
        <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-[#667781] dark:text-[#8696a0]">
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
    <div className="min-h-0 flex-1 overflow-y-auto bg-[#efeae2] px-4 py-3 md:px-[6%] dark:bg-[#0b141a]">
      {props.messages.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Belum ada pesan.</p>
      ) : (
        <ol className="grid gap-1.5" aria-label="Isi percakapan">
          {props.messages.flatMap((m) => {
            const d = jakartaYmd(new Date(m.at));
            const sep =
              d !== day ? (
                <li key={`d-${d}`} className="py-1 text-center">
                  <span className="rounded-lg bg-white px-3 py-1 text-xs text-[#54656f] shadow-xs dark:bg-[#182229] dark:text-[#8696a0]">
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

/**
 * Undangan kandidat, satu baris per undangan. Bila perlu dicek, status RSVP bisa diubah lewat
 * menu "Ubah status"; status yang sudah benar cukup ditutup dengan tombol "Selesai".
 */
function Invitations(props: { items: ConversationDetail['invitations'] }) {
  const decide = useReviewDecisionMutation();
  const [pending, setPending] = useState<{ id: string; from: string; to: RsvpStatus } | null>(null);
  if (props.items.length === 0) return null;
  return (
    <section aria-label="Undangan" className="grid gap-1 border-b bg-background px-4 py-2">
      {props.items.slice(0, 2).map((inv) => (
        <div key={inv.invitation_id} className="flex min-h-8 items-center gap-2 text-sm">
          <CalendarClock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 truncate">
            {inv.position_title ?? `Posisi ${inv.position_code}`}
            <span className="text-muted-foreground"> · {formatDateTime(inv.starts_at)}</span>
          </span>
          <StatusBadge kind="rsvp" status={inv.rsvp_status} />
          {inv.needs_review && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto h-7 px-2 text-muted-foreground"
                  disabled={decide.isPending}
                >
                  Ubah status <ChevronDown aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {REVIEW_ACTIONS.map((a) => {
                  const rule = actionRule(inv.rsvp_status, a.to);
                  return (
                    <DropdownMenuItem
                      key={a.to}
                      disabled={rule === 'same'}
                      onSelect={() =>
                        rule === 'needs_reason'
                          ? setPending({ id: inv.invitation_id, from: inv.rsvp_status, to: a.to })
                          : decide.mutate({ invitationId: inv.invitation_id, to: a.to })
                      }
                    >
                      {a.label}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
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

/** "pukul 16.30" bila hari ini, selain itu tanggal + jam (WIB). */
function formatResume(iso: string) {
  const sameDay = jakartaYmd(new Date(iso)) === jakartaYmd();
  return sameDay ? `pukul ${formatTime(iso)}` : formatDateTime(iso);
}

/**
 * Status AI per chat. Membalas manual (dashboard / langsung dari WhatsApp) menonaktifkan AI agar
 * tidak ada jawaban ganda; tombol ini mengaktifkannya lagi — atau mematikannya lebih dulu.
 */
function AgentToggle(props: {
  id: string;
  paused: boolean;
  resumesAt: string | null;
  /** Pesan terakhir dari kandidat & belum dibalas → AI bisa langsung membalasnya. */
  waiting: boolean;
}) {
  const toggle = useAgentToggleMutation(props.id);
  const set = (enabled: boolean, replyNow = false) =>
    toggle.mutate(
      { enabled, replyNow },
      {
        onSuccess: () =>
          notifySuccess(
            !enabled
              ? 'AI dinonaktifkan di chat ini'
              : replyNow
                ? 'AI aktif — membalas pesan terakhir kandidat'
                : 'AI aktif lagi di chat ini',
          ),
        onError: (e) => notifyError('Gagal mengubah status AI', e),
      },
    );
  if (props.paused)
    return (
      <div className="flex shrink-0 items-center gap-2">
        <span className="hidden text-right text-xs leading-tight text-muted-foreground sm:block">
          <span className="block">
            <BotOff className="mr-1 inline size-3.5" aria-hidden />
            AI nonaktif
          </span>
          {props.resumesAt && (
            <span className="block">aktif lagi otomatis {formatResume(props.resumesAt)}</span>
          )}
        </span>
        {props.waiting ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="h-8" disabled={toggle.isPending}>
                <Bot aria-hidden /> Aktifkan AI <ChevronDown aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => set(true, true)}>
                Aktifkan & balas pesan terakhir
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => set(true)}>
                Aktifkan saja (tunggu pesan baru)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button size="sm" className="h-8" disabled={toggle.isPending} onClick={() => set(true)}>
            <Bot aria-hidden /> Aktifkan AI
          </Button>
        )}
      </div>
    );
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-8 shrink-0"
      disabled={toggle.isPending}
      onClick={() => set(false)}
    >
      <BotOff aria-hidden /> Matikan AI
    </Button>
  );
}

/** Bilah review: label jenis review, alasannya + tombol Selesai (eskalasi & review ditutup). */
function ActionBar(props: { id: string; c: ConversationDetail['conversation'] }) {
  const { c } = props;
  const resolve = useResolveMutation(props.id);
  if (!needsAction(c) || !c.review) return null;
  const what = c.escalation ? c.escalation.reason || 'Diteruskan asisten' : null;
  return (
    <div
      role="status"
      className="flex items-center gap-2 border-b bg-amber-50/60 px-4 py-1.5 text-sm dark:bg-amber-950/40"
    >
      <div className="grid min-w-0 flex-1">
        <p className="truncate">
          <ReviewLabel kind={c.review} />
          {c.escalation && (
            <span className="text-muted-foreground"> · {formatDateTime(c.escalation.since)}</span>
          )}
        </p>
        <p className="truncate text-xs text-muted-foreground" title={what ?? undefined}>
          {what ? `${what} — ` : ''}
          {REVIEW_HINT[c.review]}
        </p>
      </div>
      <Button
        size="sm"
        variant="outline"
        className="h-7"
        disabled={resolve.isPending}
        onClick={() =>
          resolve.mutate(undefined, {
            onSuccess: () => notifySuccess('Ditandai selesai'),
            onError: (e) => notifyError('Gagal menandai selesai', e),
          })
        }
      >
        <Check aria-hidden /> Selesai
      </Button>
    </div>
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
    <form onSubmit={send} className="bg-muted px-4 py-2.5">
      <div className="flex items-end gap-2">
        <Textarea
          aria-label="Tulis balasan"
          placeholder="Tulis balasan…"
          rows={1}
          maxLength={2000}
          className="max-h-40 min-h-10 flex-1 resize-none rounded-lg border-0 bg-background shadow-none focus-visible:ring-1"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
        />
        <Button
          type="submit"
          size="icon"
          className="size-10 rounded-full bg-emerald-600 text-white hover:bg-emerald-700"
          disabled={!text.trim() || reply.isPending}
          aria-label="Kirim"
        >
          <SendHorizontal />
        </Button>
      </div>
    </form>
  );
}

export function ConversationThread(props: { id: string; showBot: boolean }) {
  const q = useConversationQuery(props.id);
  const conv = q.data?.conversation;
  useMarkSeen(
    props.id,
    conv ? conv.unseen || conv.unread > 0 : undefined,
    `${conv?.last_inbound_at ?? ''}|${conv?.escalation?.since ?? ''}`,
  );

  if (q.isPending) return <LoadingState rows={5} label="Memuat percakapan…" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const { conversation: c, messages, invitations } = q.data;
  const sub = [showsPhoneInSubtitle(c) ? phoneLabel(c) : null, props.showBot ? c.bot_name : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-16 shrink-0 items-center gap-3 bg-muted px-4">
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="-ml-1 md:hidden"
          aria-label="Kembali"
        >
          <Link to="/conversations">
            <ArrowLeft />
          </Link>
        </Button>
        <ContactAvatar c={c} className="size-10 bg-background text-sm" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold leading-tight">{displayName(c)}</h2>
          {sub && <p className="truncate text-xs text-muted-foreground">{sub}</p>}
        </div>
        <AgentToggle
          id={props.id}
          paused={c.ai_paused}
          resumesAt={c.ai_resumes_at}
          waiting={messages.at(-1)?.from === 'candidate'}
        />
      </header>
      <ActionBar id={props.id} c={c} />
      <Invitations items={invitations} />
      <Messages messages={messages} />
      <Composer id={props.id} />
    </div>
  );
}
