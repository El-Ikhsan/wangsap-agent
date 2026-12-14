import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  humanReplyDelayMs,
  looksLikeQuestion,
  sanitizeAgentText,
  styleHasAddressTerm,
} from './agent-reply.rules';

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

describe('guardrail balasan asisten', () => {
  it('membuang penanda stiker/lampiran; isi hanya emoji/stiker → tidak dikirim', () => {
    assert.equal(sanitizeAgentText('Sama-sama 🙏 [stiker]'), 'Sama-sama 🙏');
    assert.equal(sanitizeAgentText('[mengirim stiker]'), null);
    assert.equal(sanitizeAgentText('(stiker jempol)'), null);
    assert.equal(sanitizeAgentText('👍🙏'), null);
  });

  it('tanpa panggilan di gaya bahasa → "Kak" dibuang', () => {
    const style = 'Sopan, to the point; kalimat pendek.';
    assert.equal(
      sanitizeAgentText('Baik Kak, lokasinya di Jl. Contoh 1 ya Kak 🙏', style),
      'Baik, lokasinya di Jl. Contoh 1 ya 🙏',
    );
    assert.equal(sanitizeAgentText('Kak, interviewnya jam 9.', style), 'Interviewnya jam 9.');
    assert.equal(sanitizeAgentText('Terima kasih, Kak.', style), 'Terima kasih.');
    assert.equal(sanitizeAgentText('Sampai bertemu besok, Kakak!', style), 'Sampai bertemu besok!');
    // Kata yang mengandung "kak" tidak tersentuh.
    assert.equal(sanitizeAgentText('Kakinya sudah sembuh?', style), 'Kakinya sudah sembuh?');
  });

  it('gaya bahasa menyebut panggilan → "Kak" dipertahankan', () => {
    assert.equal(styleHasAddressTerm('santai, panggil kandidat "Kak"'), true);
    assert.equal(styleHasAddressTerm('Sopan, sapa dengan Mas/Mbak'), true);
    assert.equal(styleHasAddressTerm('Sopan, to the point'), false);
    assert.equal(sanitizeAgentText('Baik Kak, siap.', 'panggil Kak'), 'Baik Kak, siap.');
  });
});
