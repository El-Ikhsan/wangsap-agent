import { DEFAULT_AGENT_PROFILE } from '../messaging';

/** Kunci pengaturan runtime (tabel app_settings), bisa diubah dari UI tanpa deploy. */
export const SETTINGS = {
  llmEnabled: { key: 'llm.enabled', fallback: false },
  mlEnabled: { key: 'ml.enabled', fallback: false },
  minConfidence: { key: 'classifier.min_confidence', fallback: 0.9 },
  /**
   * AI yang nonaktif di sebuah chat (recruiter membalas manual / Matikan AI) aktif lagi otomatis
   * sesudah N jam tanpa balasan manual. 0 = hanya lewat tombol "Aktifkan AI".
   */
  agentAutoResumeHours: { key: 'agent.auto_resume_hours', fallback: 6 },
  /** Profil asisten (objek, lihat AgentProfile). Diatur di halaman Asisten, bukan Pengaturan. */
  agentProfile: { key: 'agent.profile', fallback: DEFAULT_AGENT_PROFILE },
} as const;
