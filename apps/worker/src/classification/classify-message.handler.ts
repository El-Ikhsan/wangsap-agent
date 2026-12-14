import type { Logger } from '@recap/config';
import { looksLikeQuestion, type MessageStore } from '@recap/core';
import type { AgentReplyJob, InboundService } from '@recap/services';

export interface ClassifyJob {
  messageId: string;
  botId: string;
  contactId: string;
}

/**
 * Pesan masuk: catat RSVP (klasifikasi) lalu serahkan ke asisten.
 * Asisten dijalankan beberapa detik kemudian (antrean terpisah) agar pesan beruntun
 * kandidat dijawab sekaligus.
 */
export function classifyMessageHandler(deps: {
  messages: Pick<MessageStore, 'getForClassification'>;
  attendance: InboundService;
  scheduleAgent: (job: AgentReplyJob) => Promise<void>;
  log: Logger;
}) {
  return async (job: ClassifyJob) => {
    const msg = await deps.messages.getForClassification(job.messageId);
    if (!msg?.body) return;

    const outcome = await deps.attendance.handleInbound({
      messageId: msg.id,
      botId: job.botId,
      contactId: job.contactId,
      text: msg.body,
    });
    deps.log.info({ messageId: msg.id, outcome: outcome.kind }, 'pesan diklasifikasi');

    const isQuestion =
      outcome.kind === 'route_to_reply' ||
      ((outcome.kind === 'updated' || outcome.kind === 'unchanged') && outcome.routeToReply) ||
      (outcome.kind === 'no_active_invitation' && looksLikeQuestion(msg.body));

    await deps.scheduleAgent({
      conversationId: msg.conversationId,
      botId: job.botId,
      messageId: msg.id,
      isQuestion,
      ...(outcome.kind === 'needs_review' ? { needsReview: true } : {}),
    });
  };
}
