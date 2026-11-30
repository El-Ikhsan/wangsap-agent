import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NotFoundError } from '../shared';
import { recordingDeps, VIEWERS } from '../testing/fakes';

const { recruiterA } = VIEWERS;

describe('AuthService', () => {
  it('viewerByEmail: email tak dikenal → NotFoundError', async () => {
    const { services } = recordingDeps();
    const commands = services.access.auth;
    assert.deepEqual(await commands.viewerByEmail('a@x'), recruiterA);
    await assert.rejects(commands.viewerByEmail('nobody@x'), NotFoundError);
  });
});
