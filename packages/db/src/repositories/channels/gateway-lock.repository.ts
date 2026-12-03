import type { GatewayLock } from '@recap/core';
import pg from 'pg';

/** Kunci tetap untuk "satu wa-gateway per database". Advisory lock berlaku per database. */
const LOCK_SQL = "select pg_try_advisory_lock(hashtextextended('recap:wa-gateway', 0)) as ok";
const HEARTBEAT_MS = 10_000;

/**
 * Advisory lock Postgres level sesi. Kunci hanya hidup selama koneksi ini hidup, jadi koneksinya
 * sengaja terpisah dari pool (pool bisa menukar/menutup koneksi kapan saja). Bila proses mati,
 * Postgres melepas kunci otomatis saat koneksinya tertutup.
 */
export class GatewayLockRepository implements GatewayLock {
  private client: pg.Client | null = null;
  private held = false;
  private heartbeat: NodeJS.Timeout | null = null;
  private lostHandlers: Array<(err: Error) => void> = [];
  private lostFired = false;

  constructor(private readonly databaseUrl: string) {}

  async tryAcquire(): Promise<boolean> {
    if (this.held) return true;
    const client = await this.connect();
    const res = await client.query<{ ok: boolean }>(LOCK_SQL);
    if (!res.rows[0]?.ok) return false;
    this.held = true;
    this.heartbeat = setInterval(() => void this.checkAlive(), HEARTBEAT_MS);
    this.heartbeat.unref();
    return true;
  }

  onLost(cb: (err: Error) => void): void {
    this.lostHandlers.push(cb);
  }

  async release(): Promise<void> {
    this.stopHeartbeat();
    this.held = false;
    const client = this.client;
    this.client = null;
    // Menutup koneksi sudah melepas kunci di sisi Postgres; unlock eksplisit tidak perlu.
    if (client) await client.end().catch(() => undefined);
  }

  private async connect(): Promise<pg.Client> {
    if (this.client) return this.client;
    const client = new pg.Client({
      connectionString: this.databaseUrl,
      application_name: 'wa-gateway-lock',
      keepAlive: true,
      connectionTimeoutMillis: 10_000,
    });
    client.on('error', (err) => this.lost(err));
    await client.connect();
    this.client = client;
    return client;
  }

  private async checkAlive() {
    if (!this.held || !this.client) return;
    try {
      await this.client.query('select 1');
    } catch (e) {
      this.lost(e instanceof Error ? e : new Error(String(e)));
    }
  }

  private lost(err: Error) {
    if (!this.held || this.lostFired) return;
    this.lostFired = true;
    this.held = false;
    this.stopHeartbeat();
    for (const cb of this.lostHandlers) cb(err);
  }

  private stopHeartbeat() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
  }
}
