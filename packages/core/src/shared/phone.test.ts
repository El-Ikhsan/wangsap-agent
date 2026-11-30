import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { maskPhone, normalizePhone, phoneFromJid } from './phone';

describe('normalizePhone', () => {
  it('format lokal dan internasional', () => {
    assert.equal(normalizePhone('0812-3456-7890'), '+6281234567890');
    assert.equal(normalizePhone('+62 812 3456 7890'), '+6281234567890');
    assert.equal(normalizePhone('6281234567890'), '+6281234567890');
    assert.equal(normalizePhone('81234567890'), '+6281234567890');
  });
  it('tidak valid → null', () => {
    assert.equal(normalizePhone('12'), null);
    assert.equal(normalizePhone('abc'), null);
  });
});

describe('phoneFromJid', () => {
  it('JID biasa dan dengan device suffix', () => {
    assert.equal(phoneFromJid('6281234567890@s.whatsapp.net'), '+6281234567890');
    assert.equal(phoneFromJid('6281234567890:12@s.whatsapp.net'), '+6281234567890');
  });
  it('LID tidak memuat nomor', () => {
    assert.equal(phoneFromJid('123456789012345@lid'), null);
  });
});

it('maskPhone', () => {
  assert.equal(maskPhone('+6281234567890'), '+62812****7890');
});
