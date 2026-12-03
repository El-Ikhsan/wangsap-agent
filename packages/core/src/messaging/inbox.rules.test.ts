import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compareInbox, isNoResponse, matchesInboxFilter } from './inbox.rules';
import type { InboxRow } from './messaging.types';

const NOW = new Date('2026-12-03T10:00:00Z');
const h = (n: number) => new Date(NOW.getTime() - n * 3_600_000);

const row = (o: Partial<InboxRow>): InboxRow => ({
  conversationId: 'c',
  botId: 'b',
  botName: 'Bot',
  ownerId: 'r',
  contactName: null,
  phoneMasked: '(LID)',
  lastMessage: null,
  lastInboundAt: null,
  lastOutboundAt: null,
  unread: 0,
  escalation: null,
  needsReview: false,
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
  const esc = row({ conversationId: 'esc', escalation: { since: h(2), reason: 'gaji' } });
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
      all.filter((r) => matchesInboxFilter(r, 'attention', NOW)).map((r) => r.conversationId),
      ['esc', 'rev'],
    );
    assert.deepEqual(
      all.filter((r) => matchesInboxFilter(r, 'no_response', NOW)).map((r) => r.conversationId),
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
