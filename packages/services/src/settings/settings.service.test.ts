import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermissionDeniedError } from '@recap/core';
import { ValidationError } from '../shared';
import { recordingDeps, VIEWERS } from '../testing/fakes';

const { recruiterA, admin, supervisor } = VIEWERS;

describe('SettingsService', () => {
  it('settings:set butuh settings:manage; nilai JSON di-parse', async () => {
    const { services, writes } = recordingDeps();
    const commands = services.settings.settings;
    await assert.rejects(
      commands.setSetting(recruiterA, { key: 'llm.enabled', value: 'true' }),
      PermissionDeniedError,
    );
    await commands.setSetting(admin, { key: 'llm.enabled', value: 'true' });
    await commands.setSetting(admin, { key: 'classifier.min_confidence', value: '0.85' });
    await assert.rejects(
      commands.setSetting(admin, { key: 'greeting', value: 'halo' }),
      ValidationError,
    );
    await assert.rejects(
      commands.setSettingValue(admin, { key: 'llm.enabled', value: 'ya' }),
      ValidationError,
    );
    assert.deepEqual(writes, [
      'setting:llm.enabled=true:admin',
      'setting:classifier.min_confidence=0.85:admin',
    ]);
  });

  it('supervisor tidak bisa mengubah pengaturan', async () => {
    const { services, writes } = recordingDeps();
    await assert.rejects(
      services.settings.settings.setSetting(supervisor, { key: 'llm.enabled', value: 'true' }),
      PermissionDeniedError,
    );
    assert.deepEqual(writes, []);
  });

  it('source adapter (ui) diteruskan ke repository untuk audit satu transaksi', async () => {
    const { services, writes } = recordingDeps('ui');
    await services.settings.settings.setSettingValue(admin, { key: 'llm.enabled', value: false });
    assert.equal(writes.at(-1), 'setting:llm.enabled=false:ui');
  });
});
