import type { Position } from '../attendance';
import type { Uuid } from '../shared';

/** Daftar status (disimpan sebagai text + CHECK di DB). */
export const CONVERSATION_STATES = ['open', 'escalated', 'closed'] as const;
export const DIRECTIONS = ['in', 'out'] as const;
export const SENDER_KINDS = ['contact', 'bot', 'human'] as const;
export const MESSAGE_TYPES = [
  'text',
  'image',
  'document',
  'audio',
  'location',
  'sticker',
  'other',
] as const;
export const DELIVERY_STATUSES = ['queued', 'sent', 'delivered', 'read', 'failed'] as const;
/** `read` = bukan pesan: tandai chat masuk sudah dibaca (centang biru) seperti orang membuka chat. */
export const OUTBOX_KINDS = [
  'invitation',
  'reminder',
  'template',
  'agent',
  'manual',
  'read',
] as const;
export type OutboxKind = (typeof OUTBOX_KINDS)[number];
export const OUTBOX_STATUSES = ['pending', 'sending', 'sent', 'failed', 'cancelled'] as const;

/** Hasil penyimpanan pesan masuk (null di port = duplikat). */
export interface SavedInbound {
  messageId: Uuid;
  botId: Uuid;
  contactId: Uuid;
  conversationId: Uuid;
}

/** Pesan outbox yang sudah diklaim untuk dikirim (baris SQL mentah, snake_case). */
export interface ClaimedOutbox {
  id: Uuid;
  kind: OutboxKind;
  body: string;
  conversation_id: Uuid;
  wa_account_id: Uuid;
  to_jid: string;
  created_at: Date;
}

/** Pesan masuk yang belum dibaca di WhatsApp (untuk read receipt). */
export interface UnreadInbound {
  id: Uuid;
  waMessageId: string;
  /** JID asli dari event WhatsApp (bisa @lid); null → pakai JID tujuan outbox. */
  remoteJid: string | null;
}

export interface OutboxEntry {
  conversationId: Uuid;
  kind: OutboxKind;
  body: string;
  templateKey?: string;
  idempotencyKey?: string;
  notBefore?: Date;
}

export interface MessageForClassification {
  id: Uuid;
  body: string | null;
  conversationId: Uuid;
}

export interface ReplyTemplate {
  key: string;
  keywords: string[];
  body: string;
  /** Contoh pertanyaan (FAQ) — konteks untuk asisten LLM. */
  question?: string | null;
}

/** Jadwal terdekat untuk percakapan (data pengisi template jawaban). */
export interface UpcomingSlot {
  startsAt: Date;
  location: string | null;
  positionCode: string;
}

/**
 * Profil asisten per bot (app_settings 'agent.profile': global + override per bot).
 * Hari kerja: 1=Senin … 7=Minggu; jam dalam WIB.
 */
export interface AgentProfile {
  /** Asisten membalas otomatis. false = hanya mencatat & merekap. */
  enabled: boolean;
  /** Nama yang dipakai asisten saat memperkenalkan diri, mis. "Sari". */
  senderName: string;
  company: string;
  /** Gaya bahasa bebas, mis. "sopan, santai, panggil Kak". Tanpa panggilan → asisten tidak memakai panggilan. */
  style: string;
  workDays: number[];
  workStart: string;
  workEnd: string;
  /**
   * Dulu: balasan tunggu saat eskalasi di jam kerja. Sekarang eskalasi di jam kerja diam
   * (recruiter yang membalas) — teks ini hanya acuan nada untuk LLM.
   */
  holdingInHours: string;
  /** Balasan tunggu di luar jam kerja; boleh berisi {{hari_kerja_berikutnya}}. */
  holdingOffHours: string;
}

/** Satu entri FAQ (reply_templates). botId null = berlaku untuk semua bot. */
export interface FaqEntry {
  id: Uuid;
  botId: Uuid | null;
  key: string;
  question: string | null;
  keywords: string[];
  body: string;
  updatedAt: Date;
}

/** Satu pesan dalam riwayat yang dilihat asisten (teks saja, urut lama → baru). */
export interface AgentTurn {
  /** candidate = kandidat; assistant = bot/asisten; recruiter = diketik manusia dari HP/inbox. */
  from: 'candidate' | 'assistant' | 'recruiter';
  text: string;
  at: Date;
  /** Lampiran non-teks (dokumen, foto, dll.) — text berisi keterangannya bila ada. */
  attachment?: { kind: string; fileName: string | null };
}

/** Undangan terdekat kandidat (fakta yang boleh dipakai asisten). */
export interface AgentInvitationFacts {
  positionCode: string;
  positionTitle: string | null;
  startsAt: Date;
  location: string | null;
  /** Status RSVP saat ini (invited/confirmed/declined/reschedule_requested/no_response). */
  rsvpStatus: string;
  needsReview: boolean;
}

/** Data percakapan untuk asisten (dibaca sekali per balasan). */
/** Permintaan recruiter agar AI langsung membalas pesan kandidat yang menunggu. */
export interface AgentReplyRequest {
  conversationId: Uuid;
  botId: Uuid;
  /** Pesan kandidat terakhir yang akan dijawab. */
  messageId: Uuid;
  text: string | null;
}

export interface AgentConversation {
  conversationId: Uuid;
  botId: Uuid;
  candidateName: string | null;
  history: AgentTurn[];
  invitation: AgentInvitationFacts | null;
  /** Sudah diteruskan ke recruiter dan recruiter belum membalas. */
  pendingEscalation: PendingEscalation | null;
}

/** Konteks lengkap yang dikirim ke AgentResponder. */
export interface AgentContext {
  profile: AgentProfile;
  now: Date;
  workingTime: boolean;
  candidateName: string | null;
  history: AgentTurn[];
  /** FAQ yang placeholder-nya sudah diisi data jadwal. */
  faq: { key: string; question: string | null; answer: string }[];
  invitation: AgentInvitationFacts | null;
  /**
   * Data lowongan untuk asisten: posisi undangan kandidat bila ada; bila belum ada undangan,
   * semua posisi (asisten menentukan dari chat). Kosong = belum ada data lowongan.
   */
  positions: Position[];
  /** Pesan tunggu dari profil (placeholder terisi) — acuan isi, bukan teks untuk disalin. */
  holdingReference: string;
  pendingEscalation: PendingEscalation | null;
}

/**
 * Keputusan asisten:
 *  - reply: kirim `text` ke kandidat;
 *  - escalate: perlu recruiter; `summary` untuk recruiter; `holdingText` = pesan tunggu yang
 *    ditulis ulang LLM (opsional — tanpa itu sistem memakai teks dari profil);
 *  - none: tidak perlu dibalas (mis. "ok kak", stiker terima kasih).
 */
export type AgentDecision =
  | { action: 'reply'; text: string }
  | { action: 'escalate'; summary: string; holdingText?: string }
  | { action: 'none' };

// ── Kotak masuk (halaman Percakapan) ─────────────────────────────────────────

export type MessageType = (typeof MESSAGE_TYPES)[number];
/** Pengirim pesan dari sudut pandang recruiter. */
export type ChatSender = AgentTurn['from'];

/** Eskalasi yang masih menunggu recruiter (belum ada balasan recruiter sesudahnya). */
export interface PendingEscalation {
  since: Date;
  reason: string | null;
  /**
   * Diteruskan di luar jam kerja: kandidat sudah menerima pesan otomatis "di luar jam kerja".
   * false = diteruskan di jam kerja, kandidat belum dibalas sama sekali.
   */
  offHours: boolean;
}

export interface InboxRow {
  conversationId: Uuid;
  botId: Uuid;
  botName: string;
  ownerId: Uuid;
  /** Nama TERSIMPAN (diisi recruiter / disimpan di HP bot) — bukan nama profil WhatsApp. */
  contactName: string | null;
  /** Username WhatsApp (tanpa @), bila diketahui. */
  username: string | null;
  /**
   * Nomor lengkap E.164 (keputusan pemilik produk 2026-12-07: di Percakapan nomor tidak
   * disamarkan); null bila hanya LID yang diketahui. Tetap tidak boleh dilog / dikirim ke LLM.
   */
  phone: string | null;
  lastMessage: { text: string | null; type: MessageType; from: ChatSender; at: Date } | null;
  /** Pesan masuk terakhir dari kandidat. */
  lastInboundAt: Date | null;
  /** Pesan keluar terakhir (bot/recruiter) yang berisi teks. */
  lastOutboundAt: Date | null;
  /** Pesan masuk belum dibaca: belum dibuka di HP/WhatsApp dan belum dilihat di Admin UI. */
  unread: number;
  escalation: PendingEscalation | null;
  /** Ada undangan kandidat ini yang perlu dicek (needs_review). */
  needsReview: boolean;
  /**
   * Awal AI nonaktif di chat ini (balasan manual terakhir recruiter dari web/HP, atau tombol
   * "Matikan AI"); null = tidak pernah / sudah diaktifkan lagi. Aktif lagi otomatis dihitung
   * di service (`agentPauseState`, pengaturan `agent.auto_resume_hours`).
   */
  agentPausedSince: Date | null;
  /** Terakhir recruiter melihat chat ini — di Admin UI atau dibuka di HP (null = belum pernah). */
  seenAt: Date | null;
}

export interface ChatMessage {
  id: Uuid;
  from: ChatSender;
  type: MessageType;
  text: string | null;
  at: Date;
  /** Status kirim pesan keluar (sent/delivered/read/failed) atau 'pending' bila masih antre. */
  status: string | null;
}

export interface ConversationInvitation {
  invitationId: Uuid;
  positionCode: string;
  positionTitle: string | null;
  startsAt: Date;
  location: string | null;
  rsvpStatus: string;
  needsReview: boolean;
}

export interface ConversationDetail {
  row: InboxRow;
  /** Lama → baru; termasuk pesan keluar yang masih di outbox (status 'pending'). */
  messages: ChatMessage[];
  invitations: ConversationInvitation[];
}
