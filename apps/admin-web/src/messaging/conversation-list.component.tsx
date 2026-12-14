import { REVIEW_LABEL, type ReviewKind } from '@recap/core';
import { BotOff, User } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { NavLink } from 'react-router';
import { formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { InboxItem } from './conversations.query';

/** Label isi non-teks (stiker, gambar, …) untuk pratinjau & gelembung chat. */
export const MEDIA_LABEL: Record<string, string> = {
  image: '📷 Gambar',
  document: '📄 Dokumen',
  audio: '🎤 Pesan suara',
  location: '📍 Lokasi',
  sticker: 'Stiker',
  other: 'Pesan',
};

const PREFIX = { candidate: '', assistant: 'Asisten: ', recruiter: 'Anda: ' } as const;

type Identity = Pick<InboxItem, 'contact_name' | 'contact_username' | 'phone'>;

/** Nomor lengkap; kontak yang hanya dikenal lewat LID belum punya nomor. */
export const phoneLabel = (c: Pick<InboxItem, 'phone'>) => c.phone ?? 'Nomor belum diketahui';

/**
 * Judul chat: nama TERSIMPAN (diisi recruiter / disimpan di HP bot) → username WhatsApp (@…)
 * → nomor. Nama profil WhatsApp tidak dipakai — sering asal & tidak relevan.
 */
export const displayName = (c: Identity) =>
  c.contact_name ?? (c.contact_username ? `@${c.contact_username}` : phoneLabel(c));

/** Judul bukan nomor → nomor ditampilkan sebagai keterangan. */
export const showsPhoneInSubtitle = (c: Identity) => displayName(c) !== phoneLabel(c);

/** Foto profil ala WhatsApp: inisial nama tersimpan, selain itu ikon orang abu-abu. */
export function ContactAvatar(props: { c: Identity; className?: string }) {
  const initials = props.c.contact_name
    ?.split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-12 shrink-0 place-items-center rounded-full bg-muted text-base font-medium text-muted-foreground',
        props.className,
      )}
    >
      {initials || <User className="size-6" />}
    </span>
  );
}

/** Perlu ditangani recruiter: diteruskan asisten atau undangan perlu dicek. */
export const needsAction = (c: Pick<InboxItem, 'escalation' | 'needs_review'>) =>
  Boolean(c.escalation || c.needs_review);

const REVIEW_STYLE: Record<ReviewKind, { text: string; dot: string }> = {
  unanswered: { text: 'text-red-700 dark:text-red-400', dot: 'bg-red-500' },
  off_hours: { text: 'text-indigo-700 dark:text-indigo-400', dot: 'bg-indigo-500' },
  rsvp: { text: 'text-amber-700 dark:text-amber-400', dot: 'bg-amber-500' },
};

/** Penjelasan singkat tiap jenis review (bilah tindakan di isi chat). */
export const REVIEW_HINT: Record<ReviewKind, string> = {
  unanswered: 'Asisten tidak membalas — kandidat menunggu jawaban Anda.',
  off_hours: 'Kandidat sudah dibalas otomatis "di luar jam kerja" — jawab di jam kerja.',
  rsvp: 'Konfirmasi kehadiran perlu dicek.',
};

/** Label review berwarna: belum dibalas (merah), di luar jam kerja (ungu), kehadiran (kuning). */
export function ReviewLabel(props: { kind: ReviewKind; className?: string }) {
  const st = REVIEW_STYLE[props.kind];
  return (
    <span className={cn('inline-flex items-center gap-1.5 font-medium', st.text, props.className)}>
      <span className={cn('size-1.5 shrink-0 rounded-full', st.dot)} aria-hidden />
      {REVIEW_LABEL[props.kind]}
    </span>
  );
}

/** Penanda chat yang AI-nya nonaktif (recruiter yang membalas). */
export function AiPausedLabel() {
  return (
    <span className="inline-flex items-center gap-1 text-muted-foreground">
      <BotOff className="size-3.5" aria-hidden />
      AI nonaktif
    </span>
  );
}

/** Status singkat di daftar: satu penanda, tanpa deretan badge. */
function ConversationStatus(props: { item: InboxItem; showBot: boolean }) {
  const { item } = props;
  const parts: { key: string; node: ReactNode }[] = [];
  if (item.review) parts.push({ key: 'review', node: <ReviewLabel kind={item.review} /> });
  if (item.ai_paused) parts.push({ key: 'ai', node: <AiPausedLabel /> });
  if (props.showBot) parts.push({ key: 'bot', node: <span>{item.bot_name}</span> });
  if (parts.length === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
      {parts.map((p, i) => (
        <Fragment key={p.key}>
          {i > 0 && <span aria-hidden>·</span>}
          {p.node}
        </Fragment>
      ))}
    </p>
  );
}

/**
 * Gelembung hijau ala WhatsApp: jumlah pesan belum dibaca; review belum dilihat tanpa pesan
 * belum dibaca (mis. sudah dibalas otomatis di luar jam kerja) tetap diberi titik hijau.
 */
function UnseenBubble(props: { unread: number; unseen: boolean }) {
  if (props.unread > 0)
    return (
      <span className="grid min-w-5 place-items-center rounded-full bg-emerald-600 px-1.5 text-xs font-medium text-white">
        <span aria-hidden>{props.unread}</span>
        <span className="sr-only">{props.unread} belum dibaca</span>
      </span>
    );
  if (!props.unseen) return null;
  return (
    <span className="size-2.5 shrink-0 rounded-full bg-emerald-600">
      <span className="sr-only">review belum dilihat</span>
    </span>
  );
}

export function ConversationList(props: { items: InboxItem[]; showBot: boolean }) {
  return (
    <ul aria-label="Daftar percakapan">
      {props.items.map((item) => {
        const last = item.last_message;
        // Satu baris: baris baru jadi spasi; kelebihannya dipotong "…" oleh CSS (truncate).
        const preview = last
          ? `${PREFIX[last.from]}${last.text ?? MEDIA_LABEL[last.type] ?? 'Pesan'}`.replace(
              /\s+/g,
              ' ',
            )
          : '';
        return (
          <li key={item.conversation_id}>
            <NavLink
              to={`/conversations/${item.conversation_id}`}
              className={({ isActive }) =>
                cn(
                  // minmax(0,1fr): kolom tidak melebar mengikuti teks panjang → "…" muncul
                  'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 pl-3 outline-none hover:bg-muted/60 focus-visible:bg-muted',
                  isActive && 'bg-muted',
                )
              }
            >
              <ContactAvatar c={item} />
              <div className="grid grid-cols-[minmax(0,1fr)] gap-0.5 border-b py-3 pr-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className={cn('truncate', item.unseen ? 'font-semibold' : 'font-medium')}>
                    {displayName(item)}
                  </span>
                  {last && (
                    <time
                      className={cn(
                        'shrink-0 text-xs',
                        item.unseen
                          ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                          : 'text-muted-foreground',
                      )}
                      dateTime={last.at}
                    >
                      {formatRelative(last.at)}
                    </time>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <p
                    title={preview}
                    className={cn(
                      'min-w-0 flex-1 truncate text-sm',
                      item.unseen ? 'text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {preview}
                  </p>
                  <UnseenBubble unread={item.unread} unseen={item.unseen} />
                </div>
                <ConversationStatus item={item} showBot={props.showBot} />
              </div>
            </NavLink>
          </li>
        );
      })}
    </ul>
  );
}
