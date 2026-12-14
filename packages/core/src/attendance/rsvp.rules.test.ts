import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RsvpStatus } from './attendance.types';
import {
  canRecordAttendance,
  canReschedule,
  decideRsvpTransition,
  isSupersededByNewInvite,
} from './rsvp.rules';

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

  it('jadwal ulang hanya oleh recruiter; undangan yang sudah dijadwalkan ulang final', () => {
    const rec = { kind: 'recruiter' as const, recruiterId: 'r1' };
    assert.equal(decideRsvpTransition('reschedule_requested', 'rescheduled', rec, 0.9).ok, true);
    assert.equal(decideRsvpTransition('confirmed', 'rescheduled', rec, 0.9).ok, true);
    const fromDeclined = decideRsvpTransition('declined', 'rescheduled', rec, 0.9);
    assert.equal(!fromDeclined.ok && fromDeclined.reason, 'reason_required');
    const byClf = decideRsvpTransition('reschedule_requested', 'rescheduled', clf(0.99), 0.9);
    assert.equal(!byClf.ok && byClf.reason, 'not_allowed');
    const after = decideRsvpTransition('rescheduled', 'confirmed', clf(0.99), 0.9);
    assert.equal(!after.ok && after.reason, 'not_allowed');
  });

  it('canReschedule: belum ada kehadiran & belum dijadwalkan ulang', () => {
    assert.equal(
      canReschedule({ rsvpStatus: 'reschedule_requested', attendanceStatus: null }),
      true,
    );
    assert.equal(canReschedule({ rsvpStatus: 'confirmed', attendanceStatus: 'no_show' }), false);
    assert.equal(canReschedule({ rsvpStatus: 'rescheduled', attendanceStatus: null }), false);
  });

  it('diundang lagi: undangan lama terbuka ditutup, penolakan & kehadiran dibiarkan', () => {
    const open = (rsvpStatus: RsvpStatus, attendanceStatus: string | null = null) =>
      isSupersededByNewInvite({ rsvpStatus, attendanceStatus });
    assert.equal(open('confirmed'), true);
    assert.equal(open('invited'), true);
    assert.equal(open('reschedule_requested'), true);
    assert.equal(open('declined'), false);
    assert.equal(open('rescheduled'), false);
    assert.equal(open('confirmed', 'attended'), false);
  });
});
