import {
  assertCan,
  hasScope,
  ownerScope,
  PermissionDeniedError,
  type RecapDetailRow,
  type RecapFilter,
  type Viewer,
} from '@recap/core';
import type { ServiceRepos } from './ports';
import { RecapService } from './recap/recap.service';

/**
 * Use case baca (CLI/MCP/API). Scope data SELALU dari Viewer lewat ownerScope(),
 * bukan dari parameter client — filter bot_id milik orang lain hanya menghasilkan data kosong.
 */
export function readServices(
  repos: Pick<ServiceRepos, 'recap' | 'attendance' | 'channels' | 'settings'>,
) {
  const recap = new RecapService(repos.recap.recap);

  return {
    recapCounts: async (viewer: Viewer, filter: RecapFilter) => recap.counts(viewer, filter),

    recapDetails: async (viewer: Viewer, filter: RecapFilter) => recap.details(viewer, filter),

    listNeedsReview: async (viewer: Viewer, limit: number) =>
      repos.attendance.review.needsReview(ownerScope(viewer, 'review'), limit),

    botHealth: async (viewer: Viewer) =>
      repos.channels.health.botHealth(ownerScope(viewer, 'health')),

    /** Slot interview (belum terikat bot) — untuk yang berhak mengundang. */
    async listSlots(viewer: Viewer, range: { dateFrom: string; dateTo: string }) {
      if (!hasScope(viewer, 'invite')) throw new PermissionDeniedError('invite');
      return repos.attendance.slots.listSlots(range);
    },

    async listSettings(viewer: Viewer) {
      assertCan(viewer, 'settings:manage');
      return repos.settings.settings.list();
    },

    /** Ekspor rekap detail sebagai CSV (butuh `export:all`). Nomor tetap dalam bentuk tersamar. */
    async exportRecapCsv(viewer: Viewer, filter: RecapFilter): Promise<string> {
      assertCan(viewer, 'export:all');
      return recapDetailsToCsv(await recap.details(viewer, filter));
    },
  };
}

export type ReadServices = ReturnType<typeof readServices>;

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
