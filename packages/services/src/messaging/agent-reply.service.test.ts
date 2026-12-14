import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type AgentContext,
  type AgentConversation,
  type AgentDecision,
  DEFAULT_AGENT_PROFILE,
  EMPTY_POSITION_DETAILS,
  type OutboxEntry,
  type Position,
  type ReplyTemplate,
  SETTINGS,
} from '@recap/core';
import { AgentReplyService } from './agent-reply.service';

// Rabu 2 Des 2026 10:00 WIB (jam kerja) dan 21:00 WIB (di luar jam kerja).
const WORK = new Date('2026-12-02T03:00:00Z');
const NIGHT = new Date('2026-12-02T14:00:00Z');

function setup(o: {
  enabled?: boolean;
  style?: string;
  llm?: boolean;
  now?: Date;
  latest?: string;
  paused?: boolean;
  answered?: boolean;
  templates?: ReplyTemplate[];
  respond?: (ctx: AgentContext) => Promise<AgentDecision>;
  history?: AgentConversation['history'];
  pendingEscalation?: AgentConversation['pendingEscalation'];
  positions?: Position[];
  noInvitation?: boolean;
  invitationNeedsReview?: boolean;
}) {
  const sent: OutboxEntry[] = [];
  const reads: OutboxEntry[] = [];
  const escalations: string[] = [];
  const offHoursFlags: boolean[] = [];
  let pending = false;
  const seen: AgentContext[] = [];
  const conv: AgentConversation = {
    conversationId: 'c1',
    botId: 'b1',
    candidateName: 'Rina',
    history: o.history ?? [{ from: 'candidate', text: 'lokasinya dimana kak?', at: WORK }],
    invitation: o.noInvitation
      ? null
      : {
          positionCode: 'A',
          positionTitle: 'Admin Gudang',
          startsAt: new Date('2026-12-03T02:00:00Z'),
          location: 'Jl. Contoh 1',
          rsvpStatus: 'confirmed',
          needsReview: o.invitationNeedsReview ?? false,
        },
    pendingEscalation: o.pendingEscalation ?? null,
  };
  const svc = new AgentReplyService({
    conversations: {
      escalate: async (_id, reason, opts) => {
        escalations.push(reason);
        offHoursFlags.push(opts?.offHours ?? false);
        const already = pending;
        pending = true;
        return { alreadyPending: already };
      },
      agentPausedSince: async () => (o.paused ? new Date(WORK.getTime() - 3_600_000) : null),
      templatesFor: async () =>
        o.templates ?? [
          { key: 'Lokasi', keywords: ['lokasi'], body: 'Di {{slot.location}} ya Kak' },
        ],
      latestInboundId: async () => o.latest ?? 'm1',
      recruiterRepliedAfter: async () => o.answered ?? false,
      agentConversation: async () => conv,
    },
    outbox: {
      enqueue: async (e) => {
        (e.kind === 'read' ? reads : sent).push(e);
      },
    },
    positions: { listPositions: async () => o.positions ?? [] },
    settings: {
      get: async <T>(key: string, fallback: T) => {
        if (key === SETTINGS.agentProfile.key)
          return {
            ...DEFAULT_AGENT_PROFILE,
            enabled: o.enabled ?? true,
            ...(o.style ? { style: o.style } : {}),
          } as T;
        if (key === SETTINGS.llmEnabled.key) return (o.llm ?? false) as T;
        return fallback;
      },
    },
    responder: o.respond
      ? {
          name: 'fake-llm',
          model: 'fake',
          respond: async (ctx) => {
            seen.push(ctx);
            return o.respond!(ctx);
          },
        }
      : null,
    clock: { now: () => o.now ?? WORK },
    log: { info: () => {}, warn: () => {} },
    random: () => 0,
  });
  const job = { conversationId: 'c1', botId: 'b1', messageId: 'm1', isQuestion: true };
  return { svc, job, sent, reads, escalations, offHoursFlags, seen };
}

const position = (code: string, salary: string | null, isOpen = true): Position => ({
  code,
  title: `Posisi ${code}`,
  isOpen,
  details: { ...EMPTY_POSITION_DETAILS, salary },
});

const FAQ_GAJI: ReplyTemplate = { key: 'gaji', keywords: ['gaji'], body: 'Rp1' };
const FAQ_BERKAS: ReplyTemplate = { key: 'berkas', keywords: ['cv'], body: 'CV + KTP' };

describe('AgentReplyService — lowongan vs FAQ', () => {
  const llm = async () => ({ action: 'none' }) as const;

  it('ada undangan → hanya lowongan posisi kandidat; FAQ bertopik lowongan disisihkan', async () => {
    const { svc, job, seen } = setup({
      llm: true,
      respond: llm,
      templates: [FAQ_GAJI, FAQ_BERKAS],
      positions: [position('A', 'Rp185.000/hari'), position('B', null)],
    });
    await svc.handle(job);
    assert.deepEqual(
      seen[0]?.positions.map((p) => p.code),
      ['A'],
    );
    assert.deepEqual(
      seen[0]?.faq.map((f) => f.key),
      ['berkas'],
    );
  });

  it('belum ada undangan → semua lowongan, yang dibuka lebih dulu', async () => {
    const { svc, job, seen } = setup({
      llm: true,
      respond: llm,
      noInvitation: true,
      positions: [position('A', null, false), position('B', null)],
    });
    await svc.handle(job);
    assert.deepEqual(
      seen[0]?.positions.map((p) => `${p.code}:${p.isOpen}`),
      ['B:true', 'A:false'],
    );
  });

  it('belum ada data lowongan sama sekali → FAQ gaji tetap dipakai', async () => {
    const { svc, job, seen } = setup({ llm: true, respond: llm, templates: [FAQ_GAJI] });
    await svc.handle(job);
    assert.deepEqual(seen[0]?.positions, []);
    assert.deepEqual(
      seen[0]?.faq.map((f) => f.key),
      ['gaji'],
    );
  });
});

describe('AgentReplyService', () => {
  it('tanpa LLM: kata kunci FAQ → balasan berisi data jadwal, dengan jeda manusiawi', async () => {
    const { svc, job, sent } = setup({});
    assert.deepEqual(await svc.handle(job), { kind: 'replied', by: 'rules' });
    assert.equal(sent[0]?.body, 'Di Jl. Contoh 1 ya'); // gaya bahasa tanpa panggilan → "Kak" dibuang
    assert.equal(sent[0]?.kind, 'agent');
    const delay = (sent[0]?.notBefore?.getTime() ?? 0) - WORK.getTime();
    assert.ok(delay >= 10_000 && delay <= 60_000);
  });

  it('chat dibuka (read receipt) dulu, balasan minimal 5 detik sesudahnya', async () => {
    const { svc, job, sent, reads } = setup({});
    await svc.handle(job);
    assert.equal(reads.length, 1);
    assert.equal(reads[0]?.idempotencyKey, 'read:m1');
    const readAt = reads[0]?.notBefore?.getTime() ?? 0;
    assert.ok(readAt - WORK.getTime() >= 3_000);
    assert.ok((sent[0]?.notBefore?.getTime() ?? 0) >= readAt + 5_000);
  });

  it('pertanyaan di luar FAQ malam hari → eskalasi + pesan tunggu "besok", hanya sekali', async () => {
    const { svc, job, sent, escalations, offHoursFlags } = setup({ now: NIGHT, templates: [] });
    assert.deepEqual(await svc.handle(job), {
      kind: 'escalated',
      holdingSent: true,
      by: 'rules',
    });
    assert.match(sent[0]?.body ?? '', /di luar jam kerja, besok/);
    // Pertanyaan berikutnya sebelum recruiter menangani → tidak ada pesan tunggu kedua.
    assert.deepEqual(await svc.handle({ ...job, messageId: 'm1' }), {
      kind: 'escalated',
      holdingSent: false,
      by: 'rules',
    });
    assert.equal(sent.length, 1);
    assert.equal(escalations.length, 2);
    assert.deepEqual(offHoursFlags, [true, true], 'review ditandai "di luar jam kerja"');
  });

  it('pertanyaan di luar FAQ jam kerja → diam: tanpa pesan tunggu, chat tidak dibuka, ditandai review', async () => {
    const { svc, job, sent, reads, escalations, offHoursFlags } = setup({ templates: [] });
    assert.deepEqual(await svc.handle(job), {
      kind: 'escalated',
      holdingSent: false,
      by: 'rules',
    });
    assert.equal(sent.length, 0);
    assert.equal(reads.length, 0, 'tetap belum dibaca di HP recruiter');
    assert.equal(escalations.length, 1);
    assert.deepEqual(offHoursFlags, [false]);
  });

  it('pesan bukan pertanyaan tanpa LLM → diam', async () => {
    const { svc, job, sent, reads } = setup({ templates: [] });
    assert.equal((await svc.handle({ ...job, isQuestion: false })).kind, 'none');
    assert.equal(sent.length, 0);
    assert.equal(reads.length, 1, 'tetap dibaca seperti orang');
  });

  it('AI nonaktif di chat ini → diam total, pertanyaan tetap ditandai review', async () => {
    const { svc, job, sent, reads, escalations, seen } = setup({
      paused: true,
      llm: true,
      respond: async () => ({ action: 'reply', text: 'Bawa CV ya' }),
    });
    assert.deepEqual(await svc.handle(job), { kind: 'paused' });
    assert.equal(sent.length, 0);
    assert.equal(reads.length, 0, 'recruiter yang membuka chat');
    assert.equal(seen.length, 0, 'LLM tidak dipanggil');
    assert.equal(escalations.length, 1);
  });

  it('AI nonaktif sudah lewat N jam → aktif lagi otomatis', async () => {
    const { svc, job, sent } = setup({
      paused: true,
      now: new Date(WORK.getTime() + 6 * 3_600_000),
    });
    assert.notEqual((await svc.handle(job)).kind, 'paused');
    assert.equal(sent.length, 1);
  });

  it('AI nonaktif + bukan pertanyaan → diam tanpa review', async () => {
    const { svc, job, escalations } = setup({ paused: true });
    assert.deepEqual(await svc.handle({ ...job, isQuestion: false }), { kind: 'paused' });
    assert.equal(escalations.length, 0);
  });

  it('sudah dibalas recruiter (mis. dari HP saat service mati) → diam tanpa review', async () => {
    const { svc, job, sent, reads, escalations, seen } = setup({
      answered: true,
      paused: true,
      llm: true,
      respond: async () => ({ action: 'escalate', summary: 'x' }),
    });
    assert.deepEqual(await svc.handle(job), { kind: 'answered' });
    assert.equal(sent.length, 0);
    assert.equal(reads.length, 0);
    assert.equal(escalations.length, 0);
    assert.equal(seen.length, 0, 'LLM tidak dipanggil');
  });

  it('ada pesan masuk yang lebih baru → job ini dilewati', async () => {
    const { svc, job, sent } = setup({ latest: 'm2' });
    assert.equal((await svc.handle(job)).kind, 'superseded');
    assert.equal(sent.length, 0);
  });

  it('asisten dimatikan → tidak membalas, pertanyaan tetap dicatat untuk recruiter', async () => {
    const { svc, job, sent, escalations } = setup({ enabled: false });
    assert.equal((await svc.handle(job)).kind, 'disabled');
    assert.equal(sent.length, 0);
    assert.equal(escalations.length, 1);
  });

  it('LLM menerima riwayat, nama, FAQ yang sudah terisi, dan jam kerja; balasannya dikirim', async () => {
    const { svc, job, sent, seen } = setup({
      llm: true,
      respond: async () => ({ action: 'reply', text: '**Siap** Kak Rina' }),
    });
    assert.deepEqual(await svc.handle(job), { kind: 'replied', by: 'fake-llm' });
    assert.equal(sent[0]?.body, '*Siap* Rina');
    assert.equal(seen[0]?.candidateName, 'Rina');
    assert.equal(seen[0]?.workingTime, true);
    assert.equal(seen[0]?.faq[0]?.answer, 'Di Jl. Contoh 1 ya Kak');
    assert.equal(seen[0]?.holdingReference, DEFAULT_AGENT_PROFILE.holdingInHours);
  });

  it('gaya bahasa meminta panggilan "Kak" → panggilan dipertahankan', async () => {
    const { svc, job, sent } = setup({
      llm: true,
      style: 'Santai, panggil kandidat "Kak"',
      respond: async () => ({ action: 'reply', text: 'Siap Kak Rina' }),
    });
    await svc.handle(job);
    assert.equal(sent[0]?.body, 'Siap Kak Rina');
  });

  it('LLM membalas hanya stiker/emoji → tidak dikirim, tidak dieskalasi', async () => {
    for (const text of ['[mengirim stiker]', '👍🙏']) {
      const { svc, job, sent, escalations } = setup({
        llm: true,
        respond: async () => ({ action: 'reply', text }),
      });
      assert.deepEqual(await svc.handle(job), { kind: 'none', by: 'fake-llm' });
      assert.equal(sent.length, 0);
      assert.equal(escalations.length, 0);
    }
  });

  it('LLM gagal → kembali ke aturan kata kunci', async () => {
    const { svc, job, sent } = setup({
      llm: true,
      respond: async () => {
        throw new Error('timeout');
      },
    });
    assert.deepEqual(await svc.handle(job), { kind: 'replied', by: 'rules' });
    assert.equal(sent.length, 1);
  });

  it('LLM meminta eskalasi di jam kerja → hanya ringkasan untuk recruiter, kandidat tidak dibalas', async () => {
    const { svc, job, sent, reads, escalations } = setup({
      llm: true,
      respond: async () => ({
        action: 'escalate',
        summary: 'Kandidat minta ganti jadwal ke Jumat',
        holdingText: 'Saya cek dulu ya',
      }),
    });
    await svc.handle(job);
    assert.deepEqual(escalations, ['Kandidat minta ganti jadwal ke Jumat']);
    assert.equal(sent.length, 0);
    assert.equal(reads.length, 0);
  });

  it('LLM meminta eskalasi malam hari tanpa teks → pesan "di luar jam kerja" dari profil', async () => {
    const { svc, job, sent } = setup({
      llm: true,
      now: NIGHT,
      respond: async () => ({ action: 'escalate', summary: 'ganti jadwal' }),
    });
    await svc.handle(job);
    assert.match(sent[0]?.body ?? '', /di luar jam kerja/);
  });

  it('malam hari: LLM menulis ulang pesan tunggu → versi LLM dikirim (placeholder rusak → teks profil)', async () => {
    const a = setup({
      llm: true,
      now: NIGHT,
      respond: async () => ({
        action: 'escalate',
        summary: 'tanya gaji',
        holdingText: 'Sebentar ya Kak, saya tanyakan dulu ke tim lalu saya kabari.',
      }),
    });
    await a.svc.handle(a.job);
    assert.equal(a.sent[0]?.body, 'Sebentar ya, saya tanyakan dulu ke tim lalu saya kabari.');

    const b = setup({
      llm: true,
      now: NIGHT,
      respond: async () => ({
        action: 'escalate',
        summary: 'tanya gaji',
        holdingText: 'Saya kabari {{hari_kerja_berikutnya}}',
      }),
    });
    await b.svc.handle(b.job);
    assert.match(b.sent[0]?.body ?? '', /di luar jam kerja/);
  });

  it('malam hari: pemberitahuan luar jam kerja sudah dikirim bersama pertanyaan lanjutan → tidak dikirim lagi', async () => {
    const asked = new Date(NIGHT.getTime() - 10 * 60_000);
    const { svc, job, sent, escalations, offHoursFlags } = setup({
      llm: true,
      now: NIGHT,
      history: [
        { from: 'candidate', text: 'ganti jadwal kak?', at: new Date(asked.getTime() - 60_000) },
        {
          from: 'assistant',
          text: 'Mau diganti ke hari dan jam berapa? Saat ini sudah di luar jam kerja, besok kami proses ya.',
          at: asked,
        },
        { from: 'candidate', text: 'kamis jam 10, besok kerja', at: NIGHT },
      ],
      respond: async () => ({
        action: 'escalate',
        summary: 'minta ganti jadwal ke Kamis 10.00, alasan: bekerja',
        holdingText: 'Terima kasih, sudah di luar jam kerja, besok kami kabari.',
      }),
    });
    await svc.handle(job);
    assert.deepEqual(escalations, ['minta ganti jadwal ke Kamis 10.00, alasan: bekerja']);
    assert.deepEqual(offHoursFlags, [true]);
    assert.equal(sent.length, 0);
  });

  it('malam hari, eskalasi masih menunggu + kandidat menagih → LLM tetap mengirim kalimat menenangkan', async () => {
    const since = new Date('2026-12-02T02:00:00Z');
    const { svc, job, sent, seen } = setup({
      llm: true,
      now: NIGHT,
      pendingEscalation: { since, reason: 'tanya nama PT', offHours: true },
      respond: async () => ({
        action: 'escalate',
        summary: 'menagih jawaban',
        holdingText: 'Masih saya cek ya Kak, sebentar lagi saya kabari.',
      }),
    });
    // Eskalasi pertama (pending=false di fake) lalu yang kedua (pending=true): keduanya dibalas.
    await svc.handle(job);
    const second = await svc.handle(job);
    assert.equal(second.kind === 'escalated' && second.holdingSent, true);
    assert.equal(sent.length, 2);
    assert.deepEqual(seen[0]?.pendingEscalation, {
      since,
      reason: 'tanya nama PT',
      offHours: true,
    });
  });
});

describe('AgentReplyService — chat yang masih direview', () => {
  const thanks = async () =>
    ({ action: 'reply', text: 'Baik, terima kasih atas konfirmasinya.' }) as const;

  it('klasifikasi menandai review (meralat penolakan) → tidak membalas, diteruskan', async () => {
    const { svc, job, sent, reads, escalations } = setup({ llm: true, respond: thanks });
    const out = await svc.handle({ ...job, needsReview: true });
    assert.equal(out.kind, 'escalated');
    assert.deepEqual(sent, []);
    assert.deepEqual(reads, []); // jam kerja: chat tidak dibuka
    assert.deepEqual(escalations, ['perubahan kehadiran perlu dicek recruiter']);
  });

  it('undangan masih ditandai review → tidak membalas', async () => {
    const { svc, job, sent } = setup({ llm: true, respond: thanks, invitationNeedsReview: true });
    assert.equal((await svc.handle(job)).kind, 'escalated');
    assert.deepEqual(sent, []);
  });

  it('eskalasi belum dijawab recruiter → tidak membalas pertanyaan baru', async () => {
    const { svc, job, sent, escalations } = setup({
      llm: true,
      respond: async () => ({ action: 'reply', text: 'Lokasinya di Jl. Contoh 1 ya' }),
      pendingEscalation: { since: WORK, reason: 'tanya gaji', offHours: false },
    });
    assert.equal((await svc.handle(job)).kind, 'escalated');
    assert.deepEqual(sent, []);
    assert.deepEqual(escalations, ['kandidat menunggu — chat masih direview']);
  });

  it('recruiter sendiri meminta AI membalas → tetap membalas', async () => {
    const { svc, job, sent } = setup({ llm: true, respond: thanks, invitationNeedsReview: true });
    assert.equal((await svc.handle({ ...job, requestedByRecruiter: true })).kind, 'replied');
    assert.equal(sent.length, 1);
  });
});
