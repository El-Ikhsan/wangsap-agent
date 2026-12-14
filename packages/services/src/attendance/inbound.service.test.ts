import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ChainClassifier,
  type Invitation,
  type InvitationStore,
  type RsvpChange,
  RuleClassifier,
} from '@recap/core';
import { InboundService } from './inbound.service';

function setup(status: Invitation['rsvpStatus'] = 'invited') {
  const inv: Invitation = {
    id: 'inv1',
    botId: 'b1',
    contactId: 'c1',
    slotId: 's1',
    positionCode: 'A',
    startsAt: new Date('2026-12-01T02:00:00Z'),
    location: 'Cikarang',
    rsvpStatus: status,
    attendanceStatus: null,
    needsReview: false,
  };
  const changes: RsvpChange[] = [];
  const reviews: string[] = [];
  const repo: Pick<InvitationStore, 'findActive' | 'applyRsvpChange' | 'markNeedsReview'> = {
    findActive: async () => inv,
    applyRsvpChange: async (c) => void changes.push(c),
    markNeedsReview: async (_id, _m, note) => void reviews.push(note),
  };
  const service = new InboundService({
    invitations: repo,
    classifier: new ChainClassifier([{ classifier: new RuleClassifier(), minConfidence: 0.9 }]),
    clock: { now: () => new Date('2026-11-30T02:00:00Z') },
    minConfidence: () => 0.9,
  });
  const msg = (text: string) => ({ messageId: 'm1', botId: 'b1', contactId: 'c1', text });
  return { service, changes, reviews, msg };
}

describe('InboundService.handleInbound', () => {
  it('"siap kak" → confirmed', async () => {
    const { service, changes, msg } = setup();
    const out = await service.handleInbound(msg('siap kak'));
    assert.equal(out.kind, 'updated');
    assert.equal(changes[0]?.to, 'confirmed');
  });

  it('pertanyaan → diteruskan ke reply layer, status tetap', async () => {
    const { service, changes, msg } = setup();
    const out = await service.handleInbound(msg('lokasinya dimana kak?'));
    assert.equal(out.kind, 'route_to_reply');
    assert.equal(changes.length, 0);
  });

  it('konfirmasi + pertanyaan (kurang yakin) → needs_review', async () => {
    const { service, reviews, msg } = setup();
    const out = await service.handleInbound(msg('siap kak, alamatnya dimana?'));
    assert.equal(out.kind, 'needs_review');
    assert.equal(reviews.length, 1);
  });

  it('kehadiran sudah dipastikan → sapaan/pertanyaan tak terklasifikasi bukan review', async () => {
    const { service, reviews, msg } = setup('confirmed');
    const hi = await service.handleInbound(msg('selamat siang pak'));
    assert.deepEqual(hi, { kind: 'unchanged', invitationId: 'inv1', routeToReply: false });
    const q = await service.handleInbound(msg('oke kak, berkas yang perlu dibawa apa'));
    assert.deepEqual(q, { kind: 'unchanged', invitationId: 'inv1', routeToReply: true });
    assert.equal(reviews.length, 0);
  });

  it('belum menjawab → pertanyaan tanpa tanda tanya ke asisten, bukan review RSVP', async () => {
    const { service, reviews, changes, msg } = setup('invited');
    const out = await service.handleInbound(msg('berkasnya apa saja'));
    assert.deepEqual(out, { kind: 'route_to_reply', invitationId: 'inv1' });
    assert.equal(reviews.length, 0);
    assert.equal(changes.length, 0);
    // Jawaban berikutnya tetap terdeteksi.
    const yes = await service.handleInbound(msg('oke siap, besok hadir'));
    assert.equal(yes.kind, 'updated');
    assert.equal(changes[0]?.to, 'confirmed');
  });

  it('belum menjawab → pesan tak terklasifikasi tetap needs_review', async () => {
    const { service, reviews, msg } = setup('invited');
    const out = await service.handleInbound(msg('selamat siang pak'));
    assert.equal(out.kind, 'needs_review');
    assert.equal(reviews.length, 1);
  });

  it('sudah menolak lalu "siap" → needs_review, tidak dibalik otomatis', async () => {
    const { service, changes, msg } = setup('declined');
    const out = await service.handleInbound(msg('siap kak'));
    assert.equal(out.kind, 'needs_review');
    assert.equal(changes.length, 0);
  });
});
