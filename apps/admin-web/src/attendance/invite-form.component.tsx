import { zodResolver } from '@hookform/resolvers/zod';
import { normalizePhone } from '@recap/core';
import { Send } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { useBotsQuery } from '@/channels/channels.query';
import { FormField } from '@/components/form-field.component';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ApiError, fieldErrors } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { type InviteValues, inviteSchema } from './slot.schema';
import { useInviteMutation } from './slots.query';

/** Form undang satu kandidat. Pesan dikirim gateway lewat outbox (tidak instan). */
export function InviteForm(props: { slotId: string }) {
  const bots = useBotsQuery();
  const invite = useInviteMutation(props.slotId);
  const form = useForm<InviteValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { bot_id: '', phone: '', name: '' },
  });
  const errors = form.formState.errors;
  const phone = form.watch('phone');
  const normalized = phone ? normalizePhone(phone) : null;
  const usableBots = bots.data?.filter((b) => b.status === 'active' || b.status === 'pending_qr');

  const onSubmit = form.handleSubmit((v) =>
    invite.mutate(
      { bot_id: v.bot_id, phone: v.phone, ...(v.name ? { name: v.name } : {}) },
      {
        onSuccess: () => {
          notifySuccess('Undangan masuk antrean pengiriman');
          form.reset({ bot_id: v.bot_id, phone: '', name: '' });
        },
        onError: (e) => {
          const fe = fieldErrors(e);
          if (fe.phone) form.setError('phone', { message: fe.phone });
          else if (e instanceof ApiError && e.status === 409)
            form.setError('phone', { message: 'Kandidat ini sudah diundang ke slot ini' });
          else notifyError('Gagal mengirim undangan', e);
        },
      },
    ),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4" aria-label="Undang kandidat">
      <FormField label="Bot pengirim" error={errors.bot_id?.message}>
        {(ctl) => (
          <Controller
            control={form.control}
            name="bot_id"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger className="w-full" {...ctl}>
                  <SelectValue placeholder="Pilih bot" />
                </SelectTrigger>
                <SelectContent>
                  {usableBots?.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name} {b.phone_masked ? `(${b.phone_masked})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        )}
      </FormField>
      <FormField
        label="Nomor HP kandidat"
        error={errors.phone?.message}
        hint={normalized ? `Akan dikirim ke ${normalized}` : 'Contoh: 0812 3456 7890'}
      >
        <Input inputMode="tel" autoComplete="off" {...form.register('phone')} />
      </FormField>
      <FormField label="Nama (opsional)" error={errors.name?.message}>
        <Input autoComplete="off" {...form.register('name')} />
      </FormField>
      <Button type="submit" disabled={invite.isPending} className="sm:justify-self-start">
        <Send /> {invite.isPending ? 'Mengirim…' : 'Undang'}
      </Button>
    </form>
  );
}
