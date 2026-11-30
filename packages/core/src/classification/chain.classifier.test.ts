import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ChainClassifier } from './chain.classifier';
import type { IntentClassifier } from './classifier.port';

describe('ChainClassifier', () => {
  const fake = (name: string, confidence: number, fail = false): IntentClassifier => ({
    name,
    async classify() {
      if (fail) throw new Error('timeout');
      return { intent: 'confirm', confidence, hasQuestion: false, classifier: name };
    },
  });

  it('berhenti di langkah pertama yang yakin', async () => {
    const chain = new ChainClassifier([
      { classifier: fake('rules', 0.5), minConfidence: 0.9 },
      { classifier: fake('onnx', 0.92), minConfidence: 0.9 },
      { classifier: fake('gemini', 0.99), minConfidence: 0.9 },
    ]);
    const out = await chain.run({ text: 'x' });
    assert.equal(out.decided?.classifier, 'onnx');
    assert.equal(out.attempts.length, 2);
  });

  it('LLM dilewati jika saklar OFF → needs_review', async () => {
    const chain = new ChainClassifier([
      { classifier: fake('rules', 0.5), minConfidence: 0.9 },
      { classifier: fake('gemini', 0.99), minConfidence: 0.9, isEnabled: () => false },
    ]);
    const out = await chain.run({ text: 'x' });
    assert.equal(out.decided, null);
  });

  it('error satu langkah tidak menghentikan rantai', async () => {
    const chain = new ChainClassifier([
      { classifier: fake('gemini', 0, true), minConfidence: 0.9 },
      { classifier: fake('rules', 0.95), minConfidence: 0.9 },
    ]);
    const out = await chain.run({ text: 'x' });
    assert.equal(out.decided?.classifier, 'rules');
    assert.equal(out.errors.length, 1);
  });
});
