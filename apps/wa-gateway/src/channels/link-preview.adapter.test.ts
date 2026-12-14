import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { firstUrl } from './link-preview.adapter';

describe('firstUrl', () => {
  it('ambil link pertama, tanpa tanda baca penutup', () => {
    assert.equal(
      firstUrl('Tempat: kantor\n\nhttps://maps.app.goo.gl/Tm2iEzU2zC1qijXC6?g_st=awb\n\n* Harap'),
      'https://maps.app.goo.gl/Tm2iEzU2zC1qijXC6?g_st=awb',
    );
    assert.equal(firstUrl('lihat https://example.com/a.'), 'https://example.com/a');
    assert.equal(firstUrl('*https://example.com*'), 'https://example.com');
    assert.equal(firstUrl('_https://example.com/a_b_'), 'https://example.com/a_b');
  });

  it('tanpa link → undefined', () => {
    assert.equal(firstUrl('Halo, sampai jumpa besok'), undefined);
  });
});
