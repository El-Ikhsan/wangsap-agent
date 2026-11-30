import {
  type BotOverviewRow,
  type Clock,
  type RecapDetailRow,
  type RecapRow,
  type SessionRecord,
  type SlotInvitationRow,
  systemClock,
  type Viewer,
} from '@recap/core';
import { createServices, type ServiceDeps } from '../index';
import type { ServiceSource } from '../shared';

/**
 * Port palsu untuk tes (HANYA dipakai *.test.ts / helper tes app, lewat `@recap/services/testing`).
 */

export const VIEWERS = {
  recruiterA: { recruiterId: 'rA', role: 'recruiter' },
  recruiterB: { recruiterId: 'rB', role: 'recruiter' },
  admin: { recruiterId: 'adm', role: 'admin' },
  supervisor: { recruiterId: 'sup', role: 'supervisor' },
} as const satisfies Record<string, Viewer>;
const { recruiterA, admin } = VIEWERS;

const PAST = new Date('2026-11-01T02:00:00Z');
const NOW = new Date('2026-11-30T02:00:00Z');

/** Repository palsu: bot-A milik rA, bot-B milik rB; inv-A di bot-A. Mencatat semua tulis. */
export function recordingDeps(source: ServiceSource = 'admin', now = NOW) {
  const writes: string[] = [];
  const audits: string[] = [];
  const scopes: Record<string, (string | null)[]> = {
    recap: [],
    review: [],
    health: [],
    invite: [],
  };
  const botOwner = new Map([
    ['bot-A', 'rA'],
    ['bot-B', 'rB'],
  ]);
  const invBot = new Map([['inv-A', 'bot-A']]);
  const detail: RecapDetailRow = {
    contactName: 'Rina',
    phoneMasked: '+62857****0001',
    positionCode: 'A',
    startsAt: PAST,
    rsvpStatus: 'confirmed',
    attendanceStatus: null,
    needsReview: false,
  };

  const deps: ServiceDeps = {
    access: {
      recruiters: {
        findViewerByEmail: async (email) => ({ 'a@x': recruiterA, 'adm@x': admin })[email] ?? null,
        findCredentialsByEmail: async () => null,
        setPasswordHash: async () => {},
      },
      sessions: {
        create: async () => {},
        findValid: async () => null,
        touch: async () => {},
        revoke: async () => {},
        revokeAllFor: async () => 0,
        purgeExpired: async () => 0,
      },
      audit: {
        audit: async (o) => {
          audits.push(`${o.source}:${o.action}`);
        },
      },
    },
    channels: {
      channels: {
        ownerOf: async (botId) => botOwner.get(botId) ?? null,
        createBot: async (o) => {
          writes.push(`createBot:${o.ownerId}`);
          return { botId: 'bot-new', waAccountId: 'wa-new' };
        },
        moveToNumber: async (o) => {
          writes.push(`move:${o.botId}:${o.actorId}`);
          return { oldWaAccountId: 'wa-old', newWaAccountId: 'wa-new' };
        },
      },
      health: {
        botHealth: async (ownerId) => {
          scopes.health?.push(ownerId);
          return [];
        },
        listBots: async (ownerId) => {
          scopes.health?.push(ownerId);
          return [];
        },
      },
    },
    attendance: {
      invitations: {
        findActive: async () => null,
        markNeedsReview: async () => {},
        ownerOf: async (id) => {
          const bot = invBot.get(id);
          return bot ? (botOwner.get(bot) ?? null) : null;
        },
        getById: async (id) =>
          invBot.has(id) ? { rsvpStatus: 'invited', attendanceStatus: null, startsAt: PAST } : null,
        recordAttendance: async (o) => {
          writes.push(`attendance:${o.invitationId}:${o.status}:${o.recruiterId}`);
        },
        applyRsvpChange: async (c) => {
          writes.push(`rsvp:${c.invitationId}:${c.from}->${c.to}`);
        },
        invite: async (o) => {
          writes.push(`invite:${o.botId}`);
          return { invitationId: 'inv-new' };
        },
        listBySlot: async (_slotId, ownerId) => {
          scopes.invite?.push(ownerId);
          return [];
        },
      },
      slots: {
        createSlot: async (o) => {
          writes.push(`slot:${o.createdBy}`);
          return { id: 'slot-1' };
        },
        listSlots: async () => [
          { id: 'slot-1', positionCode: 'A', startsAt: PAST, location: null },
        ],
        getSlot: async (id) =>
          id === 'slot-1' ? { id, positionCode: 'A', startsAt: PAST, location: null } : null,
        listPositions: async () => [{ code: 'A', title: 'Admin' }],
        invitationCounts: async (_ids, ownerId) => {
          scopes.invite?.push(ownerId);
          return [
            { slotId: 'slot-1', rsvpStatus: 'confirmed', count: 2 },
            { slotId: 'slot-1', rsvpStatus: 'invited', count: 1 },
          ];
        },
      },
      review: {
        needsReview: async (ownerId) => {
          scopes.review?.push(ownerId);
          return [
            {
              invitation_id: 'inv-A',
              position_code: 'A',
              starts_at: PAST,
              rsvp_status: 'declined',
              last_message: 'jadi bisa',
              contact_name: 'Rina',
              phone_masked: '+62857****0001',
            },
          ];
        },
      },
    },
    settings: {
      settings: {
        get: async (_k, fallback) => fallback,
        set: async (o) => {
          writes.push(`setting:${o.key}=${JSON.stringify(o.value)}:${o.source}`);
        },
        list: async () => [],
      },
    },
    recap: {
      recap: {
        counts: async (_f, ownerId) => {
          scopes.recap?.push(ownerId);
          return [];
        },
        details: async (_f, ownerId) => {
          scopes.recap?.push(ownerId);
          return [detail];
        },
      },
    },
  };
  return {
    deps,
    writes,
    audits,
    scopes,
    services: createServices(deps, { clock: { now: () => now }, source }),
  };
}

/** ID yang dipakai inMemoryDeps (bot & undangan & pemiliknya). */
export interface InMemoryIds {
  recA: string;
  recB: string;
  botA: string;
  botB: string;
  invA: string;
  /** Slot berisi invA (bot A) dan satu undangan di bot B. */
  slot: string;
}

export type FakeUser = { viewer: Viewer; name: string; email: string; passwordHash: string | null };

/**
 * Port in-memory yang berperilaku seperti database: user & sesi bisa login/logout,
 * rekap difilter per pemilik. Mencatat audit, perubahan settings, dan owner scope rekap.
 */
export function inMemoryDeps(o: { users: FakeUser[]; ids: InMemoryIds; clock?: Clock }) {
  const { users } = o;
  const IDS = o.ids;
  const clock = o.clock ?? systemClock;
  const byEmail = (e: string) => users.find((u) => u.email === e);
  const botOwner = new Map<string, string>([
    [IDS.botA, IDS.recA],
    [IDS.botB, IDS.recB],
  ]);
  const sessions = new Map<string, { recruiterId: string; expiresAt: Date; lastSeenAt: Date }>();
  const slot = {
    id: IDS.slot,
    positionCode: 'A',
    startsAt: new Date('2026-11-30T02:00:00Z'),
    location: 'Kantor Pusat',
  };
  const slotInvitations: SlotInvitationRow[] = [
    {
      invitationId: IDS.invA,
      botId: IDS.botA,
      botName: 'Bot A',
      contactName: 'Rina',
      phoneMasked: '+62857****0001',
      rsvpStatus: 'confirmed',
      attendanceStatus: null,
      needsReview: false,
    },
    {
      invitationId: '00000000-0000-4000-8000-0000000001b0',
      botId: IDS.botB,
      botName: 'Bot B',
      contactName: 'Budi',
      phoneMasked: '+62812****0002',
      rsvpStatus: 'invited',
      attendanceStatus: null,
      needsReview: false,
    },
  ];
  const bots: BotOverviewRow[] = [IDS.botA, IDS.botB].map((id, n) => ({
    id,
    name: n === 0 ? 'Bot A' : 'Bot B',
    ownerName: n === 0 ? 'Rec A' : 'Rec B',
    phoneMasked: `+62811****000${n}`,
    status: 'active',
    lastConnectedAt: null,
    lastError: null,
    in24h: 0,
    out24h: 0,
    outboxFailed: 0,
  }));
  const recapRows: (RecapRow & { botId: string; ownerId: string })[] = [
    {
      interviewDate: '2026-12-02',
      positionCode: 'A',
      rsvpStatus: 'confirmed',
      attendanceStatus: null,
      count: 3,
      botId: IDS.botA,
      ownerId: IDS.recA,
    },
    {
      interviewDate: '2026-12-02',
      positionCode: 'B',
      rsvpStatus: 'invited',
      attendanceStatus: null,
      count: 5,
      botId: IDS.botB,
      ownerId: IDS.recB,
    },
  ];

  const log = {
    audits: [] as { recruiterId: string | null; source: string; action: string }[],
    settings: [] as { key: string; value: unknown; source: string | undefined }[],
    recapOwners: [] as (string | null)[],
    errors: [] as unknown[],
  };

  const deps: ServiceDeps = {
    access: {
      recruiters: {
        findViewerByEmail: async (e) => byEmail(e)?.viewer ?? null,
        findCredentialsByEmail: async (e) => byEmail(e) ?? null,
        setPasswordHash: async (id, h) => {
          const u = users.find((x) => x.viewer.recruiterId === id);
          if (u) u.passwordHash = h;
        },
      },
      sessions: {
        create: async (s) => {
          sessions.set(s.idHash, {
            recruiterId: s.recruiterId,
            expiresAt: s.expiresAt,
            lastSeenAt: clock.now(),
          });
        },
        findValid: async (idHash, now): Promise<SessionRecord | null> => {
          const s = sessions.get(idHash);
          const u = s && users.find((x) => x.viewer.recruiterId === s.recruiterId);
          if (!s || !u || s.expiresAt <= now) return null;
          return {
            viewer: u.viewer,
            name: u.name,
            email: u.email,
            expiresAt: s.expiresAt,
            lastSeenAt: s.lastSeenAt,
          };
        },
        touch: async (idHash, now, expiresAt) => {
          const s = sessions.get(idHash);
          if (s) Object.assign(s, { lastSeenAt: now, expiresAt });
        },
        revoke: async (idHash) => {
          sessions.delete(idHash);
        },
        revokeAllFor: async (id) => {
          let n = 0;
          for (const [k, s] of sessions) if (s.recruiterId === id && sessions.delete(k)) n++;
          return n;
        },
        purgeExpired: async () => 0,
      },
      audit: {
        audit: async (a) => {
          log.audits.push({ recruiterId: a.recruiterId, source: a.source, action: a.action });
        },
      },
    },
    channels: {
      channels: {
        ownerOf: async (botId) => botOwner.get(botId) ?? null,
        createBot: async () => ({ botId: 'x', waAccountId: 'y' }),
        moveToNumber: async () => ({ oldWaAccountId: 'old', newWaAccountId: 'new' }),
      },
      health: {
        botHealth: async () => [],
        listBots: async (ownerId) => bots.filter((b) => !ownerId || botOwner.get(b.id) === ownerId),
      },
    },
    attendance: {
      invitations: {
        ownerOf: async (id) => (id === IDS.invA ? IDS.recA : null),
        getById: async (id) =>
          id === IDS.invA
            ? {
                rsvpStatus: 'invited',
                attendanceStatus: null,
                startsAt: new Date('2026-11-30T02:00:00Z'),
              }
            : null,
        recordAttendance: async () => {},
        applyRsvpChange: async () => {},
        findActive: async () => null,
        markNeedsReview: async () => {},
        invite: async () => ({ invitationId: 'inv-new' }),
        listBySlot: async (slotId, ownerId) =>
          slotId === IDS.slot
            ? slotInvitations.filter((i) => !ownerId || botOwner.get(i.botId) === ownerId)
            : [],
      },
      slots: {
        createSlot: async () => ({ id: 'slot-1' }),
        listSlots: async (r) =>
          r.positionCode && r.positionCode !== slot.positionCode ? [] : [slot],
        getSlot: async (id) => (id === IDS.slot ? slot : null),
        listPositions: async () => [
          { code: 'A', title: 'Admin Gudang' },
          { code: 'B', title: 'Kurir' },
        ],
        invitationCounts: async (ids, ownerId) =>
          ids.includes(IDS.slot)
            ? slotInvitations
                .filter((i) => !ownerId || botOwner.get(i.botId) === ownerId)
                .map((i) => ({ slotId: IDS.slot, rsvpStatus: i.rsvpStatus, count: 1 }))
            : [],
      },
      review: { needsReview: async () => [] },
    },
    settings: {
      settings: {
        get: async (_k, fallback) => fallback,
        set: async (s) => {
          log.settings.push({ key: s.key, value: s.value, source: s.source });
        },
        list: async () => [],
      },
    },
    recap: {
      recap: {
        counts: async (f, ownerId) => {
          log.recapOwners.push(ownerId);
          return recapRows
            .filter((r) => (!ownerId || r.ownerId === ownerId) && (!f.botId || r.botId === f.botId))
            .map(({ botId: _b, ownerId: _o, ...r }) => r);
        },
        details: async (_f, ownerId) => {
          log.recapOwners.push(ownerId);
          return [
            {
              contactName: 'Rina',
              phoneMasked: '+62857****0001',
              positionCode: 'A',
              startsAt: new Date('2026-12-02T02:00:00Z'),
              rsvpStatus: 'confirmed',
              attendanceStatus: null,
              needsReview: false,
            },
          ];
        },
      },
    },
  };
  return { deps, log };
}
