import type { Uuid } from '../shared';
import type {
  AttendanceStatus,
  Invitation,
  InvitationSummary,
  NeedsReviewRow,
  Position,
  RsvpChange,
  RsvpStatus,
  SlotInvitationCount,
  SlotInvitationRow,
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
  /**
   * Recruiter menyatakan status RSVP sekarang sudah benar: needs_review dihapus tanpa mengubah
   * status, dicatat di invitation_events. false bila undangan memang tidak sedang perlu review.
   */
  clearNeedsReview(invitationId: Uuid, recruiterId: Uuid): Promise<boolean>;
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
    /** Undangan lama yang ditutup dalam transaksi yang sama (diundang lagi → tidak dobel). */
    supersede?: readonly RsvpChange[];
    renderMessage: (slot: {
      positionTitle: string;
      startsAt: Date;
      location: string | null;
      invitationText: string | null;
    }) => string;
  }): Promise<{ invitationId: Uuid }>;
  /**
   * Jadwal ulang dalam satu transaksi: undangan baru untuk kontak & bot yang sama di `newSlotId`
   * + pesan undangan ke outbox, lalu undangan lama berubah status lewat `change` (optimistic,
   * tercatat di invitation_events). null bila kontak sudah diundang di slot baru itu.
   */
  reschedule(o: {
    change: RsvpChange;
    newSlotId: Uuid;
    renderMessage: (slot: {
      positionTitle: string;
      startsAt: Date;
      location: string | null;
      invitationText: string | null;
      contactName: string | null;
    }) => string;
  }): Promise<{ invitationId: Uuid } | null>;
  /** Undangan kontak bernomor ini di bot ini yang belum dijadwalkan ulang (untuk diundang lagi). */
  listByPhone(
    botId: Uuid,
    phoneE164: string,
  ): Promise<
    { id: Uuid; slotId: Uuid; rsvpStatus: RsvpStatus; attendanceStatus: AttendanceStatus | null }[]
  >;
  /** Undangan dalam satu slot; ownerId null = semua bot. */
  listBySlot(slotId: Uuid, ownerId: Uuid | null): Promise<SlotInvitationRow[]>;
  /** Nomor (E.164) yang sudah diundang ke slot ini, semua bot — untuk undangan massal. */
  invitedPhones(slotId: Uuid): Promise<string[]>;
}

/** Port: slot interview. */
export interface SlotStore {
  createSlot(o: {
    positionCode: string;
    startsAt: Date;
    location?: string | null;
    invitationText?: string | null;
    createdBy?: Uuid;
  }): Promise<{ id: Uuid }>;
  /** Slot dengan tanggal (Asia/Jakarta) dalam rentang [dateFrom, dateTo], urut waktu. */
  listSlots(o: { dateFrom: string; dateTo: string; positionCode?: string }): Promise<SlotRow[]>;
  getSlot(id: Uuid): Promise<SlotRow | null>;
  listPositions(): Promise<Position[]>;
  /** Pesan undangan slot terakhir yang dibuat (isi awal kolom "Pesan undangan"). */
  latestInvitationText(): Promise<string | null>;
  /** Tambah posisi baru, atau ubah judul bila kode sudah ada. */
  upsertPosition(p: Position): Promise<void>;
  /** Jumlah undangan per slot & status; ownerId null = semua bot. */
  invitationCounts(slotIds: readonly Uuid[], ownerId: Uuid | null): Promise<SlotInvitationCount[]>;
}

/** Port: antrean review manual. ownerId null = semua bot. */
export interface ReviewStore {
  needsReview(ownerId: Uuid | null, limit: number): Promise<NeedsReviewRow[]>;
}

/** Port: pengingat H-1 (idempoten). Mengembalikan jumlah pengingat yang diantrekan. */
export interface ReminderStore {
  runH1(): Promise<number>;
}
