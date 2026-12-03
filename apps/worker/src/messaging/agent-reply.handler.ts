import type { Logger } from '@recap/config';
import type { AgentReplyJob, AgentReplyService } from '@recap/services';

/** Job antrean asisten: satu pesan masuk → keputusan balas / teruskan / diam. */
export function agentReplyHandler(deps: { agent: AgentReplyService; log: Logger }) {
  return async (job: AgentReplyJob) => {
    const outcome = await deps.agent.handle(job);
    deps.log.info({ conversationId: job.conversationId, outcome }, 'asisten selesai');
  };
}
