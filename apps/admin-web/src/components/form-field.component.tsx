import { cloneElement, type ReactElement, type ReactNode, useId } from 'react';
import { Label } from '@/components/ui/label';

export interface ControlProps {
  id: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

/**
 * Label + kontrol + pesan error/bantuan yang terhubung lewat aria (aksesibilitas).
 * `children` = satu elemen input (id & aria-* disuntikkan otomatis), atau fungsi yang
 * menerima props tersebut (untuk kontrol terbungkus, mis. Controller + Select).
 */
export function FormField(props: {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  children: ReactElement<Record<string, unknown>> | ((control: ControlProps) => ReactNode);
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const describedBy = [props.hint ? hintId : null, props.error ? errId : null]
    .filter(Boolean)
    .join(' ');
  const control: ControlProps = {
    id,
    ...(props.error ? { 'aria-invalid': true } : {}),
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
  };
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{props.label}</Label>
      {typeof props.children === 'function'
        ? props.children(control)
        : cloneElement(props.children, { ...control })}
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
