import { CalendarPlus } from 'lucide-react';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { addDays, jakartaYmd } from '@/lib/format';
import { InviteForm } from './invite-form.component';
import { useSlotsQuery } from './slots.query';

/** Jangkauan slot yang ditawarkan saat mengundang dari halaman lowongan. */
const UPCOMING_DAYS = 90;

/**
 * Undang kandidat langsung dari lowongan: pilih slot mendatang lowongan ini, bot, dan nomor.
 * Belum ada slot → arahkan ke "Buat slot".
 */
export function InviteDialog(props: {
  positionCode: string;
  positionTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Dipanggil bila belum ada slot dan pengguna memilih membuat slot. */
  onCreateSlot?: () => void;
}) {
  const today = jakartaYmd();
  const slots = useSlotsQuery(
    { date_from: today, date_to: addDays(today, UPCOMING_DAYS), position: props.positionCode },
    { enabled: props.open },
  );
  const now = Date.now();
  const upcoming = (slots.data ?? []).filter((s) => new Date(s.starts_at).getTime() > now);

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Undang kandidat · {props.positionTitle}</DialogTitle>
          <DialogDescription>
            Undangan dikirim lewat WhatsApp bot yang dipilih. Slot & bot tetap terpilih setelah
            mengundang, jadi bisa langsung lanjut ke kandidat berikutnya.
          </DialogDescription>
        </DialogHeader>
        {slots.isPending ? (
          <LoadingState rows={3} />
        ) : slots.isError ? (
          <ErrorState error={slots.error} onRetry={() => slots.refetch()} />
        ) : upcoming.length === 0 ? (
          <EmptyState
            title="Belum ada slot mendatang"
            description="Buat slot interview dulu, lalu undang kandidat ke slot itu."
            action={
              props.onCreateSlot && (
                <Button className="mt-2" onClick={props.onCreateSlot}>
                  <CalendarPlus /> Buat slot
                </Button>
              )
            }
          />
        ) : (
          <InviteForm slots={upcoming} />
        )}
      </DialogContent>
    </Dialog>
  );
}
