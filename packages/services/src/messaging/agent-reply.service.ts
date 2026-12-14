import {
  type AgentContext,
  type AgentDecision,
  type AgentInvitationFacts,
  type AgentProfile,
  type AgentResponder,
  agentPauseState,
  type Clock,
  type ConversationStore,
  DEFAULT_AGENT_PROFILE,
  faqPositionTopic,
  formatJakarta,
  holdingMessage,
  humanReplyDelayMs,
  isTextlessReply,
  isWorkingTime,
  matchTemplate,
  normalizeText,
  type OutboxStore,
  offHoursNoticeGiven,
  type Position,
  parseAgentProfile,
  type ReplyTemplate,
  readDelayMs,
  renderTemplate,
  SETTINGS,
  type SettingsReader,
  type SlotStore,
  sanitizeAgentText,
  type Uuid,
} from '@recap/core';
import type { ServiceLogger } from '../shared';

/** Jumlah pesan terakhir yang dilihat asisten (ingatan per chat). */
const HISTORY_LIMIT = 50;

export interface AgentReplyJob {
  conversationId: Uuid;
  botId: Uuid;
  /** Pesan masuk yang memicu job; dilewati bila sudah ada pesan masuk yang lebih baru. */
  messageId: Uuid;
  /** Hasil klasifikasi/heuristik — dipakai jalur tanpa LLM. */
  isQuestion: boolean;
  /** Klasifikasi pesan ini menandai undangan perlu dicek recruiter (mis. meralat penolakan). */
  needsReview?: boolean;
  /** Recruiter sendiri meminta AI membalas ("Aktifkan & balas") — penjaga review dilewati. */
  requestedByRecruiter?: boolean;
}

export type AgentReplyOutcome =
  | { kind: 'disabled' }
  | { kind: 'superseded' }
  /** Recruiter sudah membalas sesudah pesan ini (mis. dari HP saat service mati). */
  | { kind: 'answered' }
  /** AI dinonaktifkan untuk chat ini (recruiter membalas manual / dimatikan dari dashboard). */
  | { kind: 'paused' }
  | { kind: 'replied'; by: string }
  | { kind: 'escalated'; holdingSent: boolean; by: string }
  | { kind: 'none'; by: string };

export interface AgentReplyDeps {
  conversations: Pick<
    ConversationStore,
    | 'escalate'
    | 'agentPausedSince'
    | 'templatesFor'
    | 'latestInboundId'
    | 'recruiterRepliedAfter'
    | 'agentConversation'
  >;
  outbox: Pick<OutboxStore, 'enqueue'>;
  /** Data lowongan (form posisi) — sumber kebenaran untuk gaji, syarat, penempatan, dll. */
  positions: Pick<SlotStore, 'listPositions'>;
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

/** Maks. lowongan yang dikirim ke asisten bila posisi kandidat belum diketahui. */
const MAX_POSITIONS_IN_PROMPT = 10;

/**
 * Lowongan yang relevan: posisi undangan kandidat bila ada (walau sudah ditutup); bila belum
 * ada undangan, lowongan yang dibuka (asisten menentukan posisi dari chat). Lowongan ditutup
 * tetap disertakan (ditandai) agar asisten bisa menjawab "sudah tidak dibuka".
 */
export function lowonganFor(invitation: AgentInvitationFacts | null, all: Position[]): Position[] {
  if (invitation) {
    const p = all.find((x) => x.code === invitation.positionCode);
    return p ? [p] : [];
  }
  return [...all]
    .sort((a, b) => Number(b.isOpen) - Number(a.isOpen))
    .slice(0, MAX_POSITIONS_IN_PROMPT);
}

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
 * ke recruiter (review), atau diam. Review di jam kerja tanpa balasan apa pun; di luar jam
 * kerja kandidat diberi tahu sudah di luar jam kerja.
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
    // Pesan tertunda (service mati) yang sudah dibalas recruiter dari HP/web: tidak perlu
    // dijawab maupun ditandai review — pesan terakhir di chat adalah balasan recruiter.
    if (await conversations.recruiterRepliedAfter(job.conversationId, job.messageId))
      return { kind: 'answered' };

    const profile = await this.profileFor(job.botId);

    if (!profile.enabled) {
      // Asisten mati: pertanyaan tetap dicatat untuk recruiter, tanpa membalas kandidat.
      if (job.isQuestion) await conversations.escalate(job.conversationId, 'pertanyaan kandidat');
      return { kind: 'disabled' };
    }

    // Pesan beruntun: hanya job untuk pesan terakhir yang menjawab (melihat semua pesan).
    if ((await conversations.latestInboundId(job.conversationId)) !== job.messageId)
      return { kind: 'superseded' };

    // AI nonaktif di chat ini (recruiter membalas manual dari web/HP, atau "Matikan AI") sampai
    // diaktifkan lagi / aktif otomatis sesudah N jam: diam total — tidak membalas, tidak membuka
    // chat — supaya tidak ada jawaban ganda. Pertanyaan tetap ditandai review untuk recruiter.
    const resumeHours = await settings.get(
      SETTINGS.agentAutoResumeHours.key,
      SETTINGS.agentAutoResumeHours.fallback,
      job.botId,
    );
    const pause = agentPauseState(
      await conversations.agentPausedSince(job.conversationId),
      resumeHours,
      clock.now(),
    );
    if (pause.paused) {
      if (job.isQuestion)
        await conversations.escalate(job.conversationId, 'AI nonaktif — kandidat menunggu balasan');
      return { kind: 'paused' };
    }
    const llmOn = await settings.get(
      SETTINGS.llmEnabled.key,
      SETTINGS.llmEnabled.fallback,
      job.botId,
    );
    const useLlm = llmOn && this.deps.responder !== null;

    const conv = await conversations.agentConversation(job.conversationId, HISTORY_LIMIT);
    if (!conv) return { kind: 'none', by: 'none' };

    const now = clock.now();
    const vars = slotVars(conv.invitation);
    const positions = lowonganFor(conv.invitation, await this.deps.positions.listPositions());
    // Ada data lowongan → form lowongan yang berlaku untuk topik lowongan (gaji, syarat, …);
    // FAQ bertopik sama disisihkan supaya asisten tidak melihat dua jawaban yang bisa berbeda.
    const templates = dedupeFaq(await conversations.templatesFor(job.botId)).filter(
      (t) => positions.length === 0 || faqPositionTopic(t) === null,
    );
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
        positions,
        holdingReference: holdingMessage(profile, now),
        pendingEscalation: conv.pendingEscalation,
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
    decision ??= this.ruleDecision(conv.history, templates, vars, job.isQuestion);

    // Chat masih perlu dicek recruiter (status kehadiran ditandai review, atau eskalasi belum
    // dijawab) → asisten TIDAK membalas; pesan ini ikut diteruskan ke recruiter.
    const rsvpReview = job.needsReview === true || conv.invitation?.needsReview === true;
    if (
      decision.action === 'reply' &&
      !job.requestedByRecruiter &&
      (rsvpReview || conv.pendingEscalation !== null)
    ) {
      decision = {
        action: 'escalate',
        summary: rsvpReview
          ? 'perubahan kehadiran perlu dicek recruiter'
          : 'kandidat menunggu — chat masih direview',
      };
    }

    // Seperti orang: chat "dibuka" dulu (centang biru), baru dibalas.
    const readAt = now.getTime() + readDelayMs(this.random());
    const openChat = () =>
      this.deps.outbox.enqueue({
        conversationId: job.conversationId,
        kind: 'read',
        body: '',
        idempotencyKey: `read:${job.messageId}`,
        notBefore: new Date(readAt),
      });
    const replyAt = (text: string) =>
      new Date(Math.max(now.getTime() + humanReplyDelayMs(text, this.random()), readAt + 5_000));

    if (decision.action === 'reply') {
      const text = sanitizeAgentText(decision.text, profile.style);
      if (text) {
        await openChat();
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
      // Isinya hanya emoji/stiker → anggap tidak perlu dibalas (asisten tidak membalas pakai stiker).
      if (isTextlessReply(decision.text)) decision = { action: 'none' };
      else decision = { action: 'escalate', summary: 'balasan asisten tidak layak kirim' };
    }

    if (decision.action === 'escalate') {
      // Jam kerja: asisten DIAM — tidak ada "dicek dulu", chat tidak dibuka (tetap belum dibaca
      // di HP recruiter); cukup ditandai review "belum dibalas" untuk recruiter.
      // Di luar jam kerja: kandidat diberi tahu sudah di luar jam kerja + tetap ditandai review.
      const offHours = !isWorkingTime(profile, now);
      const { alreadyPending } = await conversations.escalate(
        job.conversationId,
        decision.summary.slice(0, 500),
        { offHours },
      );
      let text: string | null = null;
      if (offHours) {
        // LLM tahu eskalasi masih menunggu → kalimat bervariasi boleh dikirim lagi, supaya
        // kandidat yang bertanya ulang tidak didiamkan. Tanpa LLM: teks profil sekali saja.
        const llmText =
          llmDecided && decision.holdingText
            ? sanitizeAgentText(decision.holdingText, profile.style)
            : null;
        // Pemberitahuan "di luar jam kerja" sudah dikirim malam ini (bersama pertanyaan lanjutan)
        // → jangan dikirim lagi; kandidat yang menagih (alreadyPending) tetap boleh ditenangkan.
        text = alreadyPending
          ? llmText
          : offHoursNoticeGiven(profile, conv.history, now)
            ? null
            : (llmText ?? holdingMessage(profile, now));
      }
      if (text) {
        await openChat();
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
        {
          conversationId: job.conversationId,
          by,
          offHours,
          holdingSent: text !== null,
          alreadyPending,
        },
        'asisten meneruskan ke recruiter (review)',
      );
      return { kind: 'escalated', holdingSent: text !== null, by };
    }

    // Tidak perlu dibalas (ok, terima kasih, stiker): chat tetap dibuka seperti orang.
    await openChat();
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
