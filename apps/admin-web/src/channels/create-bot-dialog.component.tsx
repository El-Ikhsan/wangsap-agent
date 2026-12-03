import { zodResolver } from '@hookform/resolvers/zod';
import { hasScope, normalizePhone } from '@recap/core';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useUsersQuery } from '@/access/users.query';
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
import { ApiError, fieldErrors } from '@/lib/api';
import { notifyError } from '@/lib/notify';
import { type CreateBotValues, createBotSchema } from './bot.schema';
import { useCreateBotMutation } from './channels.query';
import { LinkDialog } from './link-dialog.component';

const EMPTY: CreateBotValues = { name: '', owner_id: '', phone: '' };

/** Tambah bot (channel:manage) → langsung lanjut ke dialog scan QR. */
export function CreateBotDialog() {
  const [open, setOpen] = useState(false);
  const [linking, setLinking] = useState<{ id: string; name: string } | null>(null);
  const users = useUsersQuery({ enabled: open });
  const create = useCreateBotMutation();
  const form = useForm<CreateBotValues>({
    resolver: zodResolver(createBotSchema),
    defaultValues: EMPTY,
  });
  const errors = form.formState.errors;
  const phone = form.watch('phone');
  const normalized = phone ? normalizePhone(phone) : null;
  // Pemilik bot = pengguna yang bisa mengundang (recruiter/admin); supervisor hanya melihat.
  const owners = (users.data ?? []).filter((u) => hasScope({ role: u.role }, 'invite'));

  const onSubmit = form.handleSubmit((v) =>
    create.mutate(v, {
      onSuccess: (res) => {
        setOpen(false);
        form.reset(EMPTY);
        setLinking({ id: res.bot_id, name: v.name });
      },
      onError: (e) => {
        const fe = fieldErrors(e);
        for (const k of ['name', 'owner_id', 'phone'] as const)
          if (fe[k]) form.setError(k, { message: fe[k] });
        if (e instanceof ApiError && e.status === 409)
          form.setError('phone', { message: e.message });
        else if (Object.keys(fe).length === 0) notifyError('Gagal membuat bot', e);
      },
    }),
  );

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button>
            <Plus /> Tambah bot
          </Button>
        </DialogTrigger>
        <DialogContent>
          <form onSubmit={onSubmit} noValidate className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Tambah bot WhatsApp</DialogTitle>
              <DialogDescription>
                Satu bot = satu nomor WhatsApp. Setelah disimpan, scan QR dari HP nomor tersebut.
              </DialogDescription>
            </DialogHeader>
            <FormField label="Nama bot" error={errors.name?.message} hint="Contoh: Bot Sari">
              <Input autoComplete="off" {...form.register('name')} />
            </FormField>
            <FormField label="Pemilik (recruiter)" error={errors.owner_id?.message}>
              {(ctl) => (
                <Controller
                  control={form.control}
                  name="owner_id"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger className="w-full" {...ctl}>
                        <SelectValue placeholder={users.isPending ? 'Memuat…' : 'Pilih pemilik'} />
                      </SelectTrigger>
                      <SelectContent>
                        {owners.map((u) => (
                          <SelectItem key={u.id} value={u.id}>
                            {u.name} — {u.email}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              )}
            </FormField>
            <FormField
              label="Nomor WhatsApp bot"
              error={errors.phone?.message}
              hint={normalized ? `Nomor: ${normalized}` : 'Contoh: 0812 3456 7890'}
            >
              <Input inputMode="tel" autoComplete="off" {...form.register('phone')} />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? 'Menyimpan…' : 'Simpan & scan QR'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {linking && <LinkDialog bot={linking} open onOpenChange={(o) => !o && setLinking(null)} />}
    </>
  );
}
