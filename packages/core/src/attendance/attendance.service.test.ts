import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ChainClassifier } from '../classification/chain-classifier';
import { RuleClassifier } from '../classification/rule-classifier';
import { AttendanceService } from './attendance.service';
import type { Invitation, InvitationRepository, RsvpChange } from './ports';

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
  const repo: InvitationRepository = {
    findActive: async () => inv,
    applyRsvpChange: async (c) => void changes.push(c),
    markNeedsReview: async (_id, _m, note) => void reviews.push(note),
  };
  const service = new AttendanceService({
    invitations: repo,
    classifier: new ChainClassifier([{ classifier: new RuleClassifier(), minConfidence: 0.9 }]),
    clock: { now: () => new Date('2026-11-30T02:00:00Z') },
    minConfidence: () => 0.9,
  });
  const msg = (text: string) => ({ messageId: 'm1', botId: 'b1', contactId: 'c1', text });
  return { service, changes, reviews, msg };
}

describe('AttendanceService.handleInbound', () => {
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

  it('sudah menolak lalu "siap" → needs_review, tidak dibalik otomatis', async () => {
    const { service, changes, msg } = setup('declined');
    const out = await service.handleInbound(msg('siap kak'));
    assert.equal(out.kind, 'needs_review');
    assert.equal(changes.length, 0);
  });
});
