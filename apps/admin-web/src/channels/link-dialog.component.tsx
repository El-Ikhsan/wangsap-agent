import { useCallback, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { notifySuccess } from '@/lib/notify';
import { LinkPanel } from './link-panel.component';

/** Dialog "Hubungkan WhatsApp" (dikendalikan induk). */
export function LinkDialog(props: {
  bot: { id: string; name: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [connected, setConnected] = useState(false);
  const { name } = props.bot;
  const onConnected = useCallback(() => {
    setConnected((was) => {
      if (!was) notifySuccess(`${name} terhubung ke WhatsApp`);
      return true;
    });
  }, [name]);

  return (
    <Dialog
      open={props.open}
      onOpenChange={(o) => {
        props.onOpenChange(o);
        if (!o) setConnected(false);
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Hubungkan WhatsApp — {props.bot.name}</DialogTitle>
          <DialogDescription>
            Scan kode QR dari HP yang memakai nomor bot ini. Tidak perlu membuka terminal.
          </DialogDescription>
        </DialogHeader>
        <LinkPanel botId={props.bot.id} open={props.open} onConnected={onConnected} />
        <DialogFooter>
          <Button
            variant={connected ? 'default' : 'outline'}
            onClick={() => props.onOpenChange(false)}
          >
            {connected ? 'Selesai' : 'Tutup'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
