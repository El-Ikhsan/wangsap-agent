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
