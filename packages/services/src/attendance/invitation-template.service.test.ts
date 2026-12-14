import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_INVITATION_TEMPLATE,
  type InvitationStore,
  PermissionDeniedError,
  type SlotStore,
} from '@recap/core';
import { VIEWERS } from '../testing/fakes';
import { createInvitationService } from './invitation.service';

const SLOT = {
  positionTitle: 'Concierge Bell Boy',
  startsAt: new Date('2026-12-08T03:00:00Z'),
  location: null,
};

/** Service dengan port minimal; mencatat teks undangan & slot yang dibuat. */
function setup(o: { slotText?: string | null; latest?: string | null; invited?: string[] } = {}) {
  const sent: { phone: string; text: string }[] = [];
  const created: unknown[] = [];
  const invitations = {
    invite: async (i: Parameters<InvitationStore['invite']>[0]) => {
      sent.push({
        phone: i.phoneE164,
        text: i.renderMessage({ ...SLOT, invitationText: o.slotText ?? null }),
      });
      return { invitationId: `inv-${sent.length}` };
    },
    invitedPhones: async () => o.invited ?? [],
    listByPhone: async () => [],
  } as unknown as InvitationStore;
  const slots = {
    createSlot: async (s: unknown) => {
      created.push(s);
      return { id: 'slot-1' };
    },
    latestInvitationText: async () => o.latest ?? null,
  } as unknown as SlotStore;
  const owners: Record<string, string> = {
    'bot-A': VIEWERS.recruiterA.recruiterId,
    'bot-B': VIEWERS.recruiterB.recruiterId,
  };
  const service = createInvitationService(
    { invitations, slots, channels: { ownerOf: async (id) => owners[id] ?? null } },
    { clock: { now: () => new Date() }, source: 'ui', audit: async () => {} },
  );
  return { service, sent, created };
}

describe('InvitationService: pesan undangan per slot', () => {
  it('teks slot dipakai; isian {{posisi}} dll. diganti', async () => {
    const { service, sent } = setup({ slotText: 'Slot {{posisi}} https://maps.app.goo.gl/x' });
    await service.invite(VIEWERS.admin, { botId: 'bot-A', slotId: 's', phone: '085712345678' });
    assert.equal(sent[0]?.text, 'Slot Concierge Bell Boy https://maps.app.goo.gl/x');
  });

  it('slot lama tanpa teks → pesan slot terakhir; bawaan berpenanda [..] ditolak', async () => {
    const a = setup({ latest: 'Terakhir {{jam}}' });
    await a.service.invite(VIEWERS.admin, { botId: 'bot-A', slotId: 's', phone: '085712345678' });
    assert.equal(a.sent[0]?.text, 'Terakhir 10.00 WIB');
    const b = setup();
    await assert.rejects(
      b.service.invite(VIEWERS.admin, { botId: 'bot-A', slotId: 's', phone: '085712345678' }),
      /belum lengkap/,
    );
  });

  it('isi awal kolom: pesan slot terakhir, atau template bawaan', async () => {
    assert.equal(await setup({ latest: 'X' }).service.invitationTemplate(VIEWERS.recruiterA), 'X');
    assert.equal(
      await setup().service.invitationTemplate(VIEWERS.recruiterA),
      DEFAULT_INVITATION_TEMPLATE,
    );
    await assert.rejects(
      setup().service.invitationTemplate(VIEWERS.supervisor),
      PermissionDeniedError,
    );
  });

  it('buat slot: teks disimpan; penanda [alamat lengkap] belum diganti → ditolak', async () => {
    const { service, created } = setup();
    const at = '2099-01-01T09:00:00+07:00';
    await service.createSlot(VIEWERS.admin, {
      position: 'A',
      at,
      invitationText: ' Tempat: Kantor ',
    });
    assert.equal((created[0] as { invitationText: string }).invitationText, 'Tempat: Kantor');
    await assert.rejects(
      service.createSlot(VIEWERS.admin, {
        position: 'A',
        at,
        invitationText: 'Tempat : [alamat lengkap]',
      }),
      /lengkapi pesan undangan/,
    );
  });
});

describe('InvitationService: undang banyak nomor', () => {
  it('nomor valid dikirim; tidak valid, ganda, & sudah diundang dilewati', async () => {
    const { service, sent } = setup({ slotText: 'Halo', invited: ['+6281200000002'] });
    const res = await service.inviteMany(VIEWERS.recruiterA, {
      botId: 'bot-A',
      slotId: 's',
      recipients: [
        { phone: '0812-0000-0001' },
        { phone: '+62 812 0000 0001' },
        { phone: '081200000002' },
        { phone: '123' },
        { phone: '081200000003', name: 'Rina' },
      ],
    });
    assert.deepEqual(res, [
      { phone: '+6281200000001', status: 'invited', replaced: 0 },
      { phone: '+6281200000001', status: 'already_invited' },
      { phone: '+6281200000002', status: 'already_invited' },
      { phone: '123', status: 'invalid' },
      { phone: '+6281200000003', status: 'invited', replaced: 0 },
    ]);
    assert.deepEqual(
      sent.map((s) => s.phone),
      ['+6281200000001', '+6281200000003'],
    );
  });

  it('bot milik recruiter lain → ditolak sebelum ada yang dikirim', async () => {
    const { service, sent } = setup({ slotText: 'Halo' });
    await assert.rejects(
      service.inviteMany(VIEWERS.recruiterA, {
        botId: 'bot-B',
        slotId: 's',
        recipients: [{ phone: '081200000001' }],
      }),
      PermissionDeniedError,
    );
    assert.equal(sent.length, 0);
  });

  it('daftar kosong ditolak', async () => {
    await assert.rejects(
      setup().service.inviteMany(VIEWERS.admin, { botId: 'bot-A', slotId: 's', recipients: [] }),
      /minimal satu/,
    );
  });
});
