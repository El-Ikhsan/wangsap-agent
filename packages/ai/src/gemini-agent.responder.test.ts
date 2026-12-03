import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError } from '@google/genai';
import { type AgentContext, DEFAULT_AGENT_PROFILE } from '@recap/core';
import { contextPrompt, isTransient, systemPrompt } from './gemini-agent.responder';

const ctx: AgentContext = {
  profile: { ...DEFAULT_AGENT_PROFILE, senderName: 'Sari', company: 'PT Contoh' },
  now: new Date('2026-12-02T14:00:00Z'),
  workingTime: false,
  candidateName: 'Rina',
  history: [
    {
      from: 'assistant',
      text: 'Halo Rina, Anda diundang interview…',
      at: new Date('2026-12-01T03:00:00Z'),
    },
    {
      from: 'candidate',
      text: 'hadir kak, boleh bawa laptop?',
      at: new Date('2026-12-02T13:59:00Z'),
    },
  ],
  faq: [{ key: 'Lokasi', question: 'alamatnya?', answer: 'Jl. Contoh 1' }],
  invitation: {
    positionCode: 'A',
    positionTitle: 'Admin Gudang',
    startsAt: new Date('2026-12-03T02:00:00Z'),
    location: 'Jl. Contoh 1',
    rsvpStatus: 'confirmed',
    needsReview: false,
  },
  holdingReference: 'Baik, saya cek dulu ya, besok saya kabari.',
  pendingEscalation: null,
  recruiterActive: false,
};

describe('prompt asisten Gemini', () => {
  it('memuat identitas, aturan bot/AI, dan tidak memuat nomor telepon', () => {
    const s = systemPrompt(ctx);
    assert.match(s, /Anda adalah Sari, staf rekrutmen PT Contoh/);
    assert.match(s, /Jangan pernah mengaku manusia/);
    const c = contextPrompt(ctx);
    assert.match(c, /di luar jam kerja/);
    assert.match(c, /NAMA KANDIDAT: Rina/);
    assert.match(c, /Admin Gudang/);
    assert.match(c, /sudah konfirmasi hadir/);
    assert.match(c, /\[Lokasi\] \(contoh: "alamatnya\?"\): Jl\. Contoh 1/);
    assert.match(c, /Kandidat \(.*\): hadir kak, boleh bawa laptop\?/);
    assert.doesNotMatch(c, /\+62|08\d{8}/);
  });

  it('FAQ & pesan tunggu jadi acuan isi, bukan teks untuk disalin', () => {
    assert.match(systemPrompt(ctx), /ACUAN ISI, bukan teks untuk disalin/);
    assert.match(systemPrompt(ctx), /bervariasi/);
    assert.match(systemPrompt(ctx), /penempatan.*diinformasikan saat interview/);
    assert.match(
      contextPrompt(ctx),
      /ACUAN PESAN TUNGGU: Baik, saya cek dulu ya, besok saya kabari\./,
    );
  });

  it('nama perusahaan jadi fakta; status eskalasi yang menunggu ikut dikirim', () => {
    assert.match(contextPrompt(ctx), /Perusahaan: PT Contoh/);
    assert.match(contextPrompt(ctx), /STATUS: Tidak ada yang sedang menunggu recruiter/);
    const waiting = contextPrompt({
      ...ctx,
      pendingEscalation: { since: new Date('2026-12-02T13:00:00Z'), reason: 'tanya gaji' },
    });
    assert.match(waiting, /recruiter BELUM membalas/);
    assert.match(waiting, /tanya gaji/);
    assert.match(
      contextPrompt({ ...ctx, recruiterActive: true }),
      /Recruiter \(manusia\) sedang aktif/,
    );
    assert.match(systemPrompt(ctx), /kerjanya di PT apa/);
  });

  it('retry hanya untuk error sementara', () => {
    const timeout = new Error('aborted');
    timeout.name = 'AbortError';
    assert.equal(isTransient(timeout), true);
    assert.equal(isTransient(new ApiError({ message: 'sibuk', status: 503 })), true);
    assert.equal(isTransient(new ApiError({ message: 'kuota', status: 429 })), true);
    assert.equal(isTransient(new ApiError({ message: 'model salah', status: 404 })), false);
    assert.equal(isTransient(new SyntaxError('JSON rusak')), false);
  });
});
