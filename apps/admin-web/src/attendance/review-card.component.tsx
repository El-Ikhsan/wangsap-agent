import { decideRsvpTransition, type RsvpStatus } from '@recap/core';
import { CalendarClock, Check, MessageSquareQuote, MessagesSquare } from 'lucide-react';
import { Link } from 'react-router';
import { RSVP_LABEL, StatusBadge } from '@/components/status-badge.component';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { formatDateTime } from '@/lib/format';
import { usePositionTitle } from './positions.query';
import type { ReviewItem } from './review.query';

/** Aksi "status sekarang sudah benar" — review selesai tanpa mengubah status. */
export const KEEP_LABEL = 'Status sudah benar';

/** Aksi keputusan review (target status RSVP). */
export const REVIEW_ACTIONS = [
  { to: 'confirmed', label: 'Konfirmasi hadir', variant: 'default' },
  { to: 'declined', label: 'Menolak', variant: 'outline' },
  { to: 'reschedule_requested', label: 'Minta jadwal ulang', variant: 'outline' },
] as const satisfies readonly { to: RsvpStatus; label: string; variant: 'default' | 'outline' }[];

/**
 * Aturan dari core (satu sumber): transisi oleh recruiter tanpa alasan.
 * 'same_status' → tombol nonaktif; 'reason_required' → minta alasan dulu.
 */
export function actionRule(from: string, to: RsvpStatus): 'ok' | 'same' | 'needs_reason' {
  if (!(from in RSVP_LABEL)) return 'needs_reason';
  const d = decideRsvpTransition(
    from as RsvpStatus,
    to,
    { kind: 'recruiter', recruiterId: '-' },
    0,
  );
  if (d.ok) return 'ok';
  return d.reason === 'same_status' ? 'same' : 'needs_reason';
}

export function ReviewCard(props: {
  item: ReviewItem;
  disabled?: boolean;
  onDecide: (to: RsvpStatus, needsReason: boolean) => void;
  /** Status sekarang sudah benar → review selesai tanpa mengubah status. */
  onKeep: () => void;
}) {
  const { item } = props;
  const positionTitle = usePositionTitle();
  return (
    <Card className="gap-3">
      <CardHeader className="gap-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-medium">{item.contact_name ?? 'Tanpa nama'}</p>
            <p className="font-mono text-xs text-muted-foreground">{item.phone_masked}</p>
          </div>
          <StatusBadge kind="rsvp" status={item.rsvp_status} />
        </div>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <CalendarClock className="size-4 shrink-0" aria-hidden />
          {positionTitle(item.position_code)} · {formatDateTime(item.starts_at)}
        </p>
      </CardHeader>
      <CardContent>
        <figure className="rounded-md bg-muted p-3">
          <figcaption className="mb-1 flex items-center gap-1 text-xs text-muted-foreground">
            <MessageSquareQuote className="size-3.5" aria-hidden /> Pesan terakhir kandidat
          </figcaption>
          {/* Teks biasa — React meng-escape isinya; jangan pernah dirender sebagai HTML. */}
          <blockquote className="whitespace-pre-wrap break-words text-sm">
            {item.last_message ?? '(tidak ada pesan teks)'}
          </blockquote>
        </figure>
        {item.conversation_id && (
          <Button asChild variant="link" className="mt-1 h-auto px-0">
            <Link to={`/conversations/${item.conversation_id}`}>
              <MessagesSquare aria-hidden /> Buka chat & balas
            </Link>
          </Button>
        )}
      </CardContent>
      <CardFooter className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button
          variant="secondary"
          className="h-11 whitespace-normal"
          disabled={props.disabled}
          onClick={props.onKeep}
        >
          <Check aria-hidden /> {KEEP_LABEL}
        </Button>
        {REVIEW_ACTIONS.map((a) => {
          const rule = actionRule(item.rsvp_status, a.to);
          return (
            <Button
              key={a.to}
              variant={a.variant}
              className="h-11 whitespace-normal"
              disabled={props.disabled || rule === 'same'}
              onClick={() => props.onDecide(a.to, rule === 'needs_reason')}
            >
              {a.label}
              {rule === 'needs_reason' && <span className="sr-only"> (butuh alasan)</span>}
            </Button>
          );
        })}
      </CardFooter>
    </Card>
  );
}
