import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ValidationError } from '../shared';
import { recordingDeps } from '../testing/fakes';

describe('AuthService', () => {
  it('createAdmin (CLI darurat): password pendek ditolak, admin baru dibuat', async () => {
    const { services, writes, audits } = recordingDeps();
    const auth = services.access.auth;
    await assert.rejects(
      auth.createAdmin({ name: 'Adm', email: 'baru@x', password: 'pendek' }),
      ValidationError,
    );
    const r = await auth.createAdmin({
      name: 'Adm',
      email: ' Baru@X ',
      password: 'panjang-sekali-1',
    });
    assert.deepEqual(r, { id: 'u-new', email: 'baru@x' });
    assert.deepEqual(writes, ['user:create:admin']);
    assert.deepEqual(audits, ['admin:user:create-admin']);
  });
});
