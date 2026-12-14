import { zodResolver } from '@hookform/resolvers/zod';
import { invitationMessage } from '@recap/core';
import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { DatePicker } from '@/components/date-picker.component';
import { FormField } from '@/components/form-field.component';
import { TimePicker } from '@/components/time-picker.component';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { fieldErrors } from '@/lib/api';
import { jakartaIso, jakartaYmd } from '@/lib/format';
import { notifyError, notifySuccess } from '@/lib/notify';
import { type CreateSlotValues, createSlotSchema } from './slot.schema';
import { useCreateSlotMutation, useInvitationTemplateQuery } from './slots.query';

/**
 * Buat slot untuk satu lowongan; sesudah tersimpan langsung ke halaman slot untuk mengundang.
 * Tanpa `open` = punya tombol sendiri; dengan `open` = dikendalikan pemanggil (mis. menu baris).
 */
export function CreateSlotDialog(props: {
  positionCode: string;
  positionTitle: string;
  disabled?: boolean;
  variant?: 'default' | 'outline';
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const controlled = props.open !== undefined;
  const open = props.open ?? ownOpen;
  const setOpen = (o: boolean) => (controlled ? props.onOpenChange?.(o) : setOwnOpen(o));
  const navigate = useNavigate();
  const create = useCreateSlotMutation();
  const form = useForm<CreateSlotValues>({
    resolver: zodResolver(createSlotSchema()),
    // Satu kolom pesan: isi awal = pesan slot terakhir (dari server), atau template bawaan.
    defaultValues: {
      position_code: props.positionCode,
      date: '',
      time: '09:00',
      invitation_text: '',
    },
  });
  const errors = form.formState.errors;
  const template = useInvitationTemplateQuery({ enabled: open });
  useEffect(() => {
    if (template.data && !form.getValues('invitation_text'))
      form.setValue('invitation_text', template.data);
  }, [template.data, form]);
  const [date, time, text] = form.watch(['date', 'time', 'invitation_text']);

  const onSubmit = form.handleSubmit((v) =>
    create.mutate(
      {
        position_code: props.positionCode,
        starts_at: jakartaIso(v.date, v.time),
        invitation_text: v.invitation_text,
      },
      {
        onSuccess: (slot) => {
          notifySuccess('Slot dibuat — lanjut undang kandidat');
          setOpen(false);
          navigate(`/slots/${slot.id}`);
        },
        onError: (e) => {
          const fe = fieldErrors(e);
          if (fe.starts_at) form.setError('time', { message: fe.starts_at });
          if (fe.invitation_text) form.setError('invitation_text', { message: fe.invitation_text });
          if (!fe.starts_at && !fe.invitation_text) notifyError('Gagal membuat slot', e);
        },
      },
    ),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!controlled && (
        <DialogTrigger asChild>
          <Button variant={props.variant ?? 'default'} disabled={props.disabled}>
            <Plus /> Buat slot
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Buat slot interview · {props.positionTitle}</DialogTitle>
            <DialogDescription>Semua jam dalam WIB (Asia/Jakarta).</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Tanggal" error={errors.date?.message}>
              {(ctl) => (
                <Controller
                  control={form.control}
                  name="date"
                  render={({ field }) => (
                    <DatePicker
                      {...ctl}
                      value={field.value}
                      onChange={field.onChange}
                      fromYmd={jakartaYmd()}
                    />
                  )}
                />
              )}
            </FormField>
            <FormField label="Jam (WIB)" error={errors.time?.message}>
              {(ctl) => (
                <Controller
                  control={form.control}
                  name="time"
                  render={({ field }) => (
                    <TimePicker {...ctl} value={field.value} onChange={field.onChange} />
                  )}
                />
              )}
            </FormField>
          </div>
          <FormField
            label="Pesan undangan"
            error={errors.invitation_text?.message}
            hint="Terisi dari pesan slot terakhir — ubah bila perlu (alamat, link Google Maps). {{posisi}}, {{hari_tanggal}}, {{jam}} diisi otomatis."
          >
            <Textarea rows={12} className="text-sm" {...form.register('invitation_text')} />
          </FormField>
          <details className="rounded-md border px-3 py-2 text-sm">
            <summary className="cursor-pointer text-muted-foreground">Pratinjau pesan</summary>
            <p className="mt-2 whitespace-pre-wrap rounded-md bg-emerald-50 p-3 text-emerald-950">
              {invitationMessage({
                positionTitle: props.positionTitle,
                // Tanggal belum dipilih → hari ini; jam yang masih diketik sebagian → 00:00.
                startsAt: new Date(
                  jakartaIso(date || jakartaYmd(), /^\d{2}:\d{2}$/.test(time) ? time : '00:00'),
                ),
                template: text,
              })}
            </p>
          </details>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? 'Menyimpan…' : 'Simpan slot'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
