import type { Permission } from '@recap/core';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { hasAny, useMeQuery } from '@/access/auth.query';
import { ErrorState } from '@/components/error-state.component';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api';
import { ForbiddenPage } from './forbidden.page';

export const loginPath = (path: string) =>
  path === '/' ? '/login' : `/login?next=${encodeURIComponent(path)}`;

/** Semua route kecuali /login: wajib sesi valid (GET /api/auth/me). */
export function AuthGuard(props: { children: ReactNode }) {
  const me = useMeQuery();
  const location = useLocation();

  if (me.isPending) {
    return (
      <div role="status" className="flex min-h-svh" aria-busy="true" aria-label="Memuat sesi…">
        <Skeleton className="hidden w-60 rounded-none md:block" />
        <div className="flex-1 space-y-3 p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }
  if (me.isError) {
    if (me.error instanceof ApiError && me.error.isUnauthorized) {
      return <Navigate to={loginPath(location.pathname + location.search)} replace />;
    }
    return (
      <div className="p-4">
        <ErrorState error={me.error} onRetry={() => me.refetch()} />
      </div>
    );
  }
  return props.children;
}

/** Route dengan izin: tanpa izin → halaman 403 (bukan crash/halaman kosong). */
export function RequirePermission(props: { any: readonly Permission[]; children: ReactNode }) {
  const me = useMeQuery();
  if (!hasAny(me.data, props.any)) return <ForbiddenPage />;
  return props.children;
}
