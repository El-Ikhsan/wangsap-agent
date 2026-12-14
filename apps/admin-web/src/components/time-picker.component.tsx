import { Clock } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

/**
 * Pemilih jam 24 jam (`HH:MM`), tampilannya sama dengan DatePicker: tombol → popup berisi
 * kolom jam (00–23) dan menit (kelipatan 5). Memilih menit menutup popup.
 * Tidak memakai `<input type="time">`, yang tampil AM/PM bila bahasa browser Inggris.
 */
export function TimePicker(props: {
  id?: string;
  value: string;
  onChange: (hhmm: string) => void;
  placeholder?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  const [open, setOpen] = useState(false);
  const [h = '', m = ''] = props.value ? props.value.split(':') : [];
  const set = (hh: string, mm: string) => props.onChange(`${hh}:${mm}`);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={props.id}
          type="button"
          variant="outline"
          aria-invalid={props['aria-invalid']}
          aria-describedby={props['aria-describedby']}
          className={cn(
            'w-full justify-start font-normal tabular-nums',
            !props.value && 'text-muted-foreground',
          )}
        >
          <Clock />
          {props.value ? `${h}.${m}` : (props.placeholder ?? 'Pilih jam')}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <div className="flex divide-x">
          <Column label="Jam" items={HOURS} selected={h} onPick={(hh) => set(hh, m || '00')} />
          <Column
            label="Menit"
            items={MINUTES}
            selected={m}
            onPick={(mm) => {
              set(h || '09', mm);
              setOpen(false);
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Column(props: {
  label: string;
  items: string[];
  selected: string;
  onPick: (v: string) => void;
}) {
  return (
    <div className="flex flex-col">
      <div className="border-b px-3 py-1.5 text-center text-xs font-medium text-muted-foreground">
        {props.label}
      </div>
      <ul aria-label={props.label} className="relative h-56 w-16 overflow-y-auto p-1">
        {props.items.map((v) => {
          const on = v === props.selected;
          return (
            <li key={v}>
              <button
                type="button"
                aria-pressed={on}
                // Nilai terpilih langsung terlihat saat popup dibuka.
                ref={
                  on
                    ? (el) => {
                        const list = el?.closest('ul');
                        if (el && list) list.scrollTop = el.offsetTop - list.clientHeight / 2;
                      }
                    : undefined
                }
                onClick={() => props.onPick(v)}
                className={cn(
                  'w-full rounded-md py-1.5 text-center text-sm tabular-nums hover:bg-accent hover:text-accent-foreground',
                  on &&
                    'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground',
                )}
              >
                {v}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
