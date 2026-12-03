import { DEFAULT_AGENT_PROFILE } from '../messaging';

/** Kunci pengaturan runtime (tabel app_settings), bisa diubah dari UI tanpa deploy. */
export const SETTINGS = {
  llmEnabled: { key: 'llm.enabled', fallback: false },
  mlEnabled: { key: 'ml.enabled', fallback: false },
  minConfidence: { key: 'classifier.min_confidence', fallback: 0.9 },
  /** Tahan auto-reply jika recruiter membalas manual dalam N menit terakhir. */
  humanHoldMinutes: { key: 'reply.human_hold_minutes', fallback: 30 },
  /** Profil asisten (objek, lihat AgentProfile). Diatur di halaman Asisten, bukan Pengaturan. */
  agentProfile: { key: 'agent.profile', fallback: DEFAULT_AGENT_PROFILE },
} as const;
