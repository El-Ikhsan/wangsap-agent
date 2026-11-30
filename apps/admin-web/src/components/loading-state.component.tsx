import { Skeleton } from '@/components/ui/skeleton';

/** Skeleton generik untuk daftar/tabel. */
export function LoadingState(props: { rows?: number; label?: string }) {
  return (
    <div role="status" className="space-y-2" aria-busy="true" aria-label={props.label ?? 'Memuat…'}>
      {Array.from({ length: props.rows ?? 4 }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: skeleton statis
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}
