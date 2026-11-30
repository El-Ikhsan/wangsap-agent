import { LogOut, Menu } from 'lucide-react';
import { Suspense, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { hasAny, ROLE_LABEL, useLogoutMutation, useMeQuery } from '@/access/auth.query';
import { LoadingState } from '@/components/loading-state.component';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { NAV_ITEMS } from './navigation';

function NavList(props: { onNavigate?: () => void }) {
  const { data: me } = useMeQuery();
  const items = NAV_ITEMS.filter((i) => hasAny(me, i.any));
  return (
    <nav aria-label="Menu utama" className="grid gap-1">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          onClick={props.onNavigate}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium outline-none hover:bg-sidebar-accent focus-visible:ring-[3px] focus-visible:ring-ring/50',
              isActive && 'bg-sidebar-accent',
            )
          }
        >
          <item.icon className="size-4" aria-hidden />
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

/** Sidebar (desktop) / drawer (HP) + header berisi user, role, tombol keluar. */
export function Layout() {
  const { data: me } = useMeQuery();
  const logout = useLogoutMutation();
  const [open, setOpen] = useState(false);

  return (
    <div className="flex min-h-svh">
      <aside className="hidden w-60 shrink-0 border-r bg-sidebar p-3 md:block">
        <p className="px-3 pb-4 pt-1 font-semibold">Recruiter Recap</p>
        <NavList />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label="Buka menu">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 bg-sidebar p-3">
              <SheetHeader className="px-3">
                <SheetTitle>Recruiter Recap</SheetTitle>
              </SheetHeader>
              <NavList onNavigate={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <div className="min-w-0 text-right leading-tight">
              <p className="truncate text-sm font-medium">{me?.name}</p>
              <p className="text-xs text-muted-foreground">
                {me ? (ROLE_LABEL[me.role] ?? me.role) : ''}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => logout.mutate()}
              disabled={logout.isPending}
            >
              <LogOut /> <span className="hidden sm:inline">Keluar</span>
              <span className="sr-only sm:hidden">Keluar</span>
            </Button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-3 sm:p-4 md:p-6">
          <Suspense fallback={<LoadingState rows={4} label="Memuat halaman…" />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
