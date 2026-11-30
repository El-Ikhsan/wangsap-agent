import type { ClassificationInput, ClassificationResult } from './classification.types';

/** Port: semua klasifier (aturan, ML ringan, LLM) mengikuti kontrak ini. */
export interface IntentClassifier {
  readonly name: string;
  classify(input: ClassificationInput): Promise<ClassificationResult>;
}
