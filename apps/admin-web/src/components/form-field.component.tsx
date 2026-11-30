import { cloneElement, type ReactElement, useId } from 'react';
import { Label } from '@/components/ui/label';

/**
 * Label + kontrol + pesan error/bantuan yang terhubung lewat aria (aksesibilitas).
 * `children` = satu elemen input; id & aria-* disuntikkan otomatis.
 */
export function FormField(props: {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  children: ReactElement<Record<string, unknown>>;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const describedBy = [props.hint ? hintId : null, props.error ? errId : null]
    .filter(Boolean)
    .join(' ');
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{props.label}</Label>
      {cloneElement(props.children, {
        id,
        'aria-invalid': props.error ? true : undefined,
        'aria-describedby': describedBy || undefined,
      })}
      {props.hint && !props.error && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {props.hint}
        </p>
      )}
      {props.error && (
        <p id={errId} role="alert" className="text-xs text-destructive">
          {props.error}
        </p>
      )}
    </div>
  );
}
