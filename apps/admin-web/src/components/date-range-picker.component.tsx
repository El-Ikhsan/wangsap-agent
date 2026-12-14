import { CalendarIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DateRange } from 'react-day-picker';
import { id as localeId } from 'react-day-picker/locale/id';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatYmd } from '@/lib/format';
import { ymdToDate as toDate, dateToYmd as toYmd } from './date-picker.component';

/** Tanggal bertanda: latar berwarna + titik (titik tetap terlihat walau tanggal terpilih). */
const MARKED_CLASS =
  'after:pointer-events-none after:absolute after:bottom-1 after:left-1/2 after:size-1 after:-translate-x-1/2 after:rounded-full after:bg-emerald-500 [&>button]:bg-emerald-500/15 [&>button]:font-semibold [&>button]:text-emerald-800 dark:[&>button]:text-emerald-300';

/**
 * Pemilih rentang tanggal (shadcn Calendar / react-day-picker).
 * `markedDays` ("YYYY-MM-DD") diberi warna, mis. tanggal yang punya jadwal interview;
 * `onVisibleMonthChange` ("YYYY-MM") memberi tahu bulan yang sedang tampil agar penanda bisa dimuat.
 */
export function DateRangePicker(props: {
  id?: string | undefined;
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
  markedDays?: ReadonlySet<string> | undefined;
  markedLabel?: string | undefined;
  onVisibleMonthChange?: ((ym: string) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();
  const [month, setMonth] = useState(() => toDate(props.from));
  const selected = draft ?? { from: toDate(props.from), to: toDate(props.to) };
  const marked = useMemo(() => [...(props.markedDays ?? [])].map(toDate), [props.markedDays]);

  const showMonth = (d: Date) => {
    setMonth(d);
    props.onVisibleMonthChange?.(toYmd(d).slice(0, 7));
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setDraft(undefined);
        if (o) showMonth(toDate(props.from));
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={props.id}
          variant="outline"
          className="w-full justify-start font-normal sm:w-auto"
        >
          <CalendarIcon />
          {props.from === props.to
            ? formatYmd(props.from)
            : `${formatYmd(props.from)} – ${formatYmd(props.to)}`}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          locale={localeId}
          numberOfMonths={1}
          month={month}
          onMonthChange={showMonth}
          selected={selected}
          modifiers={{ marked }}
          modifiersClassNames={{ marked: MARKED_CLASS }}
          footer={
            props.markedDays && (
              <p className="flex items-center gap-1.5 pt-2 text-xs text-muted-foreground">
                <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
                {props.markedLabel ?? 'Bertanda'}
              </p>
            )
          }
          onSelect={(r) => {
            setDraft(r);
            if (r?.from && r.to) {
              props.onChange({ from: toYmd(r.from), to: toYmd(r.to) });
              setOpen(false);
              setDraft(undefined);
            }
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
