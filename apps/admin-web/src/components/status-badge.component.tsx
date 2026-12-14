import type { AttendanceStatus, RsvpStatus, WaStatus } from '@recap/core';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type Tone = 'green' | 'red' | 'amber' | 'blue' | 'gray';

const TONE: Record<Tone, string> = {
  green: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  red: 'bg-red-100 text-red-900 border-red-200',
  amber: 'bg-amber-100 text-amber-900 border-amber-200',
  blue: 'bg-sky-100 text-sky-900 border-sky-200',
  gray: 'bg-zinc-100 text-zinc-800 border-zinc-200',
};

/** Satu sumber kebenaran label & warna status (Bahasa Indonesia). */
export const RSVP_LABEL: Record<RsvpStatus, { label: string; tone: Tone }> = {
  invited: { label: 'Belum membalas', tone: 'gray' },
  no_response: { label: 'Tidak ada respons', tone: 'gray' },
  confirmed: { label: 'Konfirmasi hadir', tone: 'green' },
  declined: { label: 'Menolak', tone: 'red' },
  reschedule_requested: { label: 'Minta jadwal ulang', tone: 'amber' },
  rescheduled: { label: 'Dijadwalkan ulang', tone: 'blue' },
};

export const ATTENDANCE_LABEL: Record<AttendanceStatus, { label: string; tone: Tone }> = {
  attended: { label: 'Hadir', tone: 'green' },
  no_show: { label: 'Tidak datang', tone: 'red' },
};

export const WA_LABEL: Record<WaStatus, { label: string; tone: Tone }> = {
  active: { label: 'Aktif', tone: 'green' },
  pending_qr: { label: 'Menunggu scan QR', tone: 'amber' },
  banned: { label: 'Diblokir', tone: 'red' },
  retired: { label: 'Dipensiunkan', tone: 'gray' },
};

type Props =
  | { kind: 'rsvp'; status: string }
  | { kind: 'attendance'; status: string | null }
  | { kind: 'wa'; status: string | null };

const lookup = (p: Props): { label: string; tone: Tone } => {
  const table: Record<string, { label: string; tone: Tone }> =
    p.kind === 'rsvp' ? RSVP_LABEL : p.kind === 'attendance' ? ATTENDANCE_LABEL : WA_LABEL;
  if (p.status === null) {
    return p.kind === 'attendance'
      ? { label: 'Belum dicatat', tone: 'gray' }
      : { label: 'Tidak ada nomor', tone: 'gray' };
  }
  return table[p.status] ?? { label: p.status, tone: 'gray' };
};

export function StatusBadge(props: Props & { className?: string }) {
  const { label, tone } = lookup(props);
  return (
    <Badge variant="outline" className={cn(TONE[tone], props.className)}>
      {label}
    </Badge>
  );
}

export const rsvpLabel = (s: string) => RSVP_LABEL[s as RsvpStatus]?.label ?? s;
