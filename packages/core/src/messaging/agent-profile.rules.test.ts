import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_AGENT_PROFILE } from './agent-profile.constants';
import {
  holdingMessage,
  isWorkingTime,
  nextWorkingLabel,
  parseAgentProfile,
  sameOffHoursPeriod,
} from './agent-profile.rules';

// 2026-12-02 = Rabu. WIB = UTC+7.
const wib = (iso: string) => new Date(`${iso}+07:00`);
const p = DEFAULT_AGENT_PROFILE; // Senin–Jumat 08:00–17:00

describe('rentang luar jam kerja yang sama', () => {
  it('Rabu 20:00 → Kamis 06:00 sama; Rabu 16:00/20:00 → Kamis 09:00 tidak; Jumat malam → Minggu sama', () => {
    assert.equal(
      sameOffHoursPeriod(p, wib('2026-12-02T20:00:00'), wib('2026-12-03T06:00:00')),
      true,
    );
    assert.equal(
      sameOffHoursPeriod(p, wib('2026-12-02T16:00:00'), wib('2026-12-02T20:00:00')),
      false,
    );
    assert.equal(
      sameOffHoursPeriod(p, wib('2026-12-02T20:00:00'), wib('2026-12-03T20:00:00')),
      false,
    );
    assert.equal(
      sameOffHoursPeriod(p, wib('2026-12-04T19:00:00'), wib('2026-12-06T21:00:00')),
      true,
    );
  });
});

describe('jam kerja (WIB)', () => {
  it('Rabu 09:00 jam kerja; 17:00 sudah tutup; 07:59 belum buka', () => {
    assert.equal(isWorkingTime(p, wib('2026-12-02T09:00:00')), true);
    assert.equal(isWorkingTime(p, wib('2026-12-02T17:00:00')), false);
    assert.equal(isWorkingTime(p, wib('2026-12-02T07:59:00')), false);
  });

  it('memakai zona Jakarta walau jam server UTC', () => {
    // 2026-12-02T01:30Z = 08:30 WIB
    assert.equal(isWorkingTime(p, new Date('2026-12-02T01:30:00Z')), true);
  });

  it('label tindak lanjut: nanti pagi / besok / hari Senin', () => {
    assert.equal(nextWorkingLabel(p, wib('2026-12-02T06:00:00')), 'nanti pagi');
    assert.equal(nextWorkingLabel(p, wib('2026-12-02T20:00:00')), 'besok');
    assert.equal(nextWorkingLabel(p, wib('2026-12-04T20:00:00')), 'hari Senin'); // Jumat malam
    assert.equal(nextWorkingLabel(p, wib('2026-12-05T10:00:00')), 'hari Senin'); // Sabtu
  });

  it('pesan tunggu memilih teks jam kerja / di luar jam kerja', () => {
    assert.equal(holdingMessage(p, wib('2026-12-02T10:00:00')), p.holdingInHours);
    const off = holdingMessage(p, wib('2026-12-02T21:00:00'));
    assert.match(off, /di luar jam kerja, besok akan saya cek/);
    assert.doesNotMatch(off, /\{\{/);
  });
});

describe('parseAgentProfile', () => {
  it('profil bawaan valid; hari kerja diurutkan; teks dirapikan', () => {
    const r = parseAgentProfile({ ...p, workDays: [5, 1, 3], senderName: '  Sari ' });
    assert.ok(r.ok);
    assert.deepEqual(r.value.workDays, [1, 3, 5]);
    assert.equal(r.value.senderName, 'Sari');
  });

  it('menolak jam terbalik, hari di luar 1–7, field kosong', () => {
    assert.equal(parseAgentProfile({ ...p, workStart: '17:00', workEnd: '08:00' }).ok, false);
    assert.equal(parseAgentProfile({ ...p, workDays: [0, 8] }).ok, false);
    assert.equal(parseAgentProfile({ ...p, workDays: [1, 1] }).ok, false);
    assert.equal(parseAgentProfile({ ...p, senderName: ' ' }).ok, false);
    assert.equal(parseAgentProfile({ ...p, workStart: '8:00' }).ok, false);
    assert.equal(parseAgentProfile('x').ok, false);
  });
});
