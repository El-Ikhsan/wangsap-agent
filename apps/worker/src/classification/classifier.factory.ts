import { existsSync } from 'node:fs';
import { GeminiIntentClassifier, OnnxIntentClassifier } from '@recap/ai';
import type { Env, Logger } from '@recap/config';
import {
  ChainClassifier,
  type ChainStep,
  RuleClassifier,
  SETTINGS,
  type SettingsReader,
} from '@recap/core';

/**
 * Rantai: aturan → ML ringan (ONNX) → Gemini.
 * Langkah ML & LLM hanya ditambahkan jika artefak/API key tersedia,
 * lalu bisa di-ON/OFF saat runtime lewat app_settings (tanpa restart).
 */
export async function buildClassifier(env: Env, settings: SettingsReader, log: Logger) {
  const min = () => settings.get(SETTINGS.minConfidence.key, SETTINGS.minConfidence.fallback);
  const minNow = await min();

  const steps: ChainStep[] = [{ classifier: new RuleClassifier(), minConfidence: minNow }];

  if (env.CLASSIFIER_ONNX_PATH && existsSync(env.CLASSIFIER_ONNX_PATH)) {
    steps.push({
      classifier: await OnnxIntentClassifier.load(env.CLASSIFIER_ONNX_PATH),
      minConfidence: minNow,
      isEnabled: () => settings.get(SETTINGS.mlEnabled.key, SETTINGS.mlEnabled.fallback),
    });
    log.info('klasifier ONNX dimuat');
  } else {
    log.info('model ONNX belum ada — langkah ML dilewati');
  }

  if (env.GEMINI_API_KEY && env.GEMINI_MODEL) {
    steps.push({
      classifier: new GeminiIntentClassifier(env.GEMINI_API_KEY, env.GEMINI_MODEL),
      minConfidence: minNow,
      isEnabled: () => settings.get(SETTINGS.llmEnabled.key, SETTINGS.llmEnabled.fallback),
    });
    log.info('klasifier Gemini tersedia (status ON/OFF dari app_settings)');
  }

  return { chain: new ChainClassifier(steps), minConfidence: min };
}
