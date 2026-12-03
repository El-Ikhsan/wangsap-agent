import { CheckCircle2, Loader2, Smartphone } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { ErrorState } from '@/components/error-state.component';
import { type BotLink, useBotLinkQuery } from './channels.query';

/** Render teks QR → data URL SVG (CSP mengizinkan img data:). */
function useQrImage(text: string | null) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (!text) {
      setSrc(null);
      return;
    }
    QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'L' })
      .then((svg) => {
        if (alive) setSrc(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
      })
      .catch(() => {
        if (alive) setSrc(null);
      });
    return () => {
      alive = false;
    };
  }, [text]);
  return src;
}

function Steps() {
  return (
    <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
      <li>Buka WhatsApp di HP dengan nomor bot ini.</li>
      <li>
        Ketuk <strong>⋮ / Setelan</strong> → <strong>Perangkat tertaut</strong> →{' '}
        <strong>Tautkan perangkat</strong>.
      </li>
      <li>Arahkan kamera ke kode QR di samping. QR diperbarui otomatis.</li>
    </ol>
  );
}

function QrBox(props: { link: BotLink }) {
  const src = useQrImage(props.link.qr);
  if (!props.link.qr || !src) {
    return (
      <div
        role="status"
        className="flex aspect-square w-full max-w-64 flex-col items-center justify-center gap-2 rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground"
      >
        <Loader2 className="size-6 animate-spin" aria-hidden />
        Menyiapkan kode QR…
        <span className="text-xs">Biasanya kurang dari 10 detik.</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={`Kode QR untuk menautkan nomor ${props.link.phone_masked}`}
      className="aspect-square w-full max-w-64 rounded-md border bg-white p-2"
    />
  );
}

/**
 * Isi dialog "Hubungkan WhatsApp": QR yang selalu segar (polling) sampai nomor terhubung.
 * `onConnected` dipanggil sekali saat status berubah menjadi aktif.
 */
export function LinkPanel(props: { botId: string; open: boolean; onConnected?: () => void }) {
  const link = useBotLinkQuery(props.botId, props.open);
  const status = link.data?.status;
  const { onConnected } = props;
  useEffect(() => {
    if (status === 'active') onConnected?.();
  }, [status, onConnected]);

  if (link.isPending) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Memuat status nomor…
      </p>
    );
  }
  if (link.isError) return <ErrorState error={link.error} onRetry={() => link.refetch()} />;
  if (!link.data) {
    return (
      <p className="text-sm text-muted-foreground">
        Bot ini tidak punya nomor aktif. Gunakan “Pindah nomor” untuk memasang nomor baru.
      </p>
    );
  }
  if (link.data.status === 'active') {
    return (
      <div
        role="status"
        className="flex items-center gap-3 rounded-md bg-emerald-50 p-3 text-sm text-emerald-950"
      >
        <CheckCircle2 className="size-5 shrink-0" aria-hidden />
        <p>
          Nomor <strong className="font-mono">{link.data.phone_masked}</strong> sudah terhubung. Bot
          siap mengirim & menerima pesan.
        </p>
      </div>
    );
  }
  return (
    <div className="grid items-start gap-4 sm:grid-cols-[16rem_1fr]">
      <QrBox link={link.data} />
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-sm">
          <Smartphone className="size-4 shrink-0" aria-hidden />
          Nomor: <strong className="font-mono">{link.data.phone_masked}</strong>
        </p>
        <Steps />
        <p className="text-xs text-muted-foreground">
          Gunakan HP uji/nomor bot, bukan nomor pribadi recruiter. Jendela ini akan menampilkan
          “terhubung” otomatis setelah scan berhasil.
        </p>
      </div>
    </div>
  );
}
