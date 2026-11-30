import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { DatePicker } from '@/components/date-picker.component';
import { FormField } from '@/components/form-field.component';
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
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { fieldErrors } from '@/lib/api';
import { jakartaIso, jakartaYmd } from '@/lib/format';
import { notifyError, notifySuccess } from '@/lib/notify';
import { usePositionsQuery } from './positions.query';
import { type CreateSlotValues, createSlotSchema } from './slot.schema';
import { useCreateSlotMutation } from './slots.query';

const EMPTY: CreateSlotValues = { position_code: '', date: '', time: '09:00', location: '' };

export function CreateSlotDialog() {
  const [open, setOpen] = useState(false);
  const positions = usePositionsQuery();
  const create = useCreateSlotMutation();
  const form = useForm<CreateSlotValues>({
    resolver: zodResolver(createSlotSchema()),
    defaultValues: EMPTY,
  });
  const errors = form.formState.errors;

  const onSubmit = form.handleSubmit((v) =>
    create.mutate(
      {
        position_code: v.position_code,
        starts_at: jakartaIso(v.date, v.time),
        ...(v.location ? { location: v.location } : {}),
      },
      {
        onSuccess: () => {
          notifySuccess('Slot dibuat');
          form.reset(EMPTY);
          setOpen(false);
        },
        onError: (e) => {
          const fe = fieldErrors(e);
          if (fe.starts_at) form.setError('time', { message: fe.starts_at });
          if (fe.position_code) form.setError('position_code', { message: fe.position_code });
          if (fe.location) form.setError('location', { message: fe.location });
          if (Object.keys(fe).length === 0) notifyError('Gagal membuat slot', e);
        },
      },
    ),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> Buat slot
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Buat slot interview</DialogTitle>
            <DialogDescription>Semua jam dalam WIB (Asia/Jakarta).</DialogDescription>
          </DialogHeader>
          <FormField label="Posisi" error={errors.position_code?.message}>
            {(ctl) => (
              <Controller
                control={form.control}
                name="position_code"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full" {...ctl}>
                      <SelectValue placeholder="Pilih posisi" />
                    </SelectTrigger>
                    <SelectContent>
                      {positions.data?.map((p) => (
                        <SelectItem key={p.code} value={p.code}>
                          {p.code} — {p.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            )}
          </FormField>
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
              <Input type="time" step={300} {...form.register('time')} />
            </FormField>
          </div>
          <FormField label="Lokasi (opsional)" error={errors.location?.message}>
            <Input placeholder="mis. Kantor Pusat, Lt. 2" {...form.register('location')} />
          </FormField>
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
