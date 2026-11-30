import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import { createQueryClient } from '@/lib/query-client';
import { loginPath } from './auth-guard.component';

/** Bagian router yang dibutuhkan penanganan 401 (DataRouter dari react-router). */
export interface NavigatorLike {
  state: { location: { pathname: string; search: string } };
  navigate: (to: string, opts?: { replace?: boolean }) => unknown;
}

/**
 * QueryClient aplikasi: 401 → hapus cache + ke /login?next=<path saat ini>;
 * 403 → toast "Anda tidak punya akses".
 */
export function createAppQueryClient(router: NavigatorLike) {
  const qc: QueryClient = createQueryClient({
    onUnauthorized: () => {
      const { pathname, search } = router.state.location;
      if (pathname === '/login') return;
      qc.clear();
      void router.navigate(loginPath(pathname + search), { replace: true });
    },
    onForbidden: () => {
      toast.error('Anda tidak punya akses', { id: 'forbidden' });
    },
  });
  return qc;
}

export function Providers(props: { queryClient: QueryClient; children: ReactNode }) {
  return (
    <QueryClientProvider client={props.queryClient}>
      {props.children}
      <Toaster position="top-center" richColors closeButton />
    </QueryClientProvider>
  );
}
