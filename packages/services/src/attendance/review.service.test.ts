import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermissionDeniedError } from '@recap/core';
import { recordingDeps, VIEWERS } from '../testing/fakes';

const { recruiterA, admin, supervisor } = VIEWERS;

describe('ReviewService', () => {
  it('scope review mengikuti izin viewer', async () => {
    const { services, scopes } = recordingDeps();
    await services.attendance.review.listNeedsReview(recruiterA, 10);
    await services.attendance.review.listNeedsReview(admin, 10);
    assert.deepEqual(scopes.review, ['rA', null]);
  });

  it('supervisor tidak punya akses review', async () => {
    const { services } = recordingDeps();
    await assert.rejects(
      services.attendance.review.listNeedsReview(supervisor, 10),
      PermissionDeniedError,
    );
  });
});

describe('ReviewService: data kontak', () => {
  it('listNeedsReview (MCP) tidak membawa nama/nomor kandidat; reviewQueue (UI) membawa', async () => {
    const { services } = recordingDeps();
    const [mcp] = await services.attendance.review.listNeedsReview(recruiterA, 10);
    assert.deepEqual(Object.keys(mcp ?? {}).sort(), [
      'invitation_id',
      'last_message',
      'position_code',
      'rsvp_status',
      'starts_at',
    ]);
    const [ui] = await services.attendance.review.reviewQueue(recruiterA, 10);
    assert.equal(ui?.contact_name, 'Rina');
    assert.equal(ui?.phone_masked, '+62857****0001');
  });
});
