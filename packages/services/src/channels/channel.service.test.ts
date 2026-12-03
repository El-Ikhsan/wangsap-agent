import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermissionDeniedError } from '@recap/core';
import { ConflictError, NotFoundError } from '../shared';
import { recordingDeps, VIEWERS } from '../testing/fakes';
import { QR_FRESH_MS } from './channel.service';

const { recruiterA, admin, supervisor } = VIEWERS;

describe('ChannelService', () => {
  it('bot:move-number butuh channel:manage', async () => {
    const { services, writes } = recordingDeps();
    const commands = services.channels.channels;
    await assert.rejects(
      commands.moveBotToNumber(recruiterA, {
        botId: 'bot-A',
        phone: '081299990000',
        reason: 'banned',
      }),
      PermissionDeniedError,
    );
    await commands.moveBotToNumber(admin, {
      botId: 'bot-A',
      phone: '081299990000',
      reason: 'banned',
    });
    assert.deepEqual(writes, ['move:bot-A:adm']);
  });

  it('scope health mengikuti izin viewer', async () => {
    const { services, scopes } = recordingDeps();
    await services.channels.channels.botHealth(recruiterA);
    await services.channels.channels.botHealth(supervisor);
    assert.deepEqual(scopes.health, ['rA', null]);
  });
});

describe('ChannelService: daftar bot', () => {
  it('scope listBots mengikuti izin health', async () => {
    const { services, scopes } = recordingDeps();
    await services.channels.channels.listBots(recruiterA);
    await services.channels.channels.listBots(admin);
    assert.deepEqual(scopes.health, ['rA', null]);
  });
});

describe('ChannelService: buat bot & tautkan WhatsApp', () => {
  it('createBot butuh channel:manage; nomor yang dipakai bot lain → ConflictError', async () => {
    const { services, writes, audits } = recordingDeps('ui');
    const ch = services.channels.channels;
    const o = { name: 'Bot Baru', ownerId: 'rA', phone: '081299990000' };
    await assert.rejects(ch.createBot(recruiterA, o), PermissionDeniedError);
    await assert.rejects(ch.createBot(admin, { ...o, phone: '081200000001' }), ConflictError);
    await assert.rejects(ch.createBot(admin, { ...o, ownerId: 'tidak-ada' }), NotFoundError);
    // Satu akun satu bot: rB sudah punya Bot B.
    await assert.rejects(ch.createBot(admin, { ...o, ownerId: 'rB' }), /satu akun satu bot/);
    await ch.createBot(admin, o);
    assert.deepEqual(writes, ['createBot:rA']);
    assert.deepEqual(audits, ['ui:bot:create']);
  });

  it('QR hanya untuk admin & pemilik bot (supervisor/recruiter lain ditolak), nomor tersamar', async () => {
    const { services } = recordingDeps();
    const ch = services.channels.channels;
    const own = await ch.linkState(recruiterA, 'bot-A');
    assert.equal(own?.qr, 'QR-DATA');
    assert.equal(own?.phoneMasked, '+62812****0001');
    assert.equal((await ch.linkState(admin, 'bot-B'))?.qr, 'QR-DATA');
    await assert.rejects(ch.linkState(recruiterA, 'bot-B'), PermissionDeniedError);
    await assert.rejects(ch.linkState(supervisor, 'bot-A'), PermissionDeniedError);
    await assert.rejects(ch.linkState(admin, 'bot-X'), NotFoundError);
  });

  it('QR basi (lebih tua dari QR_FRESH_MS) tidak dikirim', async () => {
    // Fake membuat QR 5 detik sebelum NOW (2026-11-30T02:00Z).
    const later = new Date(Date.parse('2026-11-30T02:00:00Z') + QR_FRESH_MS);
    const { services } = recordingDeps('ui', later);
    const s = await services.channels.channels.linkState(admin, 'bot-A');
    assert.equal(s?.qr, null);
    assert.equal(s?.status, 'pending_qr');
  });

  it('relink butuh channel:manage dan memakai channel hidup bot itu', async () => {
    const { services, writes } = recordingDeps('ui');
    const ch = services.channels.channels;
    await assert.rejects(ch.relinkBot(recruiterA, 'bot-A'), PermissionDeniedError);
    assert.deepEqual(await ch.relinkBot(admin, 'bot-A'), { newWaAccountId: 'wa-relinked' });
    assert.deepEqual(writes, ['relink:wa-bot-A:ui']);
  });
});
