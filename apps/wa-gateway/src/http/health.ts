import { createServer, type Server } from 'node:http';
import type { BaileysProvider } from '../channels/baileys.adapter';

/**
 * /healthz: 200 jika semua channel terhubung, 503 jika ada yang putus.
 * Resolve setelah port benar-benar terpakai; reject (mis. EADDRINUSE) bila port sudah dipakai —
 * dipanggil PALING AWAL agar gateway kedua di mesin yang sama berhenti sebelum menyentuh WhatsApp.
 */
export function startHealthServer(port: number, provider: BaileysProvider): Promise<Server> {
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
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}
