import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { humanReplyDelayMs, looksLikeQuestion, sanitizeAgentText } from './agent-reply.rules';

describe('aturan balasan asisten', () => {
  it('mengenali pertanyaan', () => {
    assert.equal(looksLikeQuestion('lokasinya dimana kak'), true);
    assert.equal(looksLikeQuestion('Boleh bawa laptop'), true);
    assert.equal(looksLikeQuestion('ok?'), true);
    assert.equal(looksLikeQuestion('siap kak terima kasih'), false);
  });

  it('jeda 10–60 detik, makin panjang makin lama', () => {
    assert.equal(humanReplyDelayMs('ok', 0), 10_000);
    assert.equal(humanReplyDelayMs('x'.repeat(2000), 0.9), 60_000);
    assert.ok(humanReplyDelayMs('x'.repeat(120), 0) > humanReplyDelayMs('x'.repeat(30), 0));
  });

  it('merapikan markdown & menolak placeholder/teks kosong', () => {
    assert.equal(sanitizeAgentText('**Jl. Contoh**\n\n\n\nya Kak'), '*Jl. Contoh*\n\nya Kak');
    assert.equal(sanitizeAgentText('  '), null);
    assert.equal(sanitizeAgentText('Lokasi di {{slot.location}}'), null);
  });
});
