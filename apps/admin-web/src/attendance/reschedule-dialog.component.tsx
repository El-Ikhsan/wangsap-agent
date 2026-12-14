import { SendHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DatePicker } from '@/components/date-picker.component';
import { FilterSelect } from '@/components/filter-select.component';
import { TimePicker } from '@/components/time-picker.component';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { formatDateTime, jakartaIso, jakartaYmd } from '@/lib/format';
import { notifyError, notifySuccess } from '@/lib/notify';
import { usePositionsQuery } from './positions.query';
import { useRescheduleMutation } from './slots.query';

/** Undangan yang akan dijadwalkan ulang (data dari chat / antrean review). */
export interface RescheduleTarget {
  invitationId: string;
  positionCode: string;
  positionTitle: string;
  startsAt: string;
  candidateName?: string | null | undefined;
}

/**
 * Jadwalkan ulang satu undangan: lowongan (bawaan lowongan lama) + tanggal & jam baru.
 * Server memakai slot yang sudah ada bila jam & lowongannya sama, selain itu membuat slot baru.
 * Undangan baru langsung dikirim; undangan lama berstatus "Dijadwalkan ulang".
 * Detail slot lain cukup dilihat di tab Lowongan.
 */
export function RescheduleDialog(props: {
  target: RescheduleTarget | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = props.target;
  const open = t !== null;
  const today = jakartaYmd();
  const [position, setPosition] = useState<string | null>(null);
  const positionCode = position ?? t?.positionCode ?? '';
  const positions = usePositionsQuery();
  const positionOptions = (positions.data ?? [])
    .filter((p) => p.is_open || p.code === t?.positionCode)
    .map((p) => ({ value: p.code, label: p.title }));
  const [date, setDate] = useState('');
  const [time, setTime] = useState('09:00');
  const [error, setError] = useState<string | null>(null);
  const reschedule = useRescheduleMutation();

  // Dialog dibuka untuk undangan lain → isian dikosongkan.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset hanya saat target berganti
  useEffect(() => {
    setPosition(null);
    setDate('');
    setTime('09:00');
    setError(null);
  }, [t?.invitationId]);

  const submit = () => {
    if (!t) return;
    if (!date) return setError('Pilih tanggal');
    const iso = jakartaIso(date, time);
    if (new Date(iso).getTime() <= Date.now()) return setError('Jadwal tidak boleh di masa lalu');
    setError(null);
    reschedule.mutate(
      {
        invitationId: t.invitationId,
        starts_at: iso,
        ...(positionCode !== t.positionCode ? { position: positionCode } : {}),
      },
      {
        onSuccess: () => {
          notifySuccess('Undangan jadwal baru dikirim ke kandidat');
          props.onOpenChange(false);
        },
        onError: (e) => notifyError('Gagal menjadwalkan ulang', e),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ubah jadwal</DialogTitle>
          <DialogDescription className="truncate">
            {[t?.candidateName, t?.positionTitle, t ? formatDateTime(t.startsAt) : '']
              .filter(Boolean)
              .join(' · ')}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="[&_button]:sm:w-full">
            <FilterSelect
              id="reschedule-position"
              label="Lowongan"
              value={positionCode}
              onChange={setPosition}
              options={
                positionOptions.length
                  ? positionOptions
                  : [{ value: positionCode, label: t?.positionTitle ?? positionCode }]
              }
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="reschedule-date">Tanggal</Label>
              <DatePicker id="reschedule-date" value={date} onChange={setDate} fromYmd={today} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="reschedule-time">Jam (WIB)</Label>
              <TimePicker id="reschedule-time" value={time} onChange={setTime} />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Undangan baru dikirim via WhatsApp; undangan lama ditutup.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => props.onOpenChange(false)}>
            Batal
          </Button>
          <Button onClick={submit} disabled={reschedule.isPending}>
            <SendHorizontal /> Kirim undangan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
