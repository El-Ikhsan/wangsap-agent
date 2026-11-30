import { createServer } from 'node:http';
import type { BaileysProvider } from '../channels/baileys.adapter';

/** /healthz: 200 jika semua channel terhubung, 503 jika ada yang putus. */
export function startHealthServer(port: number, provider: BaileysProvider) {
  const server = createServer((req, res) => {
    if (req.url !== '/healthz') {
      res.writeHead(404).end();
      return;
    }
    const states = provider.connectionStates();
    const allOpen = Object.values(states).every((s) => s === 'open');
    res.writeHead(allOpen ? 200 : 503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: allOpen, channels: states }));
  });
  server.listen(port, '127.0.0.1');
  return server;
}
