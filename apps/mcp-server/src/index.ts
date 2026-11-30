/**
 * mcp-server — adapter tipis untuk LLM client (Claude Desktop, agent nanti).
 * Transport: Streamable HTTP, stateless (server baru per request, terikat ke viewer).
 * Di production letakkan di belakang reverse proxy HTTPS (lihat infra/caddy).
 */
import { createServer, type IncomingMessage } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createLogger, loadEnv } from '@recap/config';
import { hasScope } from '@recap/core';
import { createDb, createRepositories } from '@recap/db';
import { createServices } from '@recap/services';
import { createAuthenticator } from './access/token.middleware';
import { registerReviewTools } from './attendance/review.tools';
import { registerHealthTools } from './channels/health.tools';
import { registerRecapTools } from './recap/recap.tools';
import { type ToolContext, toolContext } from './shared/tool-context';

const env = loadEnv();
const log = createLogger('mcp-server', env.LOG_LEVEL);
const { db } = createDb(env.DATABASE_URL, { max: 5, appName: 'mcp-server' });
const repos = createRepositories(db);
const services = createServices(repos);
const authenticate = createAuthenticator(repos.access.recruiters, env.MCP_DEV_TOKENS);

/**
 * Tool read-only. Scope data SELALU dari viewer (token) — ditegakkan di @recap/services.
 * Tool hanya didaftarkan bila viewer punya izin untuk sumber datanya.
 * Tidak ada operasi tulis di sini (migrasi nomor, ubah status) — lihat apps/admin.
 */
function registerTools(server: McpServer, ctx: ToolContext) {
  if (hasScope(ctx.viewer, 'recap')) registerRecapTools(server, ctx);
  if (hasScope(ctx.viewer, 'review')) registerReviewTools(server, ctx);
  if (hasScope(ctx.viewer, 'health')) registerHealthTools(server, ctx);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : undefined;
}

const http = createServer(async (req, res) => {
  if (req.url === '/healthz') {
    res.writeHead(200).end('ok');
    return;
  }
  if (req.url !== '/mcp' || req.method !== 'POST') {
    res.writeHead(405).end();
    return;
  }

  const viewer = await authenticate(req.headers.authorization);
  if (!viewer) {
    res.writeHead(401).end(JSON.stringify({ error: 'unauthorized' }));
    return;
  }

  try {
    const server = new McpServer({ name: 'recruiter-recap', version: '0.1.0' });
    registerTools(server, toolContext({ services, audit: repos.access.audit, viewer }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, await readJson(req));
  } catch (e) {
    log.error({ err: e }, 'mcp request gagal');
    if (!res.headersSent) res.writeHead(500).end();
  }
});

http.listen(env.MCP_PORT, () => log.info({ port: env.MCP_PORT }, 'MCP server siap di /mcp'));
