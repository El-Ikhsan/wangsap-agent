import { readFile } from 'node:fs/promises';
import {
  type ClassificationInput,
  type ClassificationResult,
  INTENTS,
  type Intent,
  type IntentClassifier,
  normalizeText,
} from '@recap/core';
import * as ort from 'onnxruntime-node';

/**
 * ML ringan: model TF-IDF + logistic regression hasil ml/intent-classifier,
 * diekspor ke ONNX. Jalan di CPU, ukuran beberapa MB.
 * File meta (.json) berisi urutan label dan versi model.
 */
export class OnnxIntentClassifier implements IntentClassifier {
  readonly name = 'onnx';

  private constructor(
    private readonly session: ort.InferenceSession,
    private readonly labels: Intent[],
    private readonly version: string,
  ) {}

  static async load(modelPath: string): Promise<OnnxIntentClassifier> {
    const session = await ort.InferenceSession.create(modelPath);
    const meta = JSON.parse(await readFile(modelPath.replace(/\.onnx$/, '.json'), 'utf8')) as {
      labels: string[];
      version: string;
    };
    const labels = meta.labels.filter((l): l is Intent =>
      (INTENTS as readonly string[]).includes(l),
    );
    return new OnnxIntentClassifier(session, labels, meta.version);
  }

  async classify({ text }: ClassificationInput): Promise<ClassificationResult> {
    const input = new ort.Tensor('string', [normalizeText(text)], [1, 1]);
    const out = await this.session.run({ text: input });
    const probs = out.probabilities?.data as Float32Array | undefined;
    if (!probs) throw new Error('output model tidak memuat probabilities');

    let best = 0;
    for (let i = 1; i < probs.length; i++) if ((probs[i] ?? 0) > (probs[best] ?? 0)) best = i;
    const intent = this.labels[best] ?? 'other';
    return {
      intent,
      confidence: probs[best] ?? 0,
      hasQuestion: intent === 'question' || text.includes('?'),
      classifier: this.name,
      model: this.version,
    };
  }
}
