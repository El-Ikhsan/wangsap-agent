import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isValidPositionCode, positionCodeFromTitle } from './position.rules';

describe('positionCodeFromTitle', () => {
  it('judul → kode huruf besar dengan tanda hubung', () => {
    assert.equal(positionCodeFromTitle('Concierge / Bell Boy', []), 'CONCIERGE-BELL-BOY');
    assert.equal(
      positionCodeFromTitle('  Staff gudang (shift malam) ', []),
      'STAFF-GUDANG-SHIFT-M',
    );
    assert.equal(positionCodeFromTitle('Kasir Café', []), 'KASIR-CAFE');
  });

  it('judul tanpa huruf/angka → POSISI', () => {
    assert.equal(positionCodeFromTitle('—', []), 'POSISI');
  });

  it('kode bentrok → akhiran -2, -3, tetap ≤ 20 karakter', () => {
    assert.equal(positionCodeFromTitle('Bell Boy', ['BELL-BOY']), 'BELL-BOY-2');
    assert.equal(positionCodeFromTitle('Bell Boy', ['bell-boy', 'BELL-BOY-2']), 'BELL-BOY-3');
    const long = positionCodeFromTitle('Customer Service Representative', ['CUSTOMER-SERVICE-REP']);
    assert.equal(long, 'CUSTOMER-SERVICE-R-2');
    assert.ok(long.length <= 20);
  });

  it('hasilnya selalu kode yang valid', () => {
    for (const t of ['A', 'Admin Operasional', '123 Driver', 'x'.repeat(50), '-- Satpam --'])
      assert.ok(isValidPositionCode(positionCodeFromTitle(t, [])), t);
  });
});
