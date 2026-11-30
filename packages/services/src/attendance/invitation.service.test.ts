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

  it('aksi ditolak tidak tercatat', async () => {
    const { services, audits } = recordingDeps('ui');
    const commands = services.attendance.invitations;
    await assert.rejects(
      commands.invite(recruiterB, { botId: 'bot-A', slotId: 's', phone: '085712345678' }),
    );
    assert.deepEqual(audits, []);
  });
});
