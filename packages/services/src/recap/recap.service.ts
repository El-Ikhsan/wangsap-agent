import {
  assertCan,
  ownerScope,
  type RecapDetailRow,
  type RecapFilter,
  type RecapStore,
  type Uuid,
  type Viewer,
} from '@recap/core';

/** Rekap: scope ditentukan server dari Viewer (izin recap:all / recap:own), bukan dari parameter client. */
export class RecapService {
  constructor(private readonly store: RecapStore) {}

  private scope(viewer: Viewer): Uuid | null {
    return ownerScope(viewer, 'recap');
  }

  async counts(viewer: Viewer, filter: RecapFilter) {
    return this.store.counts(filter, this.scope(viewer));
  }

  async details(viewer: Viewer, filter: RecapFilter) {
    return this.store.details(filter, this.scope(viewer));
  }

  /** Ekspor rekap detail sebagai CSV (butuh `export:all`). Nomor tetap dalam bentuk tersamar. */
  async exportCsv(viewer: Viewer, filter: RecapFilter): Promise<string> {
    assertCan(viewer, 'export:all');
    return recapDetailsToCsv(await this.details(viewer, filter));
  }
}

const CSV_HEADER = [
  'nama',
  'nomor',
  'posisi',
  'jadwal_wib',
  'status_rsvp',
  'kehadiran',
  'perlu_cek',
] as const;

const jakarta = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** Escape CSV (RFC 4180) + cegah formula injection saat dibuka di Excel/Sheets. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function recapDetailsToCsv(rows: readonly RecapDetailRow[]): string {
  const lines = rows.map((r) =>
    [
      r.contactName ?? '',
      r.phoneMasked,
      r.positionCode,
      jakarta.format(r.startsAt),
      r.rsvpStatus,
      r.attendanceStatus ?? '',
      r.needsReview ? 'ya' : 'tidak',
    ]
      .map(csvCell)
      .join(','),
  );
  return `${[CSV_HEADER.join(','), ...lines].join('\r\n')}\r\n`;
}
