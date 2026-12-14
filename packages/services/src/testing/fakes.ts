import {
  type BotOverviewRow,
  type Clock,
  EMPTY_POSITION_DETAILS,
  type FaqEntry,
  type InboxRow,
  type OutboxEntry,
  type Position,
  type RecapDetailRow,
  type RecapRow,
  type RsvpStatus,
  type SessionRecord,
  type SettingRow,
  type SlotInvitationRow,
  systemClock,
  type UserRow,
  type Viewer,
} from '@recap/core';
import { createServices, type ServiceDeps } from '../index';
import type { ServiceSource } from '../shared';

/**
 * Port palsu untuk tes (HANYA dipakai *.test.ts / helper tes app, lewat `@recap/services/testing`).
 */

/** Posisi palsu tanpa detail lowongan. */
export const fakePosition = (code: string, title: string, isOpen = true): Position => ({
  code,
  title,
  isOpen,
  details: { ...EMPTY_POSITION_DETAILS },
});

export const VIEWERS = {
  recruiterA: { recruiterId: 'rA', role: 'recruiter' },
  recruiterB: { recruiterId: 'rB', role: 'recruiter' },
  admin: { recruiterId: 'adm', role: 'admin' },
  supervisor: { recruiterId: 'sup', role: 'supervisor' },
} as const satisfies Record<string, Viewer>;
const { recruiterA, admin } = VIEWERS;

const PAST = new Date('2026-11-01T02:00:00Z');
const NOW = new Date('2026-11-30T02:00:00Z');
const FUTURE = new Date('2026-12-05T02:00:00Z');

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
  /** Status RSVP undangan palsu (bawaan 'invited') — tes jadwal ulang mengubahnya. */
  const rsvpOf = new Map<string, RsvpStatus>();
  /** Pesan undangan yang dirender saat jadwal ulang. */
  const messages: string[] = [];
  /** Undangan lama nomor yang diundang lewat bot-A (tes "diundang lagi"). */
  const openInvites: {
    id: string;
    slotId: string;
    rsvpStatus: RsvpStatus;
    attendanceStatus: 'attended' | 'no_show' | null;
  }[] = [];
  const detail: RecapDetailRow = {
    contactName: 'Rina',
    phone: '+6285700000001',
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
        passwordHashOf: async () => undefined,
        list: async () => [],
        findById: async (id) =>
          id === 'rA' || id === 'rB'
            ? {
                id,
                name: id === 'rA' ? 'A' : 'B',
                email: 'a@x',
                role: 'recruiter',
                hasPassword: true,
                createdAt: PAST,
              }
            : null,
        create: async (o) => {
          writes.push(`user:create:${o.role}`);
          return 'u-new';
        },
        update: async (id) => {
          writes.push(`user:update:${id}`);
        },
        countByRole: async () => 1,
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
        botUsingPhone: async (p) => (p === '+6281200000001' ? 'Bot Lama' : null),
        linkState: async (botId) =>
          botOwner.has(botId)
            ? {
                waAccountId: `wa-${botId}`,
                status: 'pending_qr',
                phoneE164: '+6281234560001',
                qr: 'QR-DATA',
                qrUpdatedAt: new Date(NOW.getTime() - 5_000),
                lastConnectedAt: null,
                lastError: null,
              }
            : null,
        relink: async (o) => {
          writes.push(`relink:${o.waAccountId}:${o.source}`);
          return { newWaAccountId: 'wa-relinked' };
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
          // rB sudah punya bot (aturan satu akun satu bot).
          return ownerId === 'rB'
            ? [
                {
                  id: 'bot-B',
                  name: 'Bot B',
                  ownerId: 'rB',
                  ownerName: 'B',
                  phone: null,
                  status: 'active',
                  lastConnectedAt: null,
                  lastError: null,
                  in24h: 0,
                  out24h: 0,
                  outboxFailed: 0,
                },
              ]
            : [];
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
          invBot.has(id)
            ? {
                slotId: 'slot-1',
                rsvpStatus: rsvpOf.get(id) ?? 'invited',
                attendanceStatus: null,
                startsAt: PAST,
              }
            : null,
        recordAttendance: async (o) => {
          writes.push(`attendance:${o.invitationId}:${o.status}:${o.recruiterId}`);
        },
        applyRsvpChange: async (c) => {
          writes.push(`rsvp:${c.invitationId}:${c.from}->${c.to}`);
        },
        clearNeedsReview: async (id, recruiterId) => {
          writes.push(`keep:${id}:${recruiterId}`);
          return true;
        },
        invite: async (o) => {
          writes.push(`invite:${o.botId}`);
          for (const c of o.supersede ?? [])
            writes.push(`supersede:${c.invitationId}:${c.from}->${c.to}`);
          return { invitationId: 'inv-new' };
        },
        listByPhone: async (botId) => (botId === 'bot-A' ? [...openInvites] : []),
        reschedule: async (o) => {
          const message = o.renderMessage({
            positionTitle: 'Admin',
            startsAt: FUTURE,
            location: null,
            invitationText: 'Halo {{nama}}, interview {{posisi}} {{hari_tanggal}} {{jam}}',
            contactName: 'Budi',
          });
          writes.push(
            `reschedule:${o.change.invitationId}:${o.change.from}->${o.change.to}:${o.newSlotId}`,
          );
          messages.push(message);
          return o.newSlotId === 'slot-taken' ? null : { invitationId: 'inv-new' };
        },
        invitedPhones: async () => [],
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
          { id: 'slot-1', positionCode: 'A', startsAt: PAST, location: null, invitationText: null },
        ],
        getSlot: async (id) =>
          id === 'slot-1'
            ? { id, positionCode: 'A', startsAt: PAST, location: null, invitationText: null }
            : id === 'slot-2' || id === 'slot-taken'
              ? { id, positionCode: 'A', startsAt: FUTURE, location: null, invitationText: null }
              : id === 'slot-B'
                ? { id, positionCode: 'B', startsAt: FUTURE, location: null, invitationText: null }
                : null,
        latestInvitationText: async () => null,
        listPositions: async () => [fakePosition('A', 'Admin')],
        upsertPosition: async (p) => {
          writes.push(`position:${p.code}`);
        },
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
              conversation_id: null,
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
        unset: async (o) => {
          writes.push(`unset:${o.key}:${o.botId ?? '*'}`);
        },
        list: async () => [],
      },
    },
    messaging: {
      faq: {
        list: async () => [],
        get: async () => null,
        create: async () => 'faq-new',
        update: async () => {},
        delete: async () => {},
      },
      inbox: {
        list: async (ownerId) => {
          scopes.review?.push(ownerId);
          return [];
        },
        detail: async () => null,
        resolve: async (id) => {
          writes.push(`resolve:${id}`);
        },
        markSeen: async () => {},
        setAgentPaused: async () => {},
        requestAgentReply: async () => {},
      },
      outbox: {
        enqueue: async (e) => {
          writes.push(`outbox:${e.kind}`);
        },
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
    rsvpOf,
    messages,
    openInvites,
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
  /** Percakapan di bot A (tereskalasi) dan bot B (kandidat tidak merespons). */
  convA: string;
  convB: string;
}

export type FakeUser = { viewer: Viewer; name: string; email: string; passwordHash: string | null };

const toUserRow = (u: FakeUser): UserRow => ({
  id: u.viewer.recruiterId,
  name: u.name,
  email: u.email,
  role: u.viewer.role,
  hasPassword: u.passwordHash !== null,
  createdAt: new Date('2026-11-01T00:00:00Z'),
});

/**
 * Port in-memory yang berperilaku seperti database: user & sesi bisa login/logout,
 * rekap difilter per pemilik. Mencatat audit, perubahan settings, dan owner scope rekap.
 */
export function inMemoryDeps(o: { users: FakeUser[]; ids: InMemoryIds; clock?: Clock }) {
  const { users } = o;
  const IDS = o.ids;
  const clock = o.clock ?? systemClock;
  const byEmail = (e: string) => users.find((u) => u.email === e);
  const settingRows: SettingRow[] = [];
  const faqs: FaqEntry[] = [];
  const positions: Position[] = [fakePosition('A', 'Admin Gudang'), fakePosition('B', 'Kurir')];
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
    invitationText: null,
  };
  const slotInvitations: SlotInvitationRow[] = [
    {
      invitationId: IDS.invA,
      botId: IDS.botA,
      botName: 'Bot A',
      contactName: 'Rina',
      phone: '+6285700000001',
      rsvpStatus: 'confirmed',
      attendanceStatus: null,
      needsReview: false,
    },
    {
      invitationId: '00000000-0000-4000-8000-0000000001b0',
      botId: IDS.botB,
      botName: 'Bot B',
      contactName: 'Budi',
      phone: '+6281200000002',
      rsvpStatus: 'invited',
      attendanceStatus: null,
      needsReview: false,
    },
  ];
  const bots: BotOverviewRow[] = [IDS.botA, IDS.botB].map((id, n) => ({
    id,
    name: n === 0 ? 'Bot A' : 'Bot B',
    ownerId: n === 0 ? IDS.recA : IDS.recB,
    ownerName: n === 0 ? 'Rec A' : 'Rec B',
    phone: `+6281100000${n}`,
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
    outbox: [] as OutboxEntry[],
    replyRequests: [] as string[],
  };

  const inboxRows: InboxRow[] = [
    {
      conversationId: IDS.convA,
      botId: IDS.botA,
      botName: 'Bot A',
      ownerId: IDS.recA,
      contactName: 'Rina',
      username: null,
      phone: '+6285700000001',
      lastMessage: {
        text: 'gajinya berapa kak?',
        type: 'text',
        from: 'candidate',
        at: new Date('2026-12-01T02:50:00Z'),
      },
      lastInboundAt: new Date('2026-12-01T02:50:00Z'),
      lastOutboundAt: new Date('2026-12-01T02:40:00Z'),
      unread: 1,
      escalation: {
        since: new Date('2026-12-01T02:51:00Z'),
        reason: 'tanya gaji',
        offHours: false,
      },
      needsReview: true,
      seenAt: null,
      agentPausedSince: null,
    },
    {
      conversationId: IDS.convB,
      botId: IDS.botB,
      botName: 'Bot B',
      ownerId: IDS.recB,
      contactName: 'Budi',
      username: null,
      phone: '+6281200000002',
      lastMessage: {
        text: 'Halo Budi, Anda diundang interview…',
        type: 'text',
        from: 'assistant',
        at: new Date('2026-11-29T02:00:00Z'),
      },
      lastInboundAt: null,
      lastOutboundAt: new Date('2026-11-29T02:00:00Z'),
      unread: 0,
      escalation: null,
      needsReview: false,
      seenAt: null,
      agentPausedSince: null,
    },
  ];

  const deps: ServiceDeps = {
    access: {
      recruiters: {
        findViewerByEmail: async (e) => byEmail(e)?.viewer ?? null,
        findCredentialsByEmail: async (e) => byEmail(e) ?? null,
        setPasswordHash: async (id, h) => {
          const u = users.find((x) => x.viewer.recruiterId === id);
          if (u) u.passwordHash = h;
        },
        passwordHashOf: async (id) => users.find((x) => x.viewer.recruiterId === id)?.passwordHash,
        list: async () => users.map(toUserRow),
        findById: async (id) => {
          const u = users.find((x) => x.viewer.recruiterId === id);
          return u ? toUserRow(u) : null;
        },
        create: async (u) => {
          const id = `00000000-0000-4000-8000-${String(users.length + 1).padStart(12, '0')}`;
          users.push({
            viewer: { recruiterId: id, role: u.role },
            name: u.name,
            email: u.email,
            passwordHash: u.passwordHash,
          });
          return id;
        },
        update: async (id, o2) => {
          const u = users.find((x) => x.viewer.recruiterId === id);
          if (!u) return;
          if (o2.name !== undefined) u.name = o2.name;
          if (o2.email !== undefined) u.email = o2.email;
          if (o2.role !== undefined) u.viewer = { ...u.viewer, role: o2.role };
        },
        countByRole: async (role) => users.filter((u) => u.viewer.role === role).length,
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
        createBot: async (b) => {
          const botId = `00000000-0000-4000-8000-0000000b${String(botOwner.size).padStart(4, '0')}`;
          botOwner.set(botId, b.ownerId);
          return { botId, waAccountId: `wa-${botId}` };
        },
        moveToNumber: async () => ({ oldWaAccountId: 'old', newWaAccountId: 'new' }),
        botUsingPhone: async (p) => (p === '+6281100000000' ? 'Bot A' : null),
        linkState: async (botId) =>
          botOwner.has(botId)
            ? {
                waAccountId: `wa-${botId}`,
                status: 'pending_qr',
                phoneE164: '+6281100000000',
                qr: 'QR-DATA',
                qrUpdatedAt: clock.now(),
                lastConnectedAt: null,
                lastError: null,
              }
            : null,
        relink: async () => ({ newWaAccountId: 'wa-relinked' }),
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
                slotId: IDS.slot,
                rsvpStatus: 'invited',
                attendanceStatus: null,
                startsAt: new Date('2026-11-30T02:00:00Z'),
              }
            : null,
        recordAttendance: async () => {},
        applyRsvpChange: async () => {},
        clearNeedsReview: async (id) => {
          // Undangan invA milik percakapan convA (lihat inbox.detail).
          const row = inboxRows.find((r) => r.conversationId === IDS.convA);
          if (id !== IDS.invA || !row?.needsReview) return false;
          row.needsReview = false;
          return true;
        },
        findActive: async () => null,
        markNeedsReview: async () => {},
        invite: async () => ({ invitationId: 'inv-new' }),
        listByPhone: async () => [],
        reschedule: async () => ({ invitationId: 'inv-new' }),
        invitedPhones: async () => [],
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
        latestInvitationText: async () => null,
        listPositions: async () => [...positions],
        upsertPosition: async (p) => {
          const i = positions.findIndex((x) => x.code === p.code);
          if (i >= 0) positions[i] = p;
          else positions.push(p);
        },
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
          const botId = s.botId ?? null;
          const i = settingRows.findIndex((r) => r.key === s.key && r.botId === botId);
          const row = { key: s.key, botId, value: s.value, updatedAt: clock.now() };
          if (i >= 0) settingRows[i] = row;
          else settingRows.push(row);
        },
        unset: async (s) => {
          const botId = s.botId ?? null;
          const i = settingRows.findIndex((r) => r.key === s.key && r.botId === botId);
          if (i >= 0) settingRows.splice(i, 1);
        },
        list: async () => [...settingRows],
      },
    },
    messaging: {
      faq: {
        list: async (botId) => faqs.filter((f) => f.botId === botId),
        get: async (id) => faqs.find((f) => f.id === id) ?? null,
        create: async (f) => {
          const id = `00000000-0000-4000-8000-0000000fa${String(faqs.length).padStart(3, '0')}`;
          faqs.push({ ...f, id, updatedAt: clock.now() });
          return id;
        },
        update: async (id, f) => {
          const cur = faqs.find((x) => x.id === id);
          if (cur) Object.assign(cur, f, { updatedAt: clock.now() });
        },
        delete: async (id) => {
          const i = faqs.findIndex((x) => x.id === id);
          if (i >= 0) faqs.splice(i, 1);
        },
      },
      inbox: {
        list: async (ownerId) => inboxRows.filter((r) => !ownerId || r.ownerId === ownerId),
        detail: async (id) => {
          const row = inboxRows.find((r) => r.conversationId === id);
          if (!row) return null;
          const msgs = [
            ...(row.lastMessage
              ? [
                  {
                    id: `${id}-m1`,
                    from: row.lastMessage.from,
                    type: row.lastMessage.type,
                    text: row.lastMessage.text,
                    at: row.lastMessage.at,
                    status: null,
                  },
                ]
              : []),
            ...log.outbox
              .filter((o) => o.conversationId === id)
              .map((o, i) => ({
                id: `${id}-o${i}`,
                from: 'recruiter' as const,
                type: 'text' as const,
                text: o.body,
                at: clock.now(),
                status: 'pending',
              })),
          ];
          const invitations = row.needsReview
            ? [
                {
                  invitationId: IDS.invA,
                  positionCode: 'A',
                  positionTitle: null,
                  startsAt: new Date('2026-12-02T02:00:00Z'),
                  location: null,
                  rsvpStatus: 'confirmed',
                  needsReview: true,
                },
              ]
            : [];
          return { row: { ...row }, messages: msgs, invitations };
        },
        resolve: async (id) => {
          const row = inboxRows.find((r) => r.conversationId === id);
          if (row) row.escalation = null;
        },
        setAgentPaused: async (id, paused) => {
          const row = inboxRows.find((r) => r.conversationId === id);
          if (row) row.agentPausedSince = paused ? clock.now() : null;
        },
        requestAgentReply: async (id) => {
          log.replyRequests.push(id);
        },
        markSeen: async (id) => {
          const row = inboxRows.find((r) => r.conversationId === id);
          if (row) row.seenAt = clock.now();
        },
      },
      outbox: {
        enqueue: async (e) => {
          if (e.idempotencyKey && log.outbox.some((o) => o.idempotencyKey === e.idempotencyKey))
            return;
          log.outbox.push(e);
        },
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
              phone: '+6285700000001',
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
