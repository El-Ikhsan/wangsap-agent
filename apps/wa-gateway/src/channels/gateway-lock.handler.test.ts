import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GatewayLock } from '@recap/core';
import { acquireGatewayLock } from './gateway-lock.handler';

/** Kunci palsu: gagal `busyFor` kali, lalu berhasil. */
function fakeLock(busyFor: number): GatewayLock & { calls: number } {
  return {
    calls: 0,
    async tryAcquire() {
      this.calls++;
      return this.calls > busyFor;
    },
    onLost() {},
    async release() {},
  };
}

const silent = { info() {}, warn() {} };
const noSleep = async () => {};

test('kunci bebas → langsung didapat tanpa menunggu', async () => {
  const lock = fakeLock(0);
  const slept: number[] = [];
  const ok = await acquireGatewayLock(lock, silent, {
    sleep: async (ms) => void slept.push(ms),
  });
  assert.equal(ok, true);
  assert.equal(lock.calls, 1);
  assert.deepEqual(slept, []);
});

test('proses lama belum melepas kunci → menunggu lalu berhasil', async () => {
  const lock = fakeLock(3);
  const ok = await acquireGatewayLock(lock, silent, { attempts: 5, sleep: noSleep });
  assert.equal(ok, true);
  assert.equal(lock.calls, 4);
});

test('kunci tetap dipegang gateway lain → false setelah semua percobaan, tanpa jeda di akhir', async () => {
  const lock = fakeLock(Number.POSITIVE_INFINITY);
  const slept: number[] = [];
  const ok = await acquireGatewayLock(lock, silent, {
    attempts: 3,
    delayMs: 7,
    sleep: async (ms) => void slept.push(ms),
  });
  assert.equal(ok, false);
  assert.equal(lock.calls, 3);
  assert.deepEqual(slept, [7, 7]);
});
