import { zodResolver } from '@hookform/resolvers/zod';
import { normalizePhone } from '@recap/core';
import { ArrowRightLeft, TerminalSquare } from 'lucide-react';
import { useState } from 'react';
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
import { notifyError } from '@/lib/notify';
import { type Bot, useMoveNumberMutation } from './channels.query';
import { type MoveNumberValues, moveNumberSchema } from './move-number.schema';

type Step = 'explain' | 'form' | 'done';

/**
 * Pindah nomor (channel:manage) — dua langkah: (1) penjelasan akibat, (2) nomor baru + konfirmasi.
 * Setelah sukses: instruksi restart wa-gateway & scan QR dari terminal (QR di UI di luar lingkup).
 */
export function MoveNumberDialog(props: { bot: Bot }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('explain');
  const move = useMoveNumberMutation();
  const form = useForm<MoveNumberValues>({
    resolver: zodResolver(moveNumberSchema),
    defaultValues: { phone: '', reason: 'banned' },
  });
  const phone = form.watch('phone');
  const normalized = phone ? normalizePhone(phone) : null;

  const reset = (o: boolean) => {
    setOpen(o);
    if (!o) {
      setStep('explain');
      form.reset({ phone: '', reason: 'banned' });
      move.reset();
    }
  };

  const onSubmit = form.handleSubmit((v) =>
    move.mutate(
      { botId: props.bot.id, phone: v.phone, reason: v.reason },
      {
        onSuccess: () => setStep('done'),
        onError: (e) => {
          const fe = fieldErrors(e);
          if (fe.phone) form.setError('phone', { message: fe.phone });
          else notifyError('Gagal memindah nomor', e);
        },
      },
    ),
  );

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <ArrowRightLeft /> Pindah nomor
        </Button>
      </DialogTrigger>
      <DialogContent>
        {step === 'explain' && (
          <>
            <DialogHeader>
              <DialogTitle>Pindah nomor “{props.bot.name}”?</DialogTitle>
              <DialogDescription asChild>
                <div className="space-y-2 text-sm">
                  <p>Gunakan bila nomor saat ini diblokir WhatsApp atau tidak dipakai lagi.</p>
                  <ul className="list-disc space-y-1 pl-5">
                    <li>
                      Nomor lama <strong>{props.bot.phone_masked ?? '—'}</strong> dinonaktifkan dan
                      tidak bisa dipakai lagi oleh bot ini.
                    </li>
                    <li>Nomor baru perlu di-scan QR dulu sebelum bisa mengirim pesan.</li>
                    <li>Riwayat percakapan & undangan tetap di bot yang sama.</li>
                    <li>Pesan yang masih antre akan dikirim lewat nomor baru.</li>
                  </ul>
                </div>
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => reset(false)}>
                Batal
              </Button>
              <Button onClick={() => setStep('form')}>Lanjut</Button>
            </DialogFooter>
          </>
        )}
        {step === 'form' && (
          <form onSubmit={onSubmit} noValidate className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Nomor baru untuk “{props.bot.name}”</DialogTitle>
              <DialogDescription>Periksa nomor dengan teliti sebelum menyimpan.</DialogDescription>
            </DialogHeader>
            <FormField
              label="Nomor baru"
              error={form.formState.errors.phone?.message}
              hint={normalized ? `Nomor baru: ${normalized}` : 'Contoh: 0812 3456 7890'}
            >
              <Input inputMode="tel" autoComplete="off" {...form.register('phone')} />
            </FormField>
            <FormField label="Alasan nomor lama dinonaktifkan">
              {(ctl) => (
                <Controller
                  control={form.control}
                  name="reason"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger className="w-full" {...ctl}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="banned">Diblokir WhatsApp</SelectItem>
                        <SelectItem value="retired">Tidak dipakai lagi (pensiun)</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              )}
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStep('explain')}>
                Kembali
              </Button>
              <Button type="submit" variant="destructive" disabled={move.isPending}>
                {move.isPending ? 'Memproses…' : 'Ya, pindahkan nomor'}
              </Button>
            </DialogFooter>
          </form>
        )}
        {step === 'done' && (
          <>
            <DialogHeader>
              <DialogTitle>Nomor dipindahkan</DialogTitle>
              <DialogDescription>Satu langkah lagi agar bot bisa mengirim pesan.</DialogDescription>
            </DialogHeader>
            <div
              role="status"
              className="flex gap-3 rounded-md bg-amber-50 p-3 text-sm text-amber-950"
            >
              <TerminalSquare className="mt-0.5 size-5 shrink-0" aria-hidden />
              <p>
                <strong>Restart wa-gateway lalu scan QR dari terminal</strong> menggunakan HP dengan
                nomor baru. Status nomor akan berubah menjadi “Aktif” setelah terhubung.
              </p>
            </div>
            <DialogFooter>
              <Button onClick={() => reset(false)}>Selesai</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
