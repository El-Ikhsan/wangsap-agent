import type { Intent } from '../classification';
import type { RsvpStatus } from './attendance.types';

/** Intent hasil klasifikasi → target status RSVP (null = tidak mengubah status). */
export function intentToRsvp(intent: Intent): RsvpStatus | null {
  switch (intent) {
    case 'confirm':
      return 'confirmed';
    case 'decline':
      return 'declined';
    case 'reschedule':
      return 'reschedule_requested';
    default:
      return null;
  }
}
