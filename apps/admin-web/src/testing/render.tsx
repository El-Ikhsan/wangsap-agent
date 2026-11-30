import type { Permission } from '@recap/core';
import { PERMISSIONS, type Role } from '@recap/core';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { createAppQueryClient, Providers } from '@/app/providers';
import { routes } from '@/app/router';

export interface ApiCall {
  method: string;
  path: string;
  search: string;
  body: unknown;
}

type Reply =
  | { status?: number; body?: unknown }
  | ((call: ApiCall) => { status?: number; body?: unknown });

/**
 * Mock `fetch` berdasarkan "METHOD /path" (tanpa query). Respons default 404.
 * Mengembalikan daftar panggilan agar tes bisa memeriksa request.
 */
export function mockApi(handlers: Record<string, Reply>) {
  const calls: ApiCall[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    const url = new URL(req.url);
    const text = init?.body ? String(init.body) : await req.text().catch(() => '');
    const call: ApiCall = {
      method: req.method,
      path: url.pathname,
      search: url.search,
      body: text ? JSON.parse(text) : undefined,
    };
    calls.push(call);
    const h = handlers[`${call.method} ${call.path}`];
    const r = typeof h === 'function' ? h(call) : h;
    if (!r) return json(404, { error: { code: 'not_found', message: 'tidak ada handler' } });
    return json(r.status ?? 200, r.body ?? {});
  });
  vi.stubGlobal('fetch', fn);
  return { calls, fetch: fn };
}

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export const apiError = (status: number, code: string, message = code) => ({
  status,
  body: { error: { code, message } },
});

/** Respons /auth/me untuk role tertentu (izin dari PERMISSIONS core). */
export const meFor = (role: Role, name = `User ${role}`) => ({
  body: {
    recruiter_id: '00000000-0000-4000-8000-000000000001',
    name,
    email: `${role}@x.test`,
    role,
    permissions: [...PERMISSIONS[role]] as Permission[],
  },
});

/** Render seluruh aplikasi (router + providers) di path tertentu. */
export function renderApp(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const queryClient = createAppQueryClient(router);
  const utils = render(
    <Providers queryClient={queryClient}>
      <RouterProvider router={router} />
    </Providers>,
  );
  return { ...utils, router, queryClient };
}
