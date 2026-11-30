import { GoogleGenAI } from '@google/genai';
import type { ClassificationInput, ClassificationResult, IntentClassifier } from '@recap/core';
import { INTENTS } from '@recap/core';
import { z } from 'zod';

const PROMPT_VERSION = 'intent-v1';

const ResponseSchema = z.object({
  intent: z.enum(INTENTS),
  confidence: z.number().min(0).max(1),
  has_question: z.boolean(),
});

/**
 * Klasifier LLM (opsional, saklar di app_settings 'llm.enabled').
 * Hanya isi pesan + konteks undangan yang dikirim — tanpa nama/nomor kandidat.
 * Gunakan project Google Cloud dengan billing aktif (tier berbayar).
 */
export class GeminiIntentClassifier implements IntentClassifier {
  readonly name = 'gemini';
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
    private readonly timeoutMs = 8_000,
  ) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async classify({ text, invitation }: ClassificationInput): Promise<ClassificationResult> {
    const context = invitation
      ? `Undangan interview posisi ${invitation.positionCode} pada ${invitation.startsAt.toISOString()}.`
      : 'Tidak ada konteks undangan.';

    const prompt = [
      'Klasifikasikan balasan WhatsApp kandidat terhadap undangan interview.',
      'intent: confirm (akan hadir), decline (tidak hadir/mundur), reschedule (minta jadwal lain),',
      'question (hanya bertanya), other (tidak relevan/tidak jelas).',
      'Jika ragu, beri confidence rendah. Jawab JSON saja.',
      context,
      `Balasan: """${text.slice(0, 1000)}"""`,
    ].join('\n');

    const res = await this.client.models.generateContent({
      model: this.model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0,
        abortSignal: AbortSignal.timeout(this.timeoutMs),
      },
    });

    // Output tidak valid → lempar error; ChainClassifier akan lanjut / needs_review.
    const parsed = ResponseSchema.parse(JSON.parse(res.text ?? ''));
    return {
      intent: parsed.intent,
      confidence: parsed.confidence,
      hasQuestion: parsed.has_question,
      classifier: this.name,
      model: this.model,
      promptVersion: PROMPT_VERSION,
    };
  }
}
