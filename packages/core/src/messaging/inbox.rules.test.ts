import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  agentPauseState,
  compareInbox,
  isNoResponse,
  isUnseenReview,
  matchesInboxFilter,
  reviewKind,
} from './inbox.rules';
import type { InboxRow } from './messaging.types';

const NOW = new Date('2026-12-03T10:00:00Z');
const h = (n: number) => new Date(NOW.getTime() - n * 3_600_000);

const row = (o: Partial<InboxRow>): InboxRow => ({
  conversationId: 'c',
  botId: 'b',
  botName: 'Bot',
  ownerId: 'r',
  contactName: null,
  username: null,
  phone: null,
  lastMessage: null,
  lastInboundAt: null,
  lastOutboundAt: null,
  unread: 0,
  escalation: null,
  needsReview: false,
  seenAt: null,
  agentPausedSince: null,
  ...o,
});

describe('isNoResponse', () => {
  it('pesan kita > 24 jam tanpa balasan → tidak merespons', () => {
    assert.equal(isNoResponse({ lastOutboundAt: h(25), lastInboundAt: h(30) }, NOW), true);
    assert.equal(isNoResponse({ lastOutboundAt: h(25), lastInboundAt: null }, NOW), true);
  });
  it('belum 24 jam, atau kandidat sudah membalas → tidak dilabeli', () => {
    assert.equal(isNoResponse({ lastOutboundAt: h(23), lastInboundAt: null }, NOW), false);
    assert.equal(isNoResponse({ lastOutboundAt: h(30), lastInboundAt: h(29) }, NOW), false);
    assert.equal(isNoResponse({ lastOutboundAt: null, lastInboundAt: h(50) }, NOW), false);
  });
});

describe('filter & urutan kotak masuk', () => {
  const esc = row({
    conversationId: 'esc',
    escalation: { since: h(2), reason: 'gaji', offHours: false },
  });
  const rev = row({ conversationId: 'rev', needsReview: true });
  const quiet = row({
    conversationId: 'quiet',
    lastOutboundAt: h(30),
    lastMessage: { text: 'halo', type: 'text', from: 'assistant', at: h(30) },
  });
  const fresh = row({
    conversationId: 'fresh',
    lastMessage: { text: 'ok', type: 'text', from: 'candidate', at: h(1) },
  });

  it('attention = eskalasi atau review; no_response terpisah', () => {
    const all = [esc, rev, quiet, fresh];
    assert.deepEqual(
      all
        .filter((r) => matchesInboxFilter({ ...r, agentPaused: false }, 'attention', NOW))
        .map((r) => r.conversationId),
      ['esc', 'rev'],
    );
    assert.deepEqual(
      all
        .filter((r) => matchesInboxFilter({ ...r, agentPaused: false }, 'no_response', NOW))
        .map((r) => r.conversationId),
      ['quiet'],
    );
  });

  it('eskalasi dulu, lalu review, lalu pesan terbaru', () => {
    assert.deepEqual(
      [fresh, quiet, rev, esc].sort(compareInbox).map((r) => r.conversationId),
      ['esc', 'rev', 'fresh', 'quiet'],
    );
  });
});

describe('label & notif review', () => {
  const esc = (offHours: boolean) => ({ since: h(2), reason: 'gaji', offHours });
  it('jenis review: belum dibalas / di luar jam kerja / konfirmasi kehadiran', () => {
    assert.equal(reviewKind(row({ escalation: esc(false) })), 'unanswered');
    assert.equal(reviewKind(row({ escalation: esc(true), needsReview: true })), 'off_hours');
    assert.equal(reviewKind(row({ needsReview: true })), 'rsvp');
    assert.equal(reviewKind(row({})), null);
  });
  it('belum dilihat: belum pernah dibuka, atau ada pesan baru sesudah dibuka', () => {
    assert.equal(isUnseenReview(row({ escalation: esc(false) })), true);
    assert.equal(
      isUnseenReview(row({ escalation: esc(false), seenAt: h(1), lastInboundAt: h(2) })),
      false,
    );
    assert.equal(
      isUnseenReview(row({ escalation: esc(false), seenAt: h(3), lastInboundAt: h(2) })),
      true,
    );
    assert.equal(isUnseenReview(row({ seenAt: null, lastInboundAt: h(1) })), false, 'bukan review');
  });
});

describe('filter AI nonaktif', () => {
  it('hanya chat yang AI-nya nonaktif', () => {
    assert.equal(matchesInboxFilter({ ...row({}), agentPaused: true }, 'ai_off', NOW), true);
    assert.equal(matchesInboxFilter({ ...row({}), agentPaused: false }, 'ai_off', NOW), false);
  });
  it('aktif lagi otomatis sesudah N jam; 0 = hanya manual', () => {
    assert.deepEqual(agentPauseState(null, 6, NOW), { paused: false, resumesAt: null });
    assert.deepEqual(agentPauseState(h(2), 6, NOW), { paused: true, resumesAt: h(-4) });
    assert.deepEqual(agentPauseState(h(7), 6, NOW), { paused: false, resumesAt: null });
    assert.deepEqual(agentPauseState(h(700), 0, NOW), { paused: true, resumesAt: null });
  });
});
