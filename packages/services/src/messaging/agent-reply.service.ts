import {
  type AgentContext,
  type AgentDecision,
  type AgentInvitationFacts,
  type AgentProfile,
  type AgentResponder,
  type Clock,
  type ConversationStore,
  DEFAULT_AGENT_PROFILE,
  formatJakarta,
  holdingMessage,
  humanReplyDelayMs,
  isWorkingTime,
  matchTemplate,
  normalizeText,
  type OutboxStore,
  parseAgentProfile,
  type ReplyTemplate,
  readDelayMs,
  renderTemplate,
  SETTINGS,
  type SettingsReader,
  sanitizeAgentText,
  type Uuid,
} from '@recap/core';
import type { ServiceLogger } from '../shared';

/** Jumlah pesan terakhir yang dilihat asisten. */
const HISTORY_LIMIT = 30;

export interface AgentReplyJob {
  conversationId: Uuid;
  botId: Uuid;
  /** Pesan masuk yang memicu job; dilewati bila sudah ada pesan masuk yang lebih baru. */
  messageId: Uuid;
  /** Hasil klasifikasi/heuristik — dipakai jalur tanpa LLM. */
  isQuestion: boolean;
}

export type AgentReplyOutcome =
  | { kind: 'disabled' }
  | { kind: 'superseded' }
  | { kind: 'human_active' }
  | { kind: 'replied'; by: string }
  | { kind: 'escalated'; holdingSent: boolean; by: string }
  | { kind: 'none'; by: string };

export interface AgentReplyDeps {
  conversations: Pick<
    ConversationStore,
    'escalate' | 'hasRecentHumanReply' | 'templatesFor' | 'latestInboundId' | 'agentConversation'
  >;
  outbox: Pick<OutboxStore, 'enqueue'>;
  settings: SettingsReader;
  /** null bila API key LLM tidak dikonfigurasi. */
  responder: AgentResponder | null;
  clock: Clock;
  log: ServiceLogger & { warn(obj: object, msg: string): void };
  /** Sumber acak untuk jeda balasan (disuntik agar tes deterministik). */
  random?: () => number;
}

/** Variabel template FAQ dari undangan terdekat. */
function slotVars(inv: AgentInvitationFacts | null): Record<string, string> | null {
  if (!inv) return null;
  return {
    'slot.location': inv.location ?? '-',
    'slot.position': inv.positionTitle ?? inv.positionCode,
    'slot.starts_at': formatJakarta(inv.startsAt),
  };
}

const hasPlaceholder = (s: string) => /\{\{\s*[\w.]+\s*\}\}/.test(s);

/** FAQ bot menimpa FAQ global dengan judul sama (urutan dari repository: bot dulu). */
function dedupeFaq(list: ReplyTemplate[]): ReplyTemplate[] {
  const seen = new Set<string>();
  return list.filter((t) => {
    const k = t.key.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Asisten WhatsApp: membaca seluruh konteks percakapan lalu memutuskan membalas, meneruskan
 * ke recruiter (dengan pesan tunggu yang manusiawi, sekali per eskalasi), atau diam.
 * Jawaban hanya boleh bersumber dari FAQ & data jadwal. Semua pesan keluar lewat outbox.
 */
export class AgentReplyService {
  private readonly random: () => number;

  constructor(private readonly deps: AgentReplyDeps) {
    this.random = deps.random ?? Math.random;
  }

  async profileFor(botId: Uuid): Promise<AgentProfile> {
    const raw = await this.deps.settings.get<unknown>(
      SETTINGS.agentProfile.key,
      SETTINGS.agentProfile.fallback,
      botId,
    );
    const p = parseAgentProfile(raw);
    return p.ok ? p.value : DEFAULT_AGENT_PROFILE;
  }

  async handle(job: AgentReplyJob): Promise<AgentReplyOutcome> {
    const { conversations, settings, clock } = this.deps;
    const profile = await this.profileFor(job.botId);

    if (!profile.enabled) {
      // Asisten mati: pertanyaan tetap dicatat untuk recruiter, tanpa membalas kandidat.
      if (job.isQuestion) await conversations.escalate(job.conversationId, 'pertanyaan kandidat');
      return { kind: 'disabled' };
    }

    // Pesan beruntun: hanya job untuk pesan terakhir yang menjawab (melihat semua pesan).
    if ((await conversations.latestInboundId(job.conversationId)) !== job.messageId)
      return { kind: 'superseded' };

    const holdMin = await settings.get(
      SETTINGS.humanHoldMinutes.key,
      SETTINGS.humanHoldMinutes.fallback,
      job.botId,
    );
    // Recruiter baru membalas manual: asisten hanya boleh menjawab yang pasti dari FAQ/jadwal
    // (lewat LLM), tanpa pesan tunggu, dan tidak membuka chat — recruiter yang menangani.
    const recruiterActive = await conversations.hasRecentHumanReply(job.conversationId, holdMin);
    const llmOn = await settings.get(
      SETTINGS.llmEnabled.key,
      SETTINGS.llmEnabled.fallback,
      job.botId,
    );
    const useLlm = llmOn && this.deps.responder !== null;
    if (recruiterActive && !useLlm) return { kind: 'human_active' };

    const conv = await conversations.agentConversation(job.conversationId, HISTORY_LIMIT);
    if (!conv) return { kind: 'none', by: 'none' };

    const now = clock.now();
    const vars = slotVars(conv.invitation);
    const templates = dedupeFaq(await conversations.templatesFor(job.botId));
    const faq = templates
      .filter((t) => vars || !hasPlaceholder(t.body))
      .map((t) => ({
        key: t.key,
        question: t.question ?? null,
        answer: vars ? renderTemplate(t.body, vars) : t.body,
      }));

    let decision: AgentDecision | null = null;
    let by = 'rules';
    if (useLlm && this.deps.responder) {
      const ctx: AgentContext = {
        profile,
        now,
        workingTime: isWorkingTime(profile, now),
        candidateName: conv.candidateName,
        history: conv.history,
        faq,
        invitation: conv.invitation,
        holdingReference: holdingMessage(profile, now),
        pendingEscalation: conv.pendingEscalation,
        recruiterActive,
      };
      try {
        decision = await this.deps.responder.respond(ctx);
        by = this.deps.responder.name;
      } catch (e) {
        this.deps.log.warn(
          { err: e, conversationId: job.conversationId },
          'asisten LLM gagal — memakai aturan kata kunci',
        );
      }
    }
    const llmDecided = decision !== null;
    if (recruiterActive) {
      // LLM gagal / tidak perlu dijawab → biarkan recruiter. Perlu recruiter → catat diam-diam.
      if (!decision || decision.action === 'none') return { kind: 'human_active' };
      if (decision.action === 'escalate') {
        await conversations.escalate(job.conversationId, decision.summary.slice(0, 500));
        return { kind: 'human_active' };
      }
    }
    decision ??= this.ruleDecision(conv.history, templates, vars, job.isQuestion);

    // Seperti orang: chat "dibuka" dulu (centang biru), baru dibalas.
    const readAt = now.getTime() + readDelayMs(this.random());
    await this.deps.outbox.enqueue({
      conversationId: job.conversationId,
      kind: 'read',
      body: '',
      idempotencyKey: `read:${job.messageId}`,
      notBefore: new Date(readAt),
    });
    const replyAt = (text: string) =>
      new Date(Math.max(now.getTime() + humanReplyDelayMs(text, this.random()), readAt + 5_000));

    if (decision.action === 'reply') {
      const text = sanitizeAgentText(decision.text);
      if (!text) decision = { action: 'escalate', summary: 'balasan asisten tidak layak kirim' };
      else {
        await this.deps.outbox.enqueue({
          conversationId: job.conversationId,
          kind: 'agent',
          body: text,
          idempotencyKey: `agent:${job.messageId}`,
          notBefore: replyAt(text),
        });
        this.deps.log.info({ conversationId: job.conversationId, by }, 'asisten membalas');
        return { kind: 'replied', by };
      }
    }

    if (decision.action === 'escalate') {
      const { alreadyPending } = await conversations.escalate(
        job.conversationId,
        decision.summary.slice(0, 500),
      );
      // LLM tahu eskalasi masih menunggu → kalimat menenangkan boleh dikirim lagi (bervariasi),
      // supaya kandidat yang bertanya ulang tidak didiamkan. Tanpa LLM: teks profil sekali saja.
      const llmText =
        llmDecided && decision.holdingText ? sanitizeAgentText(decision.holdingText) : null;
      const text = llmText ?? (alreadyPending ? null : holdingMessage(profile, now));
      if (text) {
        await this.deps.outbox.enqueue({
          conversationId: job.conversationId,
          kind: 'agent',
          templateKey: 'holding',
          body: text,
          idempotencyKey: `hold:${job.messageId}`,
          notBefore: replyAt(text),
        });
      }
      this.deps.log.info(
        { conversationId: job.conversationId, by, holdingSent: text !== null, alreadyPending },
        'asisten meneruskan ke recruiter',
      );
      return { kind: 'escalated', holdingSent: text !== null, by };
    }

    return { kind: 'none', by };
  }

  /** Jalur tanpa LLM: kata kunci FAQ; pertanyaan lain → recruiter; selain itu diam. */
  private ruleDecision(
    history: { from: string; text: string }[],
    templates: ReplyTemplate[],
    vars: Record<string, string> | null,
    isQuestion: boolean,
  ): AgentDecision {
    if (!isQuestion) return { action: 'none' };
    // Gabungkan pesan kandidat terakhir yang belum dibalas (pesan beruntun).
    const pending: string[] = [];
    for (let i = history.length - 1; i >= 0 && history[i]?.from === 'candidate'; i--)
      pending.unshift(history[i]?.text ?? '');
    const text = normalizeText(pending.join(' '));
    const tpl = matchTemplate(text, templates);
    if (tpl && (vars || !hasPlaceholder(tpl.body)))
      return { action: 'reply', text: vars ? renderTemplate(tpl.body, vars) : tpl.body };
    return { action: 'escalate', summary: 'pertanyaan kandidat belum ada di FAQ' };
  }
}
