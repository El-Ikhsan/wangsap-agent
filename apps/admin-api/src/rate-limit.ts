import { type Clock, systemClock } from '@recap/core';

/**
 * Rate limit login di memori: maks. `max` percobaan GAGAL per `windowMs` per kunci (email+IP).
 * Cukup untuk satu instance admin-api; hilang saat restart (disengaja, tanpa Redis).
 */
export class LoginRateLimiter {
  private readonly failures = new Map<string, number[]>();

  constructor(
    private readonly max = 5,
    private readonly windowMs = 15 * 60_000,
    private readonly clock: Clock = systemClock,
    private readonly maxKeys = 10_000,
  ) {}

  private recent(key: string, now: number): number[] {
    const list = (this.failures.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length) this.failures.set(key, list);
    else this.failures.delete(key);
    return list;
  }

  isBlocked(key: string): boolean {
    return this.recent(key, this.clock.now().getTime()).length >= this.max;
  }

  fail(key: string) {
    const now = this.clock.now().getTime();
    if (this.failures.size >= this.maxKeys) this.prune(now);
    this.failures.set(key, [...this.recent(key, now), now]);
  }

  reset(key: string) {
    this.failures.delete(key);
  }

  private prune(now: number) {
    for (const key of [...this.failures.keys()]) this.recent(key, now);
    // Masih penuh (serangan banyak kunci): buang yang paling lama.
    while (this.failures.size >= this.maxKeys) {
      const oldest = this.failures.keys().next().value;
      if (oldest === undefined) break;
      this.failures.delete(oldest);
    }
  }
}
