import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';

export function EmptyState(props: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-8 text-center">
      <Inbox className="size-8 text-muted-foreground" aria-hidden />
      <p className="font-medium">{props.title}</p>
      {props.description && <p className="text-sm text-muted-foreground">{props.description}</p>}
      {props.action}
    </div>
  );
}
