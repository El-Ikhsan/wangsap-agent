import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type AgentContext,
  type AgentConversation,
  type AgentDecision,
  DEFAULT_AGENT_PROFILE,
  type OutboxEntry,
  type ReplyTemplate,
  SETTINGS,
} from '@recap/core';
import { AgentReplyService } from './agent-reply.service';

// Rabu 2 Des 2026 10:00 WIB (jam kerja) dan 21:00 WIB (di luar jam kerja).
const WORK = new Date('2026-12-02T03:00:00Z');
const NIGHT = new Date('2026-12-02T14:00:00Z');

function setup(o: {
  enabled?: boolean;
  llm?: boolean;
  now?: Date;
  latest?: string;
  humanActive?: boolean;
  templates?: ReplyTemplate[];
  respond?: (ctx: AgentContext) => Promise<AgentDecision>;
  history?: AgentConversation['history'];
  pendingEscalation?: AgentConversation['pendingEscalation'];
}) {
  const sent: OutboxEntry[] = [];
  const reads: OutboxEntry[] = [];
  const escalations: string[] = [];
  let pending = false;
  const seen: AgentContext[] = [];
  const conv: AgentConversation = {
    conversationId: 'c1',
    botId: 'b1',
    candidateName: 'Rina',
    history: o.history ?? [{ from: 'candidate', text: 'lokasinya dimana kak?', at: WORK }],
    invitation: {
      positionCode: 'A',
      positionTitle: 'Admin Gudang',
      startsAt: new Date('2026-12-03T02:00:00Z'),
      location: 'Jl. Contoh 1',
      rsvpStatus: 'confirmed',
      needsReview: false,
    },
    pendingEscalation: o.pendingEscalation ?? null,
  };
  const svc = new AgentReplyService({
    conversations: {
      escalate: async (_id, reason) => {
        escalations.push(reason);
        const already = pending;
        pending = true;
        return { alreadyPending: already };
      },
      hasRecentHumanReply: async () => o.humanActive ?? false,
      templatesFor: async () =>
        o.templates ?? [
          { key: 'Lokasi', keywords: ['lokasi'], body: 'Di {{slot.location}} ya Kak' },
        ],
      latestInboundId: async () => o.latest ?? 'm1',
      agentConversation: async () => conv,
    },
    outbox: {
      enqueue: async (e) => {
        (e.kind === 'read' ? reads : sent).push(e);
      },
    },
    settings: {
      get: async <T>(key: string, fallback: T) => {
        if (key === SETTINGS.agentProfile.key)
          return { ...DEFAULT_AGENT_PROFILE, enabled: o.enabled ?? true } as T;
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
  return { svc, job, sent, reads, escalations, seen };
}

describe('AgentReplyService', () => {
  it('tanpa LLM: kata kunci FAQ → balasan berisi data jadwal, dengan jeda manusiawi', async () => {
    const { svc, job, sent } = setup({});
    assert.deepEqual(await svc.handle(job), { kind: 'replied', by: 'rules' });
    assert.equal(sent[0]?.body, 'Di Jl. Contoh 1 ya Kak');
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
    const { svc, job, sent, escalations } = setup({ now: NIGHT, templates: [] });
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
  });

  it('pesan bukan pertanyaan tanpa LLM → diam', async () => {
    const { svc, job, sent, reads } = setup({ templates: [] });
    assert.equal((await svc.handle({ ...job, isQuestion: false })).kind, 'none');
    assert.equal(sent.length, 0);
    assert.equal(reads.length, 1, 'tetap dibaca seperti orang');
  });

  it('recruiter baru membalas manual → asisten diam', async () => {
    const { svc, job, sent, reads } = setup({ humanActive: true });
    assert.equal((await svc.handle(job)).kind, 'human_active');
    assert.equal(sent.length, 0);
    assert.equal(reads.length, 0, 'recruiter yang membuka chat');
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
    assert.equal(sent[0]?.body, '*Siap* Kak Rina');
    assert.equal(seen[0]?.candidateName, 'Rina');
    assert.equal(seen[0]?.workingTime, true);
    assert.equal(seen[0]?.faq[0]?.answer, 'Di Jl. Contoh 1 ya Kak');
    assert.equal(seen[0]?.holdingReference, DEFAULT_AGENT_PROFILE.holdingInHours);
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

  it('LLM meminta eskalasi → ringkasan untuk recruiter + pesan tunggu jam kerja', async () => {
    const { svc, job, sent, escalations } = setup({
      llm: true,
      respond: async () => ({
        action: 'escalate',
        summary: 'Kandidat minta ganti jadwal ke Jumat',
      }),
    });
    await svc.handle(job);
    assert.deepEqual(escalations, ['Kandidat minta ganti jadwal ke Jumat']);
    assert.equal(sent[0]?.body, DEFAULT_AGENT_PROFILE.holdingInHours);
  });

  it('LLM menulis ulang pesan tunggu → versi LLM yang dikirim (placeholder rusak → teks profil)', async () => {
    const a = setup({
      llm: true,
      respond: async () => ({
        action: 'escalate',
        summary: 'tanya gaji',
        holdingText: 'Sebentar ya Kak, saya tanyakan dulu ke tim lalu saya kabari.',
      }),
    });
    await a.svc.handle(a.job);
    assert.equal(a.sent[0]?.body, 'Sebentar ya Kak, saya tanyakan dulu ke tim lalu saya kabari.');

    const b = setup({
      llm: true,
      respond: async () => ({
        action: 'escalate',
        summary: 'tanya gaji',
        holdingText: 'Saya kabari {{hari_kerja_berikutnya}}',
      }),
    });
    await b.svc.handle(b.job);
    assert.equal(b.sent[0]?.body, DEFAULT_AGENT_PROFILE.holdingInHours);
  });

  it('eskalasi masih menunggu + kandidat menagih → LLM tetap mengirim kalimat menenangkan', async () => {
    const since = new Date('2026-12-02T02:00:00Z');
    const { svc, job, sent, seen } = setup({
      llm: true,
      pendingEscalation: { since, reason: 'tanya nama PT' },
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
    assert.deepEqual(seen[0]?.pendingEscalation, { since, reason: 'tanya nama PT' });
  });

  it('recruiter aktif + LLM: pertanyaan FAQ tetap dijawab (dibuka dulu)', async () => {
    const { svc, job, sent, reads, seen } = setup({
      llm: true,
      humanActive: true,
      respond: async () => ({ action: 'reply', text: 'Bawa CV dan fotokopi KTP ya Kak' }),
    });
    assert.deepEqual(await svc.handle(job), { kind: 'replied', by: 'fake-llm' });
    assert.equal(seen[0]?.recruiterActive, true);
    assert.equal(sent.length, 1);
    assert.equal(reads.length, 1);
  });

  it('recruiter aktif + perlu recruiter → dicatat diam-diam, tanpa pesan tunggu & tanpa dibuka', async () => {
    const { svc, job, sent, reads, escalations } = setup({
      llm: true,
      humanActive: true,
      respond: async () => ({
        action: 'escalate',
        summary: 'tanya gaji',
        holdingText: 'Sebentar ya',
      }),
    });
    assert.deepEqual(await svc.handle(job), { kind: 'human_active' });
    assert.deepEqual(escalations, ['tanya gaji']);
    assert.equal(sent.length, 0);
    assert.equal(reads.length, 0);
  });

  it('recruiter aktif + LLM gagal → diam (tidak jatuh ke kata kunci)', async () => {
    const { svc, job, sent } = setup({
      llm: true,
      humanActive: true,
      respond: async () => {
        throw new Error('timeout');
      },
    });
    assert.deepEqual(await svc.handle(job), { kind: 'human_active' });
    assert.equal(sent.length, 0);
  });
});
