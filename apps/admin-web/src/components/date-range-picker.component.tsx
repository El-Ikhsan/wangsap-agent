import { CalendarIcon } from 'lucide-react';
import { useState } from 'react';
import type { DateRange } from 'react-day-picker';
import { id as localeId } from 'react-day-picker/locale/id';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatYmd } from '@/lib/format';
import { ymdToDate as toDate, dateToYmd as toYmd } from './date-picker.component';

/** Pemilih rentang tanggal (shadcn Calendar / react-day-picker). */
export function DateRangePicker(props: {
  id?: string;
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();
  const selected = draft ?? { from: toDate(props.from), to: toDate(props.to) };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setDraft(undefined);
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
          defaultMonth={selected.from}
          selected={selected}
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
