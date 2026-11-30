import type { Logger } from '@recap/config';
import type { MessageStore } from '@recap/core';
import type { AutoReplyService, InboundService } from '@recap/services';

export interface ClassifyJob {
  messageId: string;
  botId: string;
  contactId: string;
}

export function classifyMessageHandler(deps: {
  messages: Pick<MessageStore, 'getForClassification'>;
  attendance: InboundService;
  replies: AutoReplyService;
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

    const wantsReply =
      outcome.kind === 'route_to_reply' ||
      ((outcome.kind === 'updated' || outcome.kind === 'unchanged') && outcome.routeToReply);
    if (wantsReply) await deps.replies.handleQuestion(msg.conversationId, msg.body, job.botId);
  };
}
