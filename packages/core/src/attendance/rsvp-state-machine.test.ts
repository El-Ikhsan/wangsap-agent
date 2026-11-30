import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canRecordAttendance, decideRsvpTransition } from './rsvp-state-machine';

it('kehadiran hanya bisa dicatat saat/sesudah jadwal', () => {
  const at = new Date('2026-12-01T02:00:00Z');
  assert.equal(canRecordAttendance(at, new Date('2026-12-01T01:59:00Z')), false);
  assert.equal(canRecordAttendance(at, new Date('2026-12-01T02:00:00Z')), true);
});

const clf = (confidence: number) => ({
  kind: 'classifier' as const,
  confidence,
  classifier: 'rules',
});

describe('decideRsvpTransition', () => {
  it('klasifier yakin: invited → confirmed', () => {
    assert.deepEqual(decideRsvpTransition('invited', 'confirmed', clf(0.95), 0.9), {
      ok: true,
      from: 'invited',
      to: 'confirmed',
    });
  });

  it('klasifier ragu → needs_review, status tidak berubah', () => {
    const d = decideRsvpTransition('invited', 'confirmed', clf(0.6), 0.9);
    assert.equal(d.ok, false);
    assert.equal(!d.ok && d.reason, 'low_confidence');
    assert.equal(!d.ok && d.needsReview, true);
  });

  it('klasifier tidak boleh membalik penolakan', () => {
    const d = decideRsvpTransition('declined', 'confirmed', clf(0.99), 0.9);
    assert.equal(!d.ok && d.reason, 'not_allowed');
    assert.equal(!d.ok && d.needsReview, true);
  });

  it('recruiter boleh membalik penolakan dengan alasan', () => {
    const d = decideRsvpTransition(
      'declined',
      'confirmed',
      { kind: 'recruiter', recruiterId: 'r1', reason: 'kandidat telepon langsung' },
      0.9,
    );
    assert.equal(d.ok, true);
  });

  it('recruiter tanpa alasan untuk override → ditolak', () => {
    const d = decideRsvpTransition(
      'declined',
      'confirmed',
      { kind: 'recruiter', recruiterId: 'r1' },
      0.9,
    );
    assert.equal(!d.ok && d.reason, 'reason_required');
  });

  it('sistem hanya boleh invited → no_response', () => {
    assert.equal(decideRsvpTransition('invited', 'no_response', { kind: 'system' }, 0.9).ok, true);
    assert.equal(
      decideRsvpTransition('confirmed', 'no_response', { kind: 'system' }, 0.9).ok,
      false,
    );
  });

  it('status sama → no-op tanpa review', () => {
    const d = decideRsvpTransition('confirmed', 'confirmed', clf(0.99), 0.9);
    assert.equal(!d.ok && d.reason, 'same_status');
    assert.equal(!d.ok && d.needsReview, false);
  });
});
