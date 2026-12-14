import { zodResolver } from '@hookform/resolvers/zod';
import { Send } from 'lucide-react';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { useBotsQuery } from '@/channels/channels.query';
import { FormField } from '@/components/form-field.component';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatDateTime } from '@/lib/format';
import { notifyError, notifySuccess } from '@/lib/notify';
import { RecipientsInput } from './recipients-input.component';
import { type InviteValues, inviteSchema } from './slot.schema';
import { type InviteResult, type Slot, useInviteManyMutation } from './slots.query';

/**
 * Form undang satu kandidat. Pesan dikirim gateway lewat outbox (tidak instan).
 * `slotId` = slot sudah pasti (halaman slot); `slots` = pilih slot dulu (dari halaman lowongan).
 */
export function InviteForm(props: { slotId: string } | { slots: readonly Slot[] }) {
  // Slot pasti dari halaman slot; dari lowongan, satu-satunya slot langsung terpilih.
  const fixedSlot =
    'slotId' in props ? props.slotId : props.slots.length === 1 ? props.slots[0]?.id : null;
  const bots = useBotsQuery();
  const invite = useInviteManyMutation();
  const usableBots = bots.data?.filter((b) => b.status === 'active' || b.status === 'pending_qr');
  const form = useForm<InviteValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: {
      slot_id: fixedSlot ?? '',
      // 1 akun = 1 bot: bila hanya ada satu bot, langsung terpilih.
      bot_id: '',
      recipients: [],
    },
  });
  const errors = form.formState.errors;
  const [botId, recipients] = form.watch(['bot_id', 'recipients']);
  useEffect(() => {
    const only = usableBots?.length === 1 ? usableBots[0]?.id : undefined;
    if (only && !form.getValues('bot_id')) form.setValue('bot_id', only);
  }, [usableBots, form]);

  const onSubmit = form.handleSubmit((v) =>
    invite.mutate(
      {
        slot_id: v.slot_id,
        bot_id: v.bot_id,
        recipients: v.recipients.map((r) => ({
          phone: r.phone,
          ...(r.name ? { name: r.name } : {}),
        })),
      },
      {
        onSuccess: (items) => {
          const count = (s: InviteResult['status']) => items.filter((i) => i.status === s).length;
          const sent = count('invited');
          const dup = count('already_invited');
          const bad = count('invalid') + count('failed');
          const replaced = items.reduce((n, i) => n + (i.replaced ?? 0), 0);
          const parts = [
            sent ? `${sent} undangan masuk antrean pengiriman` : '',
            replaced ? `${replaced} undangan lama diganti (konfirmasi direset)` : '',
            dup ? `${dup} sudah pernah diundang ke slot ini` : '',
            bad ? `${bad} gagal` : '',
          ].filter(Boolean);
          if (sent) notifySuccess(parts.join(' · '));
          else toast.warning(parts.join(' · ') || 'Tidak ada undangan terkirim');
          // Yang gagal tetap di daftar supaya bisa dicek/dicoba lagi; slot & bot dipertahankan.
          const keep = new Set(
            items
              .filter((i) => i.status === 'invalid' || i.status === 'failed')
              .map((i) => i.phone),
          );
          form.setValue(
            'recipients',
            v.recipients.filter((r) => keep.has(r.phone)),
          );
        },
        onError: (e) => notifyError('Gagal mengirim undangan', e),
      },
    ),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4" aria-label="Undang kandidat">
      {'slots' in props && (
        <FormField label="Slot interview" error={errors.slot_id?.message}>
          {(ctl) => (
            <Controller
              control={form.control}
              name="slot_id"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger className="w-full" {...ctl}>
                    <SelectValue placeholder="Pilih slot" />
                  </SelectTrigger>
                  <SelectContent>
                    {props.slots.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {formatDateTime(s.starts_at)}
                        {s.location ? ` · ${s.location}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          )}
        </FormField>
      )}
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
                      {b.name} {b.phone ? `(${b.phone})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        )}
      </FormField>
      <FormField
        label="Nomor kandidat"
        error={errors.recipients?.message}
        hint="Ketik nomor lalu koma (atau Enter untuk satu nomor), atau pilih dari chat WhatsApp."
      >
        {(ctl) => (
          <Controller
            control={form.control}
            name="recipients"
            render={({ field }) => (
              <RecipientsInput
                id={ctl.id}
                value={field.value}
                onChange={field.onChange}
                botId={botId}
                invalid={ctl['aria-invalid'] === true}
                describedBy={ctl['aria-describedby']}
              />
            )}
          />
        )}
      </FormField>
      <Button type="submit" disabled={invite.isPending} className="sm:justify-self-start">
        <Send />{' '}
        {invite.isPending
          ? 'Mengirim…'
          : recipients.length > 1
            ? `Undang ${recipients.length} nomor`
            : 'Undang'}
      </Button>
    </form>
  );
}
