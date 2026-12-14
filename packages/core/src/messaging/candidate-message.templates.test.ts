import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  invitationMessage,
  matchTemplate,
  renderTemplate,
  unfilledInvitationParts,
} from './candidate-message.templates';

describe('pesan kandidat', () => {
  const SLOT = {
    positionTitle: 'Concierge Bell Boy',
    startsAt: new Date('2026-12-08T03:00:00Z'), // 10.00 WIB
  };

  it('template bawaan: posisi, hari/tanggal & jam WIB terisi; alamat & link masih penanda', () => {
    const m = invitationMessage(SLOT);
    assert.ok(m.startsWith('*[UNDANGAN INTERVIEW TAHAP 1]*'));
    assert.ok(m.includes('posisi *Concierge Bell Boy*'));
    assert.ok(m.includes('Hari/Tanggal : Selasa, 8 Desember 2026'));
    assert.ok(m.includes('Pukul : 10.00 WIB (Sudah berada di tempat)'));
    assert.deepEqual(unfilledInvitationParts(m), ['[alamat lengkap]', '[link Google Maps]']);
  });

  it('teks slot (satu kolom) dengan alamat & link ditulis langsung', () => {
    const template = 'Posisi *{{posisi}}*\nTempat : Kantor Pusat\n\nhttps://maps.app.goo.gl/abc';
    const m = invitationMessage({ ...SLOT, template });
    assert.equal(
      m,
      'Posisi *Concierge Bell Boy*\nTempat : Kantor Pusat\n\nhttps://maps.app.goo.gl/abc',
    );
    assert.deepEqual(unfilledInvitationParts(m), []);
  });

  it('baris berisi isian kosong dibuang; isian tak dikenal jadi kosong', () => {
    const m = invitationMessage({
      ...SLOT,
      template: 'Halo {{nama}}\n{{nama}}\n\n\n\n{{posisi}} {{jam}} {{tidak_ada}}.',
    });
    assert.equal(m, 'Halo\n\nConcierge Bell Boy 10.00 WIB .');
  });

  it('template lama dengan {{lokasi}} tetap jalan', () => {
    assert.ok(
      invitationMessage({ ...SLOT, location: null, template: 'Tempat : {{lokasi}}' }).includes(
        'Tempat : -',
      ),
    );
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
