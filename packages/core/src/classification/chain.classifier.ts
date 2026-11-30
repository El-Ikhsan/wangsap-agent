import type { ClassificationInput, ClassificationResult } from './classification.types';
import type { IntentClassifier } from './classifier.port';

export interface ChainStep {
  classifier: IntentClassifier;
  /** Hasil dipakai jika confidence ≥ nilai ini. */
  minConfidence: number;
  /** Saklar runtime (mis. dibaca dari app_settings). Default: aktif. */
  isEnabled?: () => boolean | Promise<boolean>;
}

export interface ChainOutcome {
  /** null jika tidak ada langkah yang cukup yakin → needs_review. */
  decided: ClassificationResult | null;
  /** Semua hasil yang dicoba, untuk audit dan data latih. */
  attempts: ClassificationResult[];
  errors: { classifier: string; error: string }[];
}

/**
 * Menjalankan klasifier berurutan: aturan → ML ringan → LLM (jika ON).
 * Kegagalan satu langkah (timeout, API down) tidak menghentikan rantai.
 */
export class ChainClassifier {
  constructor(private readonly steps: ChainStep[]) {}

  async run(input: ClassificationInput): Promise<ChainOutcome> {
    const attempts: ClassificationResult[] = [];
    const errors: ChainOutcome['errors'] = [];

    for (const step of this.steps) {
      if (step.isEnabled && !(await step.isEnabled())) continue;
      try {
        const result = await step.classifier.classify(input);
        attempts.push(result);
        if (result.confidence >= step.minConfidence) return { decided: result, attempts, errors };
      } catch (e) {
        errors.push({
          classifier: step.classifier.name,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    return { decided: null, attempts, errors };
  }
}
