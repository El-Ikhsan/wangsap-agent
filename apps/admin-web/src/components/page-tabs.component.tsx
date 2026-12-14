import { cn } from '@/lib/utils';

/** Tab bergaris bawah di detail sumber daya (ala konsol cloud). Nilai disimpan pemanggil (URL). */
export function PageTabs<T extends string>(props: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  tabs: readonly { value: T; label: string }[];
}) {
  return (
    <div
      role="tablist"
      aria-label={props.label}
      className="mb-4 flex gap-1 overflow-x-auto border-b"
    >
      {props.tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={props.value === t.value}
          onClick={() => props.onChange(t.value)}
          className={cn(
            '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
            props.value === t.value
              ? 'border-primary font-medium text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
