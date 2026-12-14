import type { Uuid } from '../shared';

export interface RecapFilter {
  dateFrom: string; // YYYY-MM-DD (Asia/Jakarta)
  dateTo: string;
  positionCode?: string;
  botId?: Uuid;
}

export interface RecapRow {
  interviewDate: string;
  positionCode: string;
  rsvpStatus: string;
  attendanceStatus: string | null;
  count: number;
}

export interface RecapDetailRow {
  contactName: string | null;
  /** Nomor lengkap E.164 (UI recruiter); '(LID)' bila tidak diketahui. Samarkan sebelum keluar ke MCP/LLM. */
  phone: string;
  positionCode: string;
  startsAt: Date;
  rsvpStatus: string;
  attendanceStatus: string | null;
  needsReview: boolean;
}
