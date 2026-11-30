import { CalendarIcon } from 'lucide-react';
import { useState } from 'react';
import { id as localeId } from 'react-day-picker/locale/id';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatYmd } from '@/lib/format';
import { cn } from '@/lib/utils';

/** "YYYY-MM-DD" ↔ Date lokal (tanggal kalender saja). */
export const ymdToDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
};
export const dateToYmd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Pemilih satu tanggal (shadcn Calendar). `fromYmd` = tanggal paling awal yang boleh dipilih. */
export function DatePicker(props: {
  id?: string;
  value: string;
  onChange: (ymd: string) => void;
  fromYmd?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  const [open, setOpen] = useState(false);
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
            'w-full justify-start font-normal',
            !props.value && 'text-muted-foreground',
          )}
        >
          <CalendarIcon />
          {props.value ? formatYmd(props.value) : 'Pilih tanggal'}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          locale={localeId}
          selected={props.value ? ymdToDate(props.value) : undefined}
          defaultMonth={props.value ? ymdToDate(props.value) : undefined}
          disabled={props.fromYmd ? { before: ymdToDate(props.fromYmd) } : undefined}
          onSelect={(d) => {
            if (d) props.onChange(dateToYmd(d));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
