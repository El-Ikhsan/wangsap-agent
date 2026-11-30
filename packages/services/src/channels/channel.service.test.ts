import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermissionDeniedError } from '@recap/core';
import { recordingDeps, VIEWERS } from '../testing/fakes';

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
