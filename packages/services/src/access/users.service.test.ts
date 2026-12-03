import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermissionDeniedError } from '@recap/core';
import { createServices } from '../index';
import { ConflictError, ValidationError } from '../shared';
import { type FakeUser, inMemoryDeps } from '../testing/fakes';
import { hashPassword } from './auth.service';

const IDS = {
  admin: '00000000-0000-4000-8000-00000000000a',
  recA: '00000000-0000-4000-8000-0000000000a1',
  recB: '00000000-0000-4000-8000-0000000000b1',
  sup: '00000000-0000-4000-8000-0000000000c1',
  botA: '00000000-0000-4000-8000-00000000b0a0',
  botB: '00000000-0000-4000-8000-00000000b0b0',
  invA: '00000000-0000-4000-8000-0000000001a0',
  slot: '00000000-0000-4000-8000-000000005107',
  convA: '00000000-0000-4000-8000-0000000c0a00',
  convB: '00000000-0000-4000-8000-0000000c0b00',
};
const admin = { recruiterId: IDS.admin, role: 'admin' } as const;
const recA = { recruiterId: IDS.recA, role: 'recruiter' } as const;

async function setup() {
  const hash = await hashPassword('password-lama-1');
  const users: FakeUser[] = [
    { viewer: admin, name: 'Admin', email: 'admin@x.test', passwordHash: hash },
    { viewer: recA, name: 'Rec A', email: 'a@x.test', passwordHash: hash },
  ];
  const { deps, log } = inMemoryDeps({ users, ids: IDS });
  return { users: createServices(deps, { source: 'ui' }).access.users, log, list: users };
}

describe('UsersService', () => {
  it('hanya users:manage yang boleh melihat & membuat pengguna', async () => {
    const { users } = await setup();
    await assert.rejects(users.list(recA), PermissionDeniedError);
    await assert.rejects(
      users.create(recA, { name: 'X', email: 'x@x.test', role: 'admin' }),
      PermissionDeniedError,
    );
    assert.equal((await users.list(admin)).length, 2);
  });

  it('create: email dinormalisasi, email ganda → Conflict, password opsional', async () => {
    const { users } = await setup();
    await users.create(admin, { name: 'Sari', email: 'Sari@X.test ', role: 'recruiter' });
    const sari = (await users.list(admin)).find((u) => u.email === 'sari@x.test');
    assert.equal(sari?.hasPassword, false);
    await assert.rejects(
      users.create(admin, { name: 'Sari 2', email: 'sari@x.test', role: 'recruiter' }),
      ConflictError,
    );
    await assert.rejects(
      users.create(admin, { name: 'Y', email: 'bukan-email', role: 'recruiter' }),
      ValidationError,
    );
    await assert.rejects(
      users.create(admin, { name: 'Y', email: 'y@x.test', role: 'recruiter', password: 'pendek' }),
      ValidationError,
    );
  });

  it('admin terakhir tidak bisa diturunkan', async () => {
    const { users } = await setup();
    await assert.rejects(users.update(admin, IDS.admin, { role: 'recruiter' }), ConflictError);
    await users.update(admin, IDS.recA, { role: 'admin' });
    await users.update(admin, IDS.admin, { role: 'recruiter' });
  });

  it('ganti password sendiri butuh password lama yang benar', async () => {
    const { users, log } = await setup();
    await assert.rejects(
      users.changeOwnPassword(recA, { current: 'salah', next: 'password-baru-12' }),
      ValidationError,
    );
    await users.changeOwnPassword(recA, { current: 'password-lama-1', next: 'password-baru-12' });
    assert.equal(log.audits.at(-1)?.action, 'user:change-own-password');
  });

  it('admin mengedit nama & email pengguna; email milik orang lain → Conflict', async () => {
    const { users } = await setup();
    await users.update(admin, IDS.recA, { name: ' Rina A ', email: 'RINA@x.test' });
    const a = (await users.list(admin)).find((u) => u.id === IDS.recA);
    assert.deepEqual([a?.name, a?.email], ['Rina A', 'rina@x.test']);
    await assert.rejects(users.update(admin, IDS.recA, { email: 'admin@x.test' }), ConflictError);
    await assert.rejects(users.update(admin, IDS.recA, { name: '  ' }), ValidationError);
    await assert.rejects(users.update(recA, IDS.recA, { name: 'X' }), PermissionDeniedError);
  });

  it('profil sendiri: ganti nama bebas, ganti email wajib password saat ini', async () => {
    const { users } = await setup();
    await users.updateOwnProfile(recA, { name: 'Rec A Baru' });
    await assert.rejects(users.updateOwnProfile(recA, { email: 'baru@x.test' }), ValidationError);
    await assert.rejects(
      users.updateOwnProfile(recA, { email: 'baru@x.test', currentPassword: 'salah' }),
      ValidationError,
    );
    await users.updateOwnProfile(recA, {
      email: 'baru@x.test',
      currentPassword: 'password-lama-1',
    });
    const me = (await users.list(admin)).find((u) => u.id === IDS.recA);
    assert.deepEqual([me?.name, me?.email], ['Rec A Baru', 'baru@x.test']);
    // Email sama (hanya beda kapital) tidak butuh password.
    await users.updateOwnProfile(recA, { email: 'BARU@x.test' });
  });
});
