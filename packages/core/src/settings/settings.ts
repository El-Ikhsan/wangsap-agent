/** Kunci pengaturan runtime (tabel app_settings), bisa diubah dari UI tanpa deploy. */
export const SETTINGS = {
  llmEnabled: { key: 'llm.enabled', fallback: false },
  mlEnabled: { key: 'ml.enabled', fallback: false },
  minConfidence: { key: 'classifier.min_confidence', fallback: 0.9 },
  autoReplyEnabled: { key: 'reply.auto_enabled', fallback: true },
  /** Tahan auto-reply jika recruiter membalas manual dalam N menit terakhir. */
  humanHoldMinutes: { key: 'reply.human_hold_minutes', fallback: 30 },
} as const;

export interface SettingsReader {
  get<T>(key: string, fallback: T, botId?: string): Promise<T>;
}
