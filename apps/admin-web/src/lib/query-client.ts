import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

export interface QueryClientHooks {
  /** 401: sesi habis → bersihkan cache & arahkan ke /login?next=… */
  onUnauthorized: () => void;
  /** 403: tampilkan toast "Anda tidak punya akses". */
  onForbidden: () => void;
}

/** Penanganan error terpusat untuk semua query & mutation. */
export function createQueryClient(hooks: QueryClientHooks) {
  const handle = (e: unknown) => {
    if (!(e instanceof ApiError)) return;
    if (e.isUnauthorized) hooks.onUnauthorized();
    else if (e.status === 403) hooks.onForbidden();
  };
  return new QueryClient({
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: {
      queries: {
        // Error 4xx tidak akan sembuh dengan mengulang.
        retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
        staleTime: 30_000,
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  });
}
