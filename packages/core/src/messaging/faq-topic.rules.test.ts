import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { faqPositionTopic } from './faq-topic.rules';

const faq = (key: string, keywords: string[] = [], body = 'x', question: string | null = null) => ({
  key,
  keywords,
  body,
  question,
});

describe('faqPositionTopic', () => {
  it('FAQ bertopik lowongan dikenali dari judul, contoh pertanyaan, atau kata kunci', () => {
    assert.equal(faqPositionTopic(faq('gaji')), 'salary');
    assert.equal(faqPositionTopic(faq('sistem gaji')), 'salary');
    assert.equal(faqPositionTopic(faq('Upah', [], 'x', 'dibayar berapa?')), 'salary');
    assert.equal(faqPositionTopic(faq('penempatan')), 'placement');
    assert.equal(faqPositionTopic(faq('usia')), 'requirements');
    assert.equal(faqPositionTopic(faq('jenis kelamin')), 'requirements');
    assert.equal(faqPositionTopic(faq('sim mengemudi')), 'requirements');
    assert.equal(faqPositionTopic(faq('jam kerja')), 'workingHours');
    assert.equal(faqPositionTopic(faq('hari kerja')), 'workingHours');
    assert.equal(faqPositionTopic(faq('mess', ['fasilitas'])), 'benefits');
    assert.equal(faqPositionTopic(faq('posisi')), 'position');
  });

  it('FAQ umum & FAQ jadwal interview ({{slot.*}}) tidak dianggap topik lowongan', () => {
    assert.equal(faqPositionTopic(faq('dress code')), null);
    assert.equal(
      faqPositionTopic(faq('berkas', [], 'cv, ktp', 'apa saja berkas yang dibawa')),
      null,
    );
    assert.equal(faqPositionTopic(faq('cara melamar', ['minat', 'daftar', 'lamar'])), null);
    assert.equal(
      faqPositionTopic(faq('lokasi', ['lokasi', 'alamat', 'dimana'], 'Di {{slot.location}}')),
      null,
    );
    assert.equal(
      faqPositionTopic(faq('jam', ['jam berapa', 'jam', 'kapan'], 'Jam {{slot.starts_at}}')),
      null,
    );
    // "jam" saja (tanpa "kerja") bukan jam kerja.
    assert.equal(faqPositionTopic(faq('jam datang', ['jam'])), null);
  });
});
