import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { jakartaYmd } from '@/lib/format';
import { addMonths, formatMonth, monthPeriod, type Period, periodMonth } from '@/lib/period';
import { cn } from '@/lib/utils';
import { DateRangePicker } from './date-range-picker.component';

type Mode = 'month' | 'range';

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

/**
 * Filter periode: per bulan (‹ Desember 2026 ›) atau rentang tanggal spesifik (kalender).
 * Mode awal "Bulan" bila periode di URL tepat satu bulan penuh.
 */
export function PeriodFilter(props: {
  id?: string;
  period: Period;
  onChange: (p: Period) => void;
  markedDays?: ReadonlySet<string> | undefined;
  markedLabel?: string | undefined;
  onVisibleMonthChange?: ((ym: string) => void) | undefined;
}) {
  const { period, onChange } = props;
  const [mode, setMode] = useState<Mode>(() => (periodMonth(period) ? 'month' : 'range'));
  const ym = period.date_from.slice(0, 7);

  const switchMode = (m: Mode) => {
    setMode(m);
    if (m === 'month' && !periodMonth(period)) onChange(monthPeriod(ym));
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <fieldset className="inline-flex rounded-md border p-0.5" aria-label="Jenis periode">
        {(
          [
            ['month', 'Bulan'],
            ['range', 'Tanggal'],
          ] as const
        ).map(([m, label]) => (
          <Button
            key={m}
            type="button"
            size="sm"
            variant={mode === m ? 'secondary' : 'ghost'}
            aria-pressed={mode === m}
            className="h-7 px-3"
            onClick={() => switchMode(m)}
          >
            {label}
          </Button>
        ))}
      </fieldset>
      {mode === 'month' ? (
        <MonthPicker id={props.id} ym={ym} onChange={(v) => onChange(monthPeriod(v))} />
      ) : (
        <DateRangePicker
          id={props.id}
          from={period.date_from}
          to={period.date_to}
          onChange={(r) => onChange({ date_from: r.from, date_to: r.to })}
          markedDays={props.markedDays}
          markedLabel={props.markedLabel}
          onVisibleMonthChange={props.onVisibleMonthChange}
        />
      )}
    </div>
  );
}

/** ‹ Desember 2026 › — label membuka kisi 12 bulan untuk lompat jauh. */
function MonthPicker(props: {
  id?: string | undefined;
  ym: string;
  onChange: (ym: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(props.ym.slice(0, 4)));
  const thisMonth = jakartaYmd().slice(0, 7);

  return (
    <div className="inline-flex items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Bulan sebelumnya"
        onClick={() => props.onChange(addMonths(props.ym, -1))}
      >
        <ChevronLeft />
      </Button>
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (o) setYear(Number(props.ym.slice(0, 4)));
        }}
      >
        <PopoverTrigger asChild>
          <Button id={props.id} type="button" variant="outline" className="min-w-40 font-normal">
            {formatMonth(props.ym)}
            <ChevronDown className="ml-auto opacity-60" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-3" align="start">
          <div className="mb-2 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Tahun sebelumnya"
              onClick={() => setYear((y) => y - 1)}
            >
              <ChevronLeft />
            </Button>
            <span className="text-sm font-medium">{year}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Tahun berikutnya"
              onClick={() => setYear((y) => y + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {MONTH_SHORT.map((label, i) => {
              const value = `${year}-${String(i + 1).padStart(2, '0')}`;
              return (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={value === props.ym ? 'default' : 'ghost'}
                  className={cn(value === thisMonth && value !== props.ym && 'border')}
                  onClick={() => {
                    props.onChange(value);
                    setOpen(false);
                  }}
                >
                  {label}
                </Button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Bulan berikutnya"
        onClick={() => props.onChange(addMonths(props.ym, 1))}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}
