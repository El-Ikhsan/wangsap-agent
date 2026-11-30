import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { invitationMessage, matchTemplate, renderTemplate } from './candidate-message.templates';

describe('pesan kandidat', () => {
  it('undangan memuat posisi, waktu WIB, lokasi', () => {
    const m = invitationMessage({
      name: 'Rina',
      positionCode: 'A',
      startsAt: new Date('2026-12-01T02:00:00Z'),
      location: 'Kantor Cikarang',
    });
    assert.ok(m.startsWith('Halo Rina'));
    assert.ok(m.includes('posisi A'));
    assert.ok(m.includes('09.00 WIB') || m.includes('09:00 WIB'));
    assert.ok(m.includes('Kantor Cikarang'));
  });

  it('render template', () => {
    assert.equal(
      renderTemplate('Lokasi: {{slot.location}}', { 'slot.location': 'Cikarang' }),
      'Lokasi: Cikarang',
    );
    assert.equal(renderTemplate('{{x}}', {}), '');
  });

  it('template pertama yang cocok menang', () => {
    const t = [
      { key: 'khusus', keywords: ['lokasi'] },
      { key: 'global', keywords: ['lokasi', 'alamat'] },
    ];
    assert.equal(matchTemplate('lokasinya dimana', t)?.key, 'khusus');
    assert.equal(matchTemplate('halo', t), undefined);
  });
});
