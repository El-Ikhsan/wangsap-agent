import { normalizePhone } from '@recap/core';
import { Check, MessagesSquare, Search, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { type ChatContact, useChatContactsQuery } from './slots.query';

export interface Recipient {
  /** E.164. */
  phone: string;
  /** Nama tersimpan bila dipilih dari daftar chat. */
  name?: string;
}

const SEPARATOR = /[,;\n]+/;

/**
 * Pisahkan teks ketikan/tempelan menjadi nomor. `final` = Enter/blur: potongan terakhir ikut
 * diproses; tanpa itu potongan sesudah koma terakhir dibiarkan (masih diketik).
 */
export function splitPhones(text: string, final: boolean) {
  const parts = text.split(SEPARATOR);
  const rest = final ? '' : (parts.pop() ?? '');
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const p of parts.map((x) => x.trim()).filter(Boolean)) {
    const phone = normalizePhone(p);
    if (phone) valid.push(phone);
    else invalid.push(p);
  }
  return { valid, invalid, rest };
}

/**
 * Daftar nomor tujuan undangan: ketik nomor (pisahkan koma, atau Enter untuk satu nomor) —
 * nomor yang benar langsung jadi chip ber-× seperti filter; atau pilih dari chat WhatsApp bot.
 */
export function RecipientsInput(props: {
  id?: string;
  value: Recipient[];
  onChange: (v: Recipient[]) => void;
  /** Bot pengirim — daftar chat diambil dari bot ini. */
  botId: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [draft, setDraft] = useState('');
  const [rejected, setRejected] = useState<string[]>([]);
  const errId = useId();
  const has = (phone: string) => props.value.some((r) => r.phone === phone);

  const add = (items: Recipient[]) => {
    const next = [...props.value];
    for (const r of items) if (!next.some((x) => x.phone === r.phone)) next.push(r);
    props.onChange(next);
  };
  const remove = (phone: string) => props.onChange(props.value.filter((r) => r.phone !== phone));

  const take = (text: string, final: boolean) => {
    const { valid, invalid, rest } = splitPhones(text, final);
    if (valid.length) add(valid.map((phone) => ({ phone })));
    setRejected(invalid);
    // Nomor yang salah tetap di kolom (diakhiri pemisah) supaya bisa dibetulkan, dan ketikan
    // berikutnya menjadi nomor baru — tidak menempel ke nomor yang salah.
    setDraft((invalid.length ? `${invalid.join(', ')}, ` : '') + rest);
  };

  return (
    <div className="grid gap-2">
      <div
        className={cn(
          'flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border bg-transparent px-2 py-1.5 shadow-xs focus-within:ring-[3px] focus-within:ring-ring/50',
          props.invalid && 'border-destructive',
        )}
      >
        <ul aria-label="Nomor tujuan" className="contents">
          {props.value.map((r) => (
            <li
              key={r.phone}
              className="inline-flex items-center gap-1 rounded-full bg-secondary py-0.5 pr-1 pl-2.5 text-xs"
            >
              <span className="font-mono">{r.phone}</span>
              {r.name && <span className="text-muted-foreground">· {r.name}</span>}
              <button
                type="button"
                aria-label={`Hapus ${r.phone}`}
                className="grid size-4 place-items-center rounded-full hover:bg-foreground/10"
                onClick={() => remove(r.phone)}
              >
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
        <input
          id={props.id}
          inputMode="tel"
          // Chrome mengabaikan "off" untuk kolom mirip telepon/alamat dan memunculkan saran
          // isian otomatis (alamat tersimpan) di atas daftar nomor — token tak dikenal mematikannya.
          name="recap-recipients"
          // biome-ignore lint/a11y/useValidAutocomplete: token sengaja tidak dikenal (lihat di atas)
          autoComplete="recap-recipients"
          data-1p-ignore
          data-lpignore="true"
          className="min-w-40 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          placeholder={props.value.length ? 'Tambah nomor…' : '0812…, 0857… (pisahkan koma)'}
          value={draft}
          aria-invalid={props.invalid || rejected.length > 0 || undefined}
          aria-describedby={
            [rejected.length ? errId : '', props.describedBy ?? ''].filter(Boolean).join(' ') ||
            undefined
          }
          onChange={(e) => {
            const v = e.target.value;
            if (SEPARATOR.test(v)) take(v, false);
            else {
              setDraft(v);
              if (rejected.length) setRejected([]);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              // Enter = masukkan nomor yang sedang diketik (bukan kirim form).
              if (draft.trim()) {
                e.preventDefault();
                take(draft, true);
              }
            } else if (e.key === 'Backspace' && !draft && props.value.length) {
              remove(props.value[props.value.length - 1]?.phone ?? '');
            }
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text');
            if (SEPARATOR.test(text) || normalizePhone(text)) {
              e.preventDefault();
              take(`${draft}${text}`, true);
            }
          }}
          onBlur={() => draft.trim() && take(draft, true)}
        />
      </div>
      {rejected.length > 0 && (
        <p id={errId} role="alert" className="text-xs text-destructive">
          Nomor tidak valid: {rejected.join(', ')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <ChatPicker
          botId={props.botId}
          isSelected={has}
          onToggle={(c) => (has(c.phone) ? remove(c.phone) : add([c]))}
        />
        {props.value.length > 0 && (
          <>
            <span className="text-xs text-muted-foreground">{props.value.length} nomor</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => props.onChange([])}
            >
              Kosongkan
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** Pilih nomor dari chat WhatsApp bot (yang sudah pernah chatting). */
function ChatPicker(props: {
  botId: string;
  isSelected: (phone: string) => boolean;
  onToggle: (c: Required<Recipient>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const chats = useChatContactsQuery({ enabled: open });
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (chats.data ?? []).filter(
      (c: ChatContact) =>
        c.bot_id === props.botId && (!term || `${c.name} ${c.phone}`.toLowerCase().includes(term)),
    );
  }, [chats.data, props.botId, q]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={!props.botId}>
          <MessagesSquare /> Pilih dari chat
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <div className="relative border-b">
          <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input
            aria-label="Cari nama atau nomor"
            autoComplete="off"
            placeholder="Cari nama atau nomor"
            className="border-0 pl-8 shadow-none focus-visible:ring-0"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <ul aria-label="Chat WhatsApp" className="max-h-72 overflow-y-auto p-1">
          {chats.isPending ? (
            <li className="p-3 text-sm text-muted-foreground">Memuat…</li>
          ) : chats.isError ? (
            <li className="p-3 text-sm text-destructive">Gagal memuat daftar chat</li>
          ) : list.length === 0 ? (
            <li className="p-3 text-sm text-muted-foreground">Tidak ada chat yang cocok</li>
          ) : (
            list.map((c) => {
              const on = props.isSelected(c.phone);
              return (
                <li key={c.phone}>
                  <button
                    type="button"
                    aria-pressed={on}
                    className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent"
                    onClick={() => props.onToggle({ phone: c.phone, name: c.name })}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'grid size-4 shrink-0 place-items-center rounded-sm border',
                        on && 'border-primary bg-primary text-primary-foreground',
                      )}
                    >
                      {on && <Check className="size-3" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{c.name}</span>
                      <span className="block font-mono text-xs text-muted-foreground">
                        {c.phone}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
