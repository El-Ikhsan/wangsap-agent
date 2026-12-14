import type { Logger } from '@recap/config';
import { type ConversationStore, looksLikeQuestion } from '@recap/core';
import type { AgentReplyJob } from '@recap/services';

/**
 * "Aktifkan AI & balas pesan terakhir" dari Admin UI: permintaan dicatat di DB oleh admin-api,
 * diambil di sini lalu diserahkan ke antrean asisten seperti pesan masuk biasa.
 */
export function agentReplyRequestHandler(deps: {
  conversations: Pick<ConversationStore, 'claimAgentReplyRequests'>;
  scheduleAgent: (job: AgentReplyJob) => Promise<void>;
  log: Logger;
}) {
  return async () => {
    const requests = await deps.conversations.claimAgentReplyRequests(20);
    for (const r of requests) {
      await deps.scheduleAgent({
        conversationId: r.conversationId,
        botId: r.botId,
        messageId: r.messageId,
        isQuestion: r.text ? looksLikeQuestion(r.text) : false,
        requestedByRecruiter: true,
      });
      deps.log.info({ conversationId: r.conversationId }, 'AI diminta membalas pesan terakhir');
    }
  };
}
