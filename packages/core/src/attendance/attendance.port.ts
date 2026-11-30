import type { Uuid } from '../shared';
import type {
  AttendanceStatus,
  Invitation,
  InvitationSummary,
  NeedsReviewRow,
  RsvpChange,
  SlotRow,
} from './attendance.types';

/** Port: undangan (diimplementasikan packages/db). Core tidak tahu SQL. */
export interface InvitationStore {
  /** Undangan terdekat yang belum lewat untuk pasangan bot–kontak. */
  findActive(botId: Uuid, contactId: Uuid, now: Date): Promise<Invitation | null>;
  getById(id: Uuid): Promise<InvitationSummary | null>;
  /** Pemilik bot dari undangan; null bila undangan tidak ada. */
  ownerOf(invitationId: Uuid): Promise<Uuid | null>;
  /** Update status + tulis invitation_events dalam satu transaksi. Gagal jika status sudah berubah (optimistic). */
  applyRsvpChange(change: RsvpChange): Promise<void>;
  markNeedsReview(
    invitationId: Uuid,
    sourceMessageId: Uuid | undefined,
    note: string,
  ): Promise<void>;
  /** Hari-H: hanya recruiter. Aturan waktu dicek di core (canRecordAttendance). */
  recordAttendance(o: {
    invitationId: Uuid;
    status: AttendanceStatus;
    previous: AttendanceStatus | null;
    recruiterId: Uuid;
  }): Promise<void>;
  /**
   * Buat undangan + antrekan pesan undangan ke outbox dalam satu transaksi.
   * `renderMessage` disediakan pemanggil supaya teks undangan tidak hidup di lapisan DB.
   */
  invite(o: {
    botId: Uuid;
    slotId: Uuid;
    phoneE164: string;
    name?: string;
    renderMessage: (slot: {
      positionCode: string;
      startsAt: Date;
      location: string | null;
    }) => string;
  }): Promise<{ invitationId: Uuid }>;
}

/** Port: slot interview. */
export interface SlotStore {
  createSlot(o: {
    positionCode: string;
    startsAt: Date;
    location?: string | null;
    createdBy?: Uuid;
  }): Promise<{ id: Uuid }>;
  /** Slot dengan tanggal (Asia/Jakarta) dalam rentang [dateFrom, dateTo], urut waktu. */
  listSlots(o: { dateFrom: string; dateTo: string }): Promise<SlotRow[]>;
}

/** Port: antrean review manual. ownerId null = semua bot. */
export interface ReviewStore {
  needsReview(ownerId: Uuid | null, limit: number): Promise<NeedsReviewRow[]>;
}

/** Port: pengingat H-1 (idempoten). Mengembalikan jumlah pengingat yang diantrekan. */
export interface ReminderStore {
  runH1(): Promise<number>;
}
