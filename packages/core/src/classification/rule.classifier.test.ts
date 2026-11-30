import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RuleClassifier } from './rule.classifier';

const rules = new RuleClassifier();
const cases: [string, string, boolean][] = [
  // teks, intent yang diharapkan, hasQuestion
  ['Siap kak', 'confirm', false],
  ['siaaap kak 🙏', 'confirm', false],
  ['InsyaAllah hadir', 'confirm', false],
  ['oke', 'confirm', false],
  ['Maaf kak saya tidak bisa hadir', 'decline', false],
  ['gak bisa kak', 'decline', false],
  ['saya mengundurkan diri', 'decline', false],
  ['kak bisa ganti hari lain?', 'reschedule', true],
  ['boleh tanggal lain kak', 'reschedule', false],
  ['lokasinya dimana ya kak?', 'question', true],
  ['jam berapa mulainya', 'question', true],
  ['siap kak, alamatnya dimana?', 'confirm', true],
  ['halo', 'other', false],
];

describe('RuleClassifier', () => {
  for (const [text, intent, hasQuestion] of cases) {
    it(`"${text}" → ${intent}`, async () => {
      const r = await rules.classify({ text });
      assert.equal(r.intent, intent);
      assert.equal(r.hasQuestion, hasQuestion);
    });
  }

  it('konfirmasi + pertanyaan → confidence di bawah ambang default', async () => {
    const r = await rules.classify({ text: 'siap kak, alamatnya dimana?' });
    assert.ok(r.confidence < 0.9);
  });
});
