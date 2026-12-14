import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError } from '@google/genai';
import { type AgentContext, DEFAULT_AGENT_PROFILE, EMPTY_POSITION_DETAILS } from '@recap/core';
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
  positions: [
    {
      code: 'A',
      title: 'Admin Gudang',
      isOpen: true,
      details: { ...EMPTY_POSITION_DETAILS, salary: 'Rp185.000 per hari' },
    },
    { code: 'B', title: 'Kurir', isOpen: false, details: { ...EMPTY_POSITION_DETAILS } },
  ],
  holdingReference: 'Baik, saya cek dulu ya, besok saya kabari.',
  pendingEscalation: null,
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

  it('lampiran kandidat (CV) terlihat di riwayat beserta keterangannya', () => {
    const c = contextPrompt({
      ...ctx,
      history: [
        {
          from: 'candidate',
          text: 'Dengan ini saya lampirkan CV saya',
          at: new Date('2026-12-02T13:58:00Z'),
          attachment: { kind: 'document', fileName: 'Budi CV.pdf' },
        },
        {
          from: 'candidate',
          text: '',
          at: new Date('2026-12-02T13:59:00Z'),
          attachment: { kind: 'image', fileName: null },
        },
      ],
    });
    assert.match(
      c,
      /Kandidat \(.*\): \[mengirim dokumen "Budi CV\.pdf"\] Dengan ini saya lampirkan CV saya/,
    );
    assert.match(c, /Kandidat \(.*\): \[mengirim foto\]$/m);
    assert.match(systemPrompt(ctx), /Jangan meminta berkas yang sudah dikirim/);
  });

  it('LOWONGAN: isian dipakai, kolom kosong → diinformasikan saat interview, status ditutup', () => {
    const c = contextPrompt(ctx);
    assert.match(c, /\[A\] Admin Gudang — DIBUKA/);
    assert.match(c, /Gaji: Rp185\.000 per hari/);
    assert.match(c, /Penempatan: \(kosong — diinformasikan saat interview\)/);
    assert.match(c, /\[B\] Kurir — DITUTUP/);
    const s = systemPrompt(ctx);
    assert.match(s, /LOWONGAN adalah sumber yang benar, mengalahkan FAQ/);
    assert.match(s, /akan diinformasikan lebih lanjut saat interview/);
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
      pendingEscalation: {
        since: new Date('2026-12-02T13:00:00Z'),
        reason: 'tanya gaji',
        offHours: true,
      },
    });
    assert.match(waiting, /recruiter BELUM membalas/);
    assert.match(waiting, /tanya gaji/);
    assert.match(systemPrompt(ctx), /Perusahaan di PROFIL adalah perusahaan yang merekrut/);
  });

  it('guardrail: tanpa stiker; panggilan hanya bila disebut di gaya bahasa', () => {
    assert.match(systemPrompt(ctx), /Jangan pernah membalas dengan stiker/);
    assert.match(systemPrompt(ctx), /JANGAN memakai panggilan apa pun/);
    assert.doesNotMatch(contextPrompt({ ...ctx, candidateName: null }), /Kak/);
    const kak = systemPrompt({ ...ctx, profile: { ...ctx.profile, style: 'santai, panggil Kak' } });
    assert.match(kak, /pakai HANYA panggilan yang disebut/);
    assert.doesNotMatch(kak, /JANGAN memakai panggilan/);
  });

  it('tanya dulu sebelum meneruskan: ganti jadwal tanpa waktu & pertanyaan ambigu', () => {
    const s = systemPrompt(ctx);
    assert.match(s, /TANYA DULU SEBELUM MENERUSKAN/);
    assert.match(s, /ganti jadwal \(HANYA setelah hari\/jam penggantinya disebut/);
    assert.match(s, /tanyakan dulu loker mana yang dimaksud/);
    assert.match(s, /JANGAN PERNAH menyebut nama posisi, daerah, kota/);
    assert.match(s, /Paling banyak satu pertanyaan lanjutan per topik/);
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
