import { decideRsvpTransition, type RsvpStatus } from '@recap/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RSVP_LABEL, rsvpLabel } from '@/components/status-badge.component';
import { api, unwrap } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';

/** Pilihan status RSVP yang bisa dipilih recruiter (menu "Status" di chat). */
export const REVIEW_ACTIONS = [
  { to: 'confirmed', label: 'Konfirmasi hadir' },
  { to: 'declined', label: 'Menolak' },
  { to: 'reschedule_requested', label: 'Minta jadwal ulang' },
] as const satisfies readonly { to: RsvpStatus; label: string }[];

/**
 * Aturan dari core (satu sumber): transisi oleh recruiter tanpa alasan.
 * 'same_status' → pilihan nonaktif; 'reason_required' → minta alasan dulu.
 */
export function actionRule(from: string, to: RsvpStatus): 'ok' | 'same' | 'needs_reason' {
  if (!(from in RSVP_LABEL)) return 'needs_reason';
  const d = decideRsvpTransition(
    from as RsvpStatus,
    to,
    { kind: 'recruiter', recruiterId: '-' },
    0,
  );
  if (d.ok) return 'ok';
  return d.reason === 'same_status' ? 'same' : 'needs_reason';
}

export interface Decision {
  invitationId: string;
  to: RsvpStatus;
  reason?: string | undefined;
}

/** Ubah status RSVP (keputusan review) — review undangan itu ikut selesai. */
export function useReviewDecisionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: Decision) =>
      unwrap(
        api.api.review[':invitationId'].decision.$post({
          param: { invitationId: d.invitationId },
          json: { to: d.to, ...(d.reason?.trim() ? { reason: d.reason.trim() } : {}) },
        }),
      ),
    onError: (e) => notifyError('Gagal menyimpan keputusan', e),
    onSuccess: (_r, d) => notifySuccess(`Status diubah menjadi "${rsvpLabel(d.to)}"`),
    onSettled: () => {
      for (const key of ['recap', 'slots', 'conversations'])
        void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}
