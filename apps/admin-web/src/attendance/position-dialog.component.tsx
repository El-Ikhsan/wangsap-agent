import { zodResolver } from '@hookform/resolvers/zod';
import { useCallback, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { fieldErrors } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { DETAIL_FIELDS, type PositionValues, positionSchema } from './position.schema';
import { type PositionItem, useSavePositionMutation } from './positions.query';

const EMPTY: PositionValues = {
  title: '',
  is_open: true,
  placement: '',
  salary: '',
  requirements: '',
  working_hours: '',
  benefits: '',
  job_description: '',
  notes: '',
};

const toValues = (p: PositionItem): PositionValues => ({
  title: p.title,
  is_open: p.is_open,
  placement: p.details.placement ?? '',
  salary: p.details.salary ?? '',
  requirements: p.details.requirements ?? '',
  working_hours: p.details.working_hours ?? '',
  benefits: p.details.benefits ?? '',
  job_description: p.details.job_description ?? '',
  notes: p.details.notes ?? '',
});

/** Jumlah kolom detail lowongan yang terisi. */
export const filledCount = (p: PositionItem) => Object.values(p.details).filter(Boolean).length;

/** Form lowongan. `editing` null = lowongan baru (kode bisa diisi); kode tetap setelah dibuat. */
export function PositionDialog(props: {
  open: boolean;
  editing: PositionItem | null;
  onOpenChange: (open: boolean) => void;
  /** Dipanggil sesudah tersimpan (mis. membuka halaman lowongan baru). */
  onSaved?: (p: PositionItem) => void;
}) {
  const save = useSavePositionMutation();
  const form = useForm<PositionValues>({
    resolver: zodResolver(positionSchema),
    values: props.editing ? toValues(props.editing) : EMPTY,
  });
  const errors = form.formState.errors;

  const onSubmit = form.handleSubmit((v) =>
    save.mutate(
      {
        // Kode hanya untuk mengubah; lowongan baru diberi kode otomatis oleh server.
        ...(props.editing ? { code: props.editing.code } : {}),
        title: v.title,
        is_open: v.is_open,
        details: {
          placement: v.placement || null,
          salary: v.salary || null,
          requirements: v.requirements || null,
          working_hours: v.working_hours || null,
          benefits: v.benefits || null,
          job_description: v.job_description || null,
          notes: v.notes || null,
        },
      },
      {
        onSuccess: (p) => {
          notifySuccess(`Lowongan ${p.title} disimpan`);
          props.onOpenChange(false);
          props.onSaved?.(p);
        },
        onError: (e) => {
          const fe = fieldErrors(e);
          if (fe.title) form.setError('title', { message: fe.title });
          else notifyError('Gagal menyimpan lowongan', e);
        },
      },
    ),
  );

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={onSubmit} noValidate className="grid gap-4" aria-label="Form lowongan">
          <DialogHeader>
            <DialogTitle>
              {props.editing ? `Ubah lowongan ${props.editing.title}` : 'Buat lowongan'}
            </DialogTitle>
            <DialogDescription>
              Hanya judul yang wajib. Kolom yang dikosongkan dijawab asisten: "akan diinformasikan
              saat interview". Isian di sini mengalahkan FAQ dengan topik yang sama.
            </DialogDescription>
          </DialogHeader>
          <FormField
            label="Judul posisi"
            error={errors.title?.message}
            hint="Nama yang dilihat kandidat di pesan undangan."
          >
            <Input placeholder="mis. Concierge / Bell Boy" {...form.register('title')} />
          </FormField>
          <Controller
            control={form.control}
            name="is_open"
            render={({ field }) => (
              <div className="flex items-center gap-3 rounded-md border p-3">
                <Switch id="position-open" checked={field.value} onCheckedChange={field.onChange} />
                <Label htmlFor="position-open" className="grid gap-0.5">
                  <span>Lowongan dibuka</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    Dipakai asisten untuk menjawab "masih ada lowongan?". Lowongan ditutup tidak
                    muncul saat membuat slot.
                  </span>
                </Label>
              </div>
            )}
          />
          {DETAIL_FIELDS.map((f) => (
            <FormField key={f.name} label={`${f.label} (opsional)`} error={errors[f.name]?.message}>
              <Textarea rows={2} placeholder={f.placeholder} {...form.register(f.name)} />
            </FormField>
          ))}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => props.onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Menyimpan…' : 'Simpan lowongan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** State dialog lowongan — dipegang halaman agar tombolnya bisa di header. */
export function usePositionEditor() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PositionItem | null>(null);
  const openDialog = useCallback((p: PositionItem | null) => {
    setEditing(p);
    setOpen(true);
  }, []);
  return { open, setOpen, editing, openDialog };
}
