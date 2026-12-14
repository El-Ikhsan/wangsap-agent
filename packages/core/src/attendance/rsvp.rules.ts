import type { Actor, RsvpStatus } from './attendance.types';

export type TransitionDecision =
  | { ok: true; from: RsvpStatus; to: RsvpStatus }
  | {
      ok: false;
      reason: 'same_status' | 'low_confidence' | 'not_allowed' | 'reason_required';
      needsReview: boolean;
    };

/** Transisi yang boleh dilakukan otomatis (klasifier/agent). */
const AUTOMATIC: Readonly<Record<RsvpStatus, readonly RsvpStatus[]>> = {
  invited: ['confirmed', 'declined', 'reschedule_requested'],
  no_response: ['confirmed', 'declined', 'reschedule_requested'],
  confirmed: ['declined', 'reschedule_requested'],
  reschedule_requested: ['confirmed', 'declined'],
  // Penolakan hanya boleh dibalik oleh recruiter — mencegah salah klasifikasi.
  declined: [],
  // Sudah diganti undangan baru — balasan kandidat berlaku untuk undangan baru itu.
  rescheduled: [],
};

/** Transisi yang boleh dilakukan job sistem. */
const SYSTEM: Readonly<Record<RsvpStatus, readonly RsvpStatus[]>> = {
  invited: ['no_response'],
  no_response: [],
  confirmed: [],
  reschedule_requested: [],
  declined: [],
  rescheduled: [],
};

/**
 * Transisi normal yang hanya boleh dilakukan recruiter: menjadwalkan ulang (undangan lama ditutup,
 * undangan baru dikirim). Dari "menolak" tetap butuh alasan.
 */
const RECRUITER_ONLY: Readonly<Record<RsvpStatus, readonly RsvpStatus[]>> = {
  invited: ['rescheduled'],
  no_response: ['rescheduled'],
  confirmed: ['rescheduled'],
  reschedule_requested: ['rescheduled'],
  declined: [],
  rescheduled: [],
};

/**
 * Kandidat belum memberi jawaban kehadiran (masih menunggu konfirmasi). Pesan yang tak bisa
 * diklasifikasi hanya perlu dicek recruiter pada status ini — setelah kehadiran dipastikan,
 * sapaan atau pertanyaan biasa tidak boleh memunculkan review "konfirmasi kehadiran".
 */
export function isAwaitingRsvp(status: RsvpStatus): boolean {
  return status === 'invited' || status === 'no_response';
}

/**
 * Undangan boleh dijadwalkan ulang bila kehadirannya belum dicatat dan belum pernah dijadwalkan
 * ulang. Perubahan statusnya tetap lewat `decideRsvpTransition` (→ 'rescheduled').
 */
export function canReschedule(inv: {
  rsvpStatus: RsvpStatus;
  attendanceStatus: string | null;
}): boolean {
  return inv.attendanceStatus === null && inv.rsvpStatus !== 'rescheduled';
}

/**
 * Undangan lama yang ikut ditutup ('rescheduled') saat kandidat diundang lagi lewat bot yang sama
 * (jadwal lain atau lowongan lain): kehadiran belum dicatat, belum dijadwalkan ulang, dan bukan
 * penolakan — jawaban "tidak hadir" tetap tercatat apa adanya.
 */
export function isSupersededByNewInvite(inv: {
  rsvpStatus: RsvpStatus;
  attendanceStatus: string | null;
}): boolean {
  return canReschedule(inv) && inv.rsvpStatus !== 'declined';
}

/** Kehadiran (attended/no_show) hanya boleh dicatat saat atau setelah jadwal dimulai. */
export function canRecordAttendance(startsAt: Date, now: Date): boolean {
  return now.getTime() >= startsAt.getTime();
}

/**
 * Satu-satunya tempat aturan perubahan status RSVP.
 * Fungsi murni: mudah dites, tidak menyentuh DB.
 */
export function decideRsvpTransition(
  from: RsvpStatus,
  to: RsvpStatus,
  actor: Actor,
  minConfidence: number,
): TransitionDecision {
  if (from === to) return { ok: false, reason: 'same_status', needsReview: false };

  switch (actor.kind) {
    case 'recruiter': {
      const isNormal =
        AUTOMATIC[from].includes(to) ||
        SYSTEM[from].includes(to) ||
        RECRUITER_ONLY[from].includes(to);
      if (!isNormal && !actor.reason?.trim()) {
        return { ok: false, reason: 'reason_required', needsReview: false };
      }
      return { ok: true, from, to };
    }
    case 'system':
      return SYSTEM[from].includes(to)
        ? { ok: true, from, to }
        : { ok: false, reason: 'not_allowed', needsReview: false };
    case 'classifier':
    case 'agent': {
      if (!AUTOMATIC[from].includes(to)) {
        // Mis. kandidat yang sudah menolak lalu bilang "siap" → manusia harus melihat.
        return { ok: false, reason: 'not_allowed', needsReview: true };
      }
      if (actor.confidence < minConfidence) {
        return { ok: false, reason: 'low_confidence', needsReview: true };
      }
      return { ok: true, from, to };
    }
  }
}
