import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';

export function ErrorState(props: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 p-6 text-center"
    >
      <AlertTriangle className="size-6 text-red-700" aria-hidden />
      <p className="font-medium text-red-900">{props.title ?? 'Gagal memuat data'}</p>
      <p className="text-sm text-red-800">{errorMessage(props.error)}</p>
      {props.onRetry && (
        <Button variant="outline" size="sm" onClick={props.onRetry}>
          <RotateCw /> Coba lagi
        </Button>
      )}
    </div>
  );
}
