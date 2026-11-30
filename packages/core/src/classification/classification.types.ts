export const INTENTS = ['confirm', 'decline', 'reschedule', 'question', 'other'] as const;
export type Intent = (typeof INTENTS)[number];

export interface InvitationContext {
  positionCode: string;
  startsAt: Date;
  location?: string | null;
}

export interface ClassificationInput {
  /** Isi pesan kandidat. JANGAN sertakan nama/nomor — klasifier bisa saja API eksternal. */
  text: string;
  invitation?: InvitationContext;
}

export interface ClassificationResult {
  intent: Intent;
  /** 0..1 */
  confidence: number;
  /** true jika pesan juga memuat pertanyaan (mis. "siap kak, lokasinya di mana?") */
  hasQuestion: boolean;
  /** Nama implementasi yang memutuskan: 'rules' | 'onnx' | 'gemini' | ... */
  classifier: string;
  /** Versi model/prompt untuk audit. */
  model?: string;
  promptVersion?: string;
}
