import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermissionDeniedError, type RecapDetailRow, type Viewer } from '@recap/core';
import { NotFoundError, ValidationError } from './errors';
import { createServices, csvCell, recapDetailsToCsv, type ServiceRepos } from './index';

const recruiterA: Viewer = { recruiterId: 'rA', role: 'recruiter' };
const recruiterB: Viewer = { recruiterId: 'rB', role: 'recruiter' };
const admin: Viewer = { recruiterId: 'adm', role: 'admin' };
const supervisor: Viewer = { recruiterId: 'sup', role: 'supervisor' };

const PAST = new Date('2026-11-01T02:00:00Z');
const NOW = new Date('2026-11-30T02:00:00Z');

/** Repository palsu: bot-A milik rA, bot-B milik rB; inv-A di bot-A. Mencatat semua tulis. */
function fakeRepos(source: 'admin' | 'ui' = 'admin') {
  const writes: string[] = [];
  const audits: string[] = [];
  const scopes: Record<string, (string | null)[]> = { recap: [], review: [], health: [] };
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

  const repos: ServiceRepos = {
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
      },
      slots: {
        createSlot: async (o) => {
          writes.push(`slot:${o.createdBy}`);
          return { id: 'slot-1' };
        },
        listSlots: async () => [],
      },
      review: {
        needsReview: async (ownerId) => {
          scopes.review?.push(ownerId);
          return [];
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
    repos,
    writes,
    audits,
    scopes,
    ...createServices(repos, { clock: { now: () => NOW }, source }),
  };
}

const filter = { dateFrom: '2026-11-01', dateTo: '2026-11-30' };

describe('services: kepemilikan bot', () => {
  it('recruiter mengundang lewat bot miliknya → berhasil', async () => {
    const { commands, writes } = fakeRepos();
    await commands.invite(recruiterA, { botId: 'bot-A', slotId: 's', phone: '085712345678' });
    assert.deepEqual(writes, ['invite:bot-A']);
  });

  it('recruiter mengundang lewat bot recruiter lain → ditolak, tanpa tulis', async () => {
    const { commands, writes } = fakeRepos();
    await assert.rejects(
      commands.invite(recruiterA, { botId: 'bot-B', slotId: 's', phone: '085712345678' }),
      PermissionDeniedError,
    );
    assert.deepEqual(writes, []);
  });

  it('admin boleh mengundang lewat bot siapa pun', async () => {
    const { commands, writes } = fakeRepos();
    await commands.invite(admin, { botId: 'bot-B', slotId: 's', phone: '085712345678' });
    assert.deepEqual(writes, ['invite:bot-B']);
  });

  it('bot tidak ada → NotFoundError', async () => {
    const { commands } = fakeRepos();
    await assert.rejects(
      commands.invite(admin, { botId: 'bot-X', slotId: 's', phone: '085712345678' }),
      NotFoundError,
    );
  });

  it('attendance:mark pada undangan bot orang lain → ditolak', async () => {
    const { commands, writes } = fakeRepos();
    await assert.rejects(
      commands.markAttendance(recruiterB, { invitationId: 'inv-A', status: 'attended' }),
      PermissionDeniedError,
    );
    await commands.markAttendance(recruiterA, { invitationId: 'inv-A', status: 'attended' });
    assert.deepEqual(writes, ['attendance:inv-A:attended:rA']);
  });

  it('rsvp:set pada undangan bot orang lain → ditolak; pemilik lewat state machine', async () => {
    const { commands, writes } = fakeRepos();
    await assert.rejects(
      commands.setRsvp(recruiterB, { invitationId: 'inv-A', to: 'confirmed' }),
      PermissionDeniedError,
    );
    await commands.setRsvp(recruiterA, { invitationId: 'inv-A', to: 'confirmed' });
    assert.deepEqual(writes, ['rsvp:inv-A:invited->confirmed']);
  });

  it('supervisor tidak bisa menulis apa pun', async () => {
    const { commands, writes } = fakeRepos();
    await assert.rejects(
      commands.createSlot(supervisor, { position: 'A', at: '2026-12-01T09:00:00+07:00' }),
      PermissionDeniedError,
    );
    await assert.rejects(
      commands.markAttendance(supervisor, { invitationId: 'inv-A', status: 'no_show' }),
      PermissionDeniedError,
    );
    await assert.rejects(
      commands.setSetting(supervisor, { key: 'llm.enabled', value: 'true' }),
      PermissionDeniedError,
    );
    assert.deepEqual(writes, []);
  });
});

describe('services: operasi khusus izin', () => {
  it('settings:set butuh settings:manage; nilai JSON di-parse', async () => {
    const { commands, writes } = fakeRepos();
    await assert.rejects(
      commands.setSetting(recruiterA, { key: 'llm.enabled', value: 'true' }),
      PermissionDeniedError,
    );
    await commands.setSetting(admin, { key: 'llm.enabled', value: 'true' });
    await commands.setSetting(admin, { key: 'classifier.min_confidence', value: '0.85' });
    await assert.rejects(
      commands.setSetting(admin, { key: 'greeting', value: 'halo' }),
      ValidationError,
    );
    await assert.rejects(
      commands.setSettingValue(admin, { key: 'llm.enabled', value: 'ya' }),
      ValidationError,
    );
    assert.deepEqual(writes, [
      'setting:llm.enabled=true:admin',
      'setting:classifier.min_confidence=0.85:admin',
    ]);
  });

  it('bot:move-number butuh channel:manage', async () => {
    const { commands, writes } = fakeRepos();
    await assert.rejects(
      commands.moveBotToNumber(recruiterA, {
        botId: 'bot-A',
        phone: '081299990000',
        reason: 'banned',
      }),
      PermissionDeniedError,
    );
    await commands.moveBotToNumber(admin, {
      botId: 'bot-A',
      phone: '081299990000',
      reason: 'banned',
    });
    assert.deepEqual(writes, ['move:bot-A:adm']);
  });

  it('validasi input → ValidationError', async () => {
    const { commands } = fakeRepos();
    await assert.rejects(
      commands.createSlot(recruiterA, { position: 'A', at: 'besok pagi' }),
      ValidationError,
    );
    await assert.rejects(
      commands.invite(recruiterA, { botId: 'bot-A', slotId: 's', phone: '12' }),
      ValidationError,
    );
  });

  it('viewerByEmail: email tak dikenal → NotFoundError', async () => {
    const { commands } = fakeRepos();
    assert.deepEqual(await commands.viewerByEmail('a@x'), recruiterA);
    await assert.rejects(commands.viewerByEmail('nobody@x'), NotFoundError);
  });
});

describe('services: baca & scope', () => {
  it('scope rekap/review/health mengikuti izin viewer', async () => {
    const { read, scopes } = fakeRepos();
    await read.recapCounts(recruiterA, { ...filter, botId: 'bot-B' });
    await read.recapCounts(supervisor, filter);
    await read.listNeedsReview(recruiterA, 10);
    await read.listNeedsReview(admin, 10);
    await read.botHealth(recruiterA);
    await read.botHealth(supervisor);
    assert.deepEqual(scopes, { recap: ['rA', null], review: ['rA', null], health: ['rA', null] });
  });

  it('supervisor tidak punya akses review', async () => {
    const { read } = fakeRepos();
    await assert.rejects(read.listNeedsReview(supervisor, 10), PermissionDeniedError);
  });

  it('ekspor CSV butuh export:all', async () => {
    const { read } = fakeRepos();
    await assert.rejects(read.exportRecapCsv(recruiterA, filter), PermissionDeniedError);
    const csv = await read.exportRecapCsv(supervisor, filter);
    assert.equal(
      csv,
      'nama,nomor,posisi,jadwal_wib,status_rsvp,kehadiran,perlu_cek\r\n' +
        "Rina,'+62857****0001,A,2026-11-01 09:00,confirmed,,tidak\r\n",
    );
  });
});

describe('services: audit', () => {
  it('aksi tulis tercatat dengan source adapter (ui)', async () => {
    const { commands, audits, writes } = fakeRepos('ui');
    await commands.createSlot(recruiterA, { position: 'A', at: '2026-12-01T09:00:00+07:00' });
    await commands.invite(recruiterA, { botId: 'bot-A', slotId: 's', phone: '085712345678' });
    await commands.markAttendance(recruiterA, { invitationId: 'inv-A', status: 'attended' });
    await commands.setSettingValue(admin, { key: 'llm.enabled', value: false });
    assert.deepEqual(audits, ['ui:slot:create', 'ui:invite', 'ui:attendance:mark']);
    // settings di-audit oleh repository (satu transaksi), dengan source yang diteruskan.
    assert.equal(writes.at(-1), 'setting:llm.enabled=false:ui');
  });

  it('aksi ditolak tidak tercatat', async () => {
    const { commands, audits } = fakeRepos('ui');
    await assert.rejects(
      commands.invite(recruiterB, { botId: 'bot-A', slotId: 's', phone: '085712345678' }),
    );
    assert.deepEqual(audits, []);
  });
});

describe('CSV', () => {
  it('escape koma/kutip/baris baru dan cegah formula injection', () => {
    assert.equal(csvCell('a,b'), '"a,b"');
    assert.equal(csvCell('say "hi"'), '"say ""hi"""');
    assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
    assert.equal(csvCell('@cmd'), "'@cmd");
    assert.equal(csvCell('biasa'), 'biasa');
  });

  it('tanpa baris → hanya header', () => {
    assert.equal(recapDetailsToCsv([]).split('\r\n')[0]?.startsWith('nama,'), true);
  });
});
