import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermissionDeniedError } from '@recap/core';
import { NotFoundError, ValidationError } from '../shared';
import { recordingDeps, VIEWERS } from '../testing/fakes';

const { recruiterA, recruiterB, admin, supervisor } = VIEWERS;

describe('InvitationService: kepemilikan bot', () => {
  it('recruiter mengundang lewat bot miliknya → berhasil', async () => {
    const { services, writes } = recordingDeps();
    const commands = services.attendance.invitations;
    await commands.invite(recruiterA, { botId: 'bot-A', slotId: 's', phone: '085712345678' });
    assert.deepEqual(writes, ['invite:bot-A']);
  });

  it('recruiter mengundang lewat bot recruiter lain → ditolak, tanpa tulis', async () => {
    const { services, writes } = recordingDeps();
    const commands = services.attendance.invitations;
    await assert.rejects(
      commands.invite(recruiterA, { botId: 'bot-B', slotId: 's', phone: '085712345678' }),
      PermissionDeniedError,
    );
    assert.deepEqual(writes, []);
  });

  it('admin boleh mengundang lewat bot siapa pun', async () => {
    const { services, writes } = recordingDeps();
    const commands = services.attendance.invitations;
    await commands.invite(admin, { botId: 'bot-B', slotId: 's', phone: '085712345678' });
    assert.deepEqual(writes, ['invite:bot-B']);
  });

  it('bot tidak ada → NotFoundError', async () => {
    const { services } = recordingDeps();
    const commands = services.attendance.invitations;
    await assert.rejects(
      commands.invite(admin, { botId: 'bot-X', slotId: 's', phone: '085712345678' }),
      NotFoundError,
    );
  });

  it('attendance:mark pada undangan bot orang lain → ditolak', async () => {
    const { services, writes } = recordingDeps();
    const commands = services.attendance.invitations;
    await assert.rejects(
      commands.markAttendance(recruiterB, { invitationId: 'inv-A', status: 'attended' }),
      PermissionDeniedError,
    );
    await commands.markAttendance(recruiterA, { invitationId: 'inv-A', status: 'attended' });
    assert.deepEqual(writes, ['attendance:inv-A:attended:rA']);
  });

  it('rsvp:set pada undangan bot orang lain → ditolak; pemilik lewat state machine', async () => {
    const { services, writes } = recordingDeps();
    const commands = services.attendance.invitations;
    await assert.rejects(
      commands.setRsvp(recruiterB, { invitationId: 'inv-A', to: 'confirmed' }),
      PermissionDeniedError,
    );
    await commands.setRsvp(recruiterA, { invitationId: 'inv-A', to: 'confirmed' });
    assert.deepEqual(writes, ['rsvp:inv-A:invited->confirmed']);
  });

  it('keepRsvp: review selesai tanpa ubah status; hanya pemilik bot', async () => {
    const { services, writes } = recordingDeps();
    const commands = services.attendance.invitations;
    await assert.rejects(commands.keepRsvp(recruiterB, 'inv-A'), PermissionDeniedError);
    await commands.keepRsvp(recruiterA, 'inv-A');
    assert.deepEqual(writes, ['keep:inv-A:rA']);
  });

  it('supervisor tidak bisa membuat slot / mencatat kehadiran', async () => {
    const { services, writes } = recordingDeps();
    const commands = services.attendance.invitations;
    await assert.rejects(
      commands.createSlot(supervisor, { position: 'A', at: '2026-12-01T09:00:00+07:00' }),
      PermissionDeniedError,
    );
    await assert.rejects(
      commands.markAttendance(supervisor, { invitationId: 'inv-A', status: 'no_show' }),
      PermissionDeniedError,
    );
    assert.deepEqual(writes, []);
  });
});

describe('InvitationService: validasi & audit', () => {
  it('validasi input → ValidationError', async () => {
    const { services } = recordingDeps();
    const commands = services.attendance.invitations;
    await assert.rejects(
      commands.createSlot(recruiterA, { position: 'A', at: 'besok pagi' }),
      ValidationError,
    );
    await assert.rejects(
      commands.invite(recruiterA, { botId: 'bot-A', slotId: 's', phone: '12' }),
      ValidationError,
    );
  });

  it('aksi tulis tercatat dengan source adapter (ui)', async () => {
    const { services, audits } = recordingDeps('ui');
    const commands = services.attendance.invitations;
    await commands.createSlot(recruiterA, { position: 'A', at: '2026-12-01T09:00:00+07:00' });
    await commands.invite(recruiterA, { botId: 'bot-A', slotId: 's', phone: '085712345678' });
    await commands.markAttendance(recruiterA, { invitationId: 'inv-A', status: 'attended' });
    assert.deepEqual(audits, ['ui:slot:create', 'ui:invite', 'ui:attendance:mark']);
  });

  it('kehadiran tidak bisa dicatat di undangan yang sudah dijadwalkan ulang', async () => {
    const { services, writes, rsvpOf } = recordingDeps();
    rsvpOf.set('inv-A', 'rescheduled');
    await assert.rejects(
      services.attendance.invitations.markAttendance(recruiterA, {
        invitationId: 'inv-A',
        status: 'attended',
      }),
      /dijadwalkan ulang/,
    );
    assert.ok(!writes.some((w) => w.startsWith('attendance:')));
  });

  it('aksi ditolak tidak tercatat', async () => {
    const { services, audits } = recordingDeps('ui');
    const commands = services.attendance.invitations;
    await assert.rejects(
      commands.invite(recruiterB, { botId: 'bot-A', slotId: 's', phone: '085712345678' }),
    );
    assert.deepEqual(audits, []);
  });
});

describe('InvitationService: baca slot', () => {
  it('listSlots menjumlah undangan per status dalam scope viewer', async () => {
    const { services, scopes } = recordingDeps();
    const [slot] = await services.attendance.invitations.listSlots(recruiterA, {
      dateFrom: '2026-11-01',
      dateTo: '2026-11-30',
    });
    assert.deepEqual(slot?.counts, {
      invited: 1,
      confirmed: 2,
      declined: 0,
      reschedule_requested: 0,
      no_response: 0,
      rescheduled: 0,
    });
    await services.attendance.invitations.listSlots(admin, {
      dateFrom: '2026-11-01',
      dateTo: '2026-11-30',
    });
    assert.deepEqual(scopes.invite, ['rA', null]);
  });

  it('slotInvitations: scope pemilik, slot tak dikenal → NotFound, supervisor → ditolak', async () => {
    const { services, scopes } = recordingDeps();
    const inv = services.attendance.invitations;
    await inv.slotInvitations(recruiterB, 'slot-1');
    assert.deepEqual(scopes.invite, ['rB']);
    await assert.rejects(inv.slotInvitations(admin, 'slot-x'), NotFoundError);
    await assert.rejects(inv.slotInvitations(supervisor, 'slot-1'), PermissionDeniedError);
  });

  it('lowongan baru tanpa kode → kode otomatis dari judul, tidak menimpa yang ada', async () => {
    const { services, writes } = recordingDeps();
    const positions = services.attendance.invitations;
    // Posisi 'A' sudah ada di fake; judul "A" harus menghasilkan kode lain.
    const p = await positions.upsertPosition(admin, { title: 'A' });
    assert.equal(p.code, 'A-2');
    const q = await positions.upsertPosition(admin, { title: 'Concierge / Bell Boy' });
    assert.equal(q.code, 'CONCIERGE-BELL-BOY');
    assert.deepEqual(writes, ['position:A-2', 'position:CONCIERGE-BELL-BOY']);
  });

  it('ubah lowongan dengan kode → kode tetap walau judul berubah', async () => {
    const { services } = recordingDeps();
    const p = await services.attendance.invitations.upsertPosition(admin, {
      code: 'a',
      title: 'Admin Gudang',
    });
    assert.equal(p.code, 'A');
    assert.equal(p.title, 'Admin Gudang');
  });

  it('listPositions boleh untuk semua role yang bisa melihat rekap/mengundang', async () => {
    const { services } = recordingDeps();
    for (const v of [recruiterA, admin, supervisor]) {
      assert.equal((await services.attendance.invitations.listPositions(v)).length, 1);
    }
  });
});

describe('InvitationService: jadwal ulang', () => {
  it('ke slot lain: undangan baru + pesan undangan, undangan lama → rescheduled', async () => {
    const { services, writes, audits, messages, rsvpOf } = recordingDeps();
    rsvpOf.set('inv-A', 'reschedule_requested');
    const res = await services.attendance.invitations.reschedule(recruiterA, {
      invitationId: 'inv-A',
      slotId: 'slot-2',
    });
    assert.deepEqual(res, { invitationId: 'inv-new', slotId: 'slot-2' });
    assert.deepEqual(writes, ['reschedule:inv-A:reschedule_requested->rescheduled:slot-2']);
    assert.match(messages[0] ?? '', /^Halo Budi, interview Admin /);
    assert.ok(audits.includes('admin:invite:reschedule'));
  });

  it('jadwal baru (at) → slot baru dengan posisi slot lama, lalu undangan', async () => {
    const { services, writes } = recordingDeps();
    await services.attendance.invitations.reschedule(recruiterA, {
      invitationId: 'inv-A',
      at: '2026-12-10T09:00:00+07:00',
    });
    assert.deepEqual(writes, ['slot:rA', 'reschedule:inv-A:invited->rescheduled:slot-1']);
  });

  it('bot orang lain → ditolak tanpa tulis', async () => {
    const { services, writes } = recordingDeps();
    await assert.rejects(
      services.attendance.invitations.reschedule(recruiterB, {
        invitationId: 'inv-A',
        slotId: 'slot-2',
      }),
      PermissionDeniedError,
    );
    assert.deepEqual(writes, []);
  });

  it('validasi: slot & at bersamaan, jadwal lampau, slot sama, sudah diundang', async () => {
    const { services, rsvpOf } = recordingDeps();
    const r = (o: { slotId?: string; at?: string }) =>
      services.attendance.invitations.reschedule(admin, { invitationId: 'inv-A', ...o });
    await assert.rejects(r({}), ValidationError);
    await assert.rejects(r({ slotId: 'slot-2', at: '2026-12-10T09:00:00+07:00' }), ValidationError);
    await assert.rejects(r({ at: '2026-11-01T09:00:00+07:00' }), /masa depan/);
    await assert.rejects(r({ slotId: 'slot-1' }), /berbeda/);
    await assert.rejects(r({ slotId: 'slot-taken' }), /sudah diundang/);
    rsvpOf.set('inv-A', 'rescheduled');
    await assert.rejects(r({ slotId: 'slot-2' }), /sudah dijadwalkan ulang/);
  });
});

describe('InvitationService: diundang lagi', () => {
  it('undangan lama yang terbuka ditutup (rescheduled); penolakan & kehadiran dibiarkan', async () => {
    const { services, writes, openInvites } = recordingDeps();
    openInvites.push(
      { id: 'old-confirmed', slotId: 'slot-1', rsvpStatus: 'confirmed', attendanceStatus: null },
      { id: 'old-declined', slotId: 'slot-1', rsvpStatus: 'declined', attendanceStatus: null },
      {
        id: 'old-attended',
        slotId: 'slot-1',
        rsvpStatus: 'confirmed',
        attendanceStatus: 'attended',
      },
      { id: 'same-slot', slotId: 'slot-2', rsvpStatus: 'invited', attendanceStatus: null },
    );
    const [r] = await services.attendance.invitations.inviteMany(recruiterA, {
      botId: 'bot-A',
      slotId: 'slot-2',
      recipients: [{ phone: '085712345678' }],
    });
    assert.deepEqual(r, { phone: '+6285712345678', status: 'invited', replaced: 1 });
    assert.deepEqual(writes, ['invite:bot-A', 'supersede:old-confirmed:confirmed->rescheduled']);
  });

  it('jadwal ulang ke lowongan lain dengan jadwal baru → slot baru lowongan itu', async () => {
    const { services, writes } = recordingDeps();
    await services.attendance.invitations.reschedule(recruiterA, {
      invitationId: 'inv-A',
      at: '2026-12-10T09:00:00+07:00',
      position: 'A',
    });
    assert.deepEqual(writes, ['slot:rA', 'reschedule:inv-A:invited->rescheduled:slot-1']);
    await assert.rejects(
      services.attendance.invitations.reschedule(recruiterA, {
        invitationId: 'inv-A',
        at: '2026-12-10T09:00:00+07:00',
        position: 'ZZ',
      }),
      NotFoundError,
    );
  });

  it('jadwal ulang ke slot lowongan lain diperbolehkan', async () => {
    const { services, writes } = recordingDeps();
    await services.attendance.invitations.reschedule(recruiterA, {
      invitationId: 'inv-A',
      slotId: 'slot-B',
    });
    assert.deepEqual(writes, ['reschedule:inv-A:invited->rescheduled:slot-B']);
  });
});

describe('InvitationService: jadwal baru memakai slot yang sudah ada', () => {
  it('jam & lowongan sama dengan slot yang ada → slot itu dipakai, tidak membuat slot baru', async () => {
    const { services, writes, deps } = recordingDeps();
    deps.attendance.slots.listSlots = async () => [
      {
        id: 'slot-2',
        positionCode: 'A',
        startsAt: new Date('2026-12-05T02:00:00Z'),
        location: null,
        invitationText: null,
      },
    ];
    const res = await services.attendance.invitations.reschedule(recruiterA, {
      invitationId: 'inv-A',
      at: '2026-12-05T09:00:00+07:00',
    });
    assert.equal(res.slotId, 'slot-2');
    assert.deepEqual(writes, ['reschedule:inv-A:invited->rescheduled:slot-2']);
  });
});
