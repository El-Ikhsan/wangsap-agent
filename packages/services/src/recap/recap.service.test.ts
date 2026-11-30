import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermissionDeniedError, type Viewer } from '@recap/core';
import { recordingDeps, VIEWERS } from '../testing/fakes';
import { csvCell, RecapService, recapDetailsToCsv } from './recap.service';

const recruiter: Viewer = { recruiterId: 'r1', role: 'recruiter' };
const admin: Viewer = { recruiterId: 'a1', role: 'admin' };
const supervisor: Viewer = { recruiterId: 's1', role: 'supervisor' };
const { recruiterA } = VIEWERS;
const filter = { dateFrom: '2026-11-01', dateTo: '2026-11-30' };

describe('RecapService', () => {
  it('RecapService meneruskan scope dari viewer', async () => {
    const seen: (string | null)[] = [];
    const svc = new RecapService({
      counts: async (_f, ownerId) => {
        seen.push(ownerId);
        return [];
      },
      details: async () => [],
    });
    const f = { dateFrom: '2026-12-01', dateTo: '2026-12-01', botId: 'bot-milik-r2' };
    await svc.counts(recruiter, f);
    await svc.counts(admin, f);
    await svc.counts(supervisor, f);
    assert.deepEqual(seen, ['r1', null, null]);
  });

  it('scope rekap dari viewer; filter bot milik orang lain tidak memperluas scope', async () => {
    const { services, scopes } = recordingDeps();
    await services.recap.recap.counts(recruiterA, { ...filter, botId: 'bot-B' });
    await services.recap.recap.counts(VIEWERS.supervisor, filter);
    assert.deepEqual(scopes.recap, ['rA', null]);
  });

  it('ekspor CSV butuh export:all', async () => {
    const { services } = recordingDeps();
    await assert.rejects(services.recap.recap.exportCsv(recruiterA, filter), PermissionDeniedError);
    const csv = await services.recap.recap.exportCsv(VIEWERS.supervisor, filter);
    assert.equal(
      csv,
      'nama,nomor,posisi,jadwal_wib,status_rsvp,kehadiran,perlu_cek\r\n' +
        "Rina,'+62857****0001,A,2026-11-01 09:00,confirmed,,tidak\r\n",
    );
  });
});

describe('CSV', () => {
  it('escape koma/kutip/baris baru dan cegah formula injection', () => {
    assert.equal(csvCell('a,b'), '"a,b"');
    assert.equal(csvCell('say "hi"'), '"say ""hi"""');
    assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
    assert.equal(csvCell('@cmd'), "'@cmd");
    assert.equal(csvCell('biasa'), 'biasa');
  });

  it('tanpa baris → hanya header', () => {
    assert.equal(recapDetailsToCsv([]).split('\r\n')[0]?.startsWith('nama,'), true);
  });
});
