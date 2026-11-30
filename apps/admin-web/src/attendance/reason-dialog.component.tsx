import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/form-field.component';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { type ReasonValues, reasonSchema } from './review.schema';

/** Konfirmasi + alasan wajib untuk keputusan di luar alur normal (override). */
export function ReasonDialog(props: {
  open: boolean;
  title: string;
  description: string;
  onCancel: () => void;
  onSubmit: (reason: string) => void;
}) {
  const form = useForm<ReasonValues>({
    resolver: zodResolver(reasonSchema),
    defaultValues: { reason: '' },
  });
  useEffect(() => {
    if (props.open) form.reset({ reason: '' });
  }, [props.open, form]);

  return (
    <Dialog open={props.open} onOpenChange={(o) => !o && props.onCancel()}>
      <DialogContent>
        <form onSubmit={form.handleSubmit((v) => props.onSubmit(v.reason))} noValidate>
          <DialogHeader>
            <DialogTitle>{props.title}</DialogTitle>
            <DialogDescription>{props.description}</DialogDescription>
          </DialogHeader>
          <div className="my-4">
            <FormField label="Alasan" error={form.formState.errors.reason?.message}>
              <Textarea rows={3} {...form.register('reason')} />
            </FormField>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={props.onCancel}>
              Batal
            </Button>
            <Button type="submit">Simpan keputusan</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
