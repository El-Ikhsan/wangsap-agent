import { NavLink } from 'react-router';
import { Badge } from '@/components/ui/badge';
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

/** Nama kandidat, atau nomor tersamar bila nama belum diketahui. */
export const displayName = (c: Pick<InboxItem, 'contact_name' | 'phone_masked'>) =>
  c.contact_name ?? c.phone_masked;

/** Label kondisi percakapan; dipakai di daftar & kepala chat. */
export function ConversationBadges(props: { item: InboxItem }) {
  const { item } = props;
  return (
    <>
      {item.escalation && (
        <Badge variant="outline" className="border-amber-200 bg-amber-100 text-amber-900">
          Diteruskan asisten
        </Badge>
      )}
      {item.needs_review && (
        <Badge variant="outline" className="border-sky-200 bg-sky-100 text-sky-900">
          Perlu review
        </Badge>
      )}
      {item.no_response && (
        <Badge variant="outline" className="border-zinc-200 bg-zinc-100 text-zinc-800">
          Tidak merespons &gt;24 jam
        </Badge>
      )}
    </>
  );
}

export function ConversationList(props: { items: InboxItem[]; showBot: boolean }) {
  return (
    <ul aria-label="Daftar percakapan" className="divide-y">
      {props.items.map((item) => {
        const last = item.last_message;
        const preview = last
          ? `${PREFIX[last.from]}${last.text ?? MEDIA_LABEL[last.type] ?? 'Pesan'}`
          : '';
        return (
          <li key={item.conversation_id}>
            <NavLink
              to={`/conversations/${item.conversation_id}`}
              className={({ isActive }) =>
                cn(
                  'grid gap-1 px-3 py-3 outline-none hover:bg-muted/60 focus-visible:bg-muted',
                  isActive && 'bg-muted',
                )
              }
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate font-medium">{displayName(item)}</span>
                {last && (
                  <time className="shrink-0 text-xs text-muted-foreground" dateTime={last.at}>
                    {formatRelative(last.at)}
                  </time>
                )}
              </div>
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{preview}</p>
                {item.unread > 0 && (
                  <span className="grid min-w-5 place-items-center rounded-full bg-emerald-600 px-1.5 text-xs font-medium text-white">
                    <span aria-hidden>{item.unread}</span>
                    <span className="sr-only">{item.unread} belum dibaca</span>
                  </span>
                )}
              </div>
              {(item.escalation || item.needs_review || item.no_response || props.showBot) && (
                <div className="flex flex-wrap items-center gap-1">
                  <ConversationBadges item={item} />
                  {props.showBot && (
                    <span className="text-xs text-muted-foreground">{item.bot_name}</span>
                  )}
                </div>
              )}
            </NavLink>
          </li>
        );
      })}
    </ul>
  );
}
