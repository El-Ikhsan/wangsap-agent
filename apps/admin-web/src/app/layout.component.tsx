import {
  ChevronDown,
  KeyRound,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  UserPen,
} from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { hasAny, ROLE_LABEL, useLogoutMutation, useMeQuery } from '@/access/auth.query';
import { ChangePasswordDialog } from '@/access/change-password-dialog.component';
import { ProfileDialog } from '@/access/profile-dialog.component';
import { LoadingState } from '@/components/loading-state.component';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { useInboxSummaryQuery } from '@/messaging/conversations.query';
import { NAV, NAV_ITEMS, type NavItem } from './navigation';

/** Menu di bagian bawah rel (seperti Pengaturan & profil di WhatsApp Web). */
const BOTTOM_NAV: readonly string[] = [NAV.users.to, NAV.settings.to];

function NavItemLink(props: { item: NavItem; compact: boolean; onNavigate?: () => void }) {
  const { item, compact } = props;
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      onClick={props.onNavigate}
      title={compact ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'relative flex items-center rounded-full text-sm font-medium outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-[3px] focus-visible:ring-ring/50',
          compact ? 'size-10 justify-center' : 'h-10 gap-3 px-3',
          isActive && 'bg-sidebar-accent text-foreground [&_svg]:stroke-[2.4]',
          !isActive && 'text-muted-foreground hover:text-foreground',
        )
      }
    >
      <item.icon className="size-5 shrink-0" aria-hidden />
      <span className={cn(compact ? 'sr-only' : 'min-w-0 flex-1 truncate')}>{item.label}</span>
      {item.to === NAV.conversations.to && <InboxBadge compact={compact} />}
    </NavLink>
  );
}

/** Menu utama. `compact` = rel ikon (sidebar diciutkan), seperti WhatsApp Web. */
function NavList(props: { compact?: boolean; onNavigate?: () => void }) {
  const { data: me } = useMeQuery();
  const compact = props.compact ?? false;
  const items = NAV_ITEMS.filter((i) => hasAny(me, i.any));
  const top = items.filter((i) => !BOTTOM_NAV.includes(i.to));
  const bottom = items.filter((i) => BOTTOM_NAV.includes(i.to));
  return (
    <nav
      aria-label="Menu utama"
      className={cn('flex min-h-0 flex-1 flex-col gap-1', compact && 'items-center')}
    >
      {top.map((item) => (
        <NavItemLink key={item.to} item={item} compact={compact} onNavigate={props.onNavigate} />
      ))}
      {bottom.length > 0 && <div className="mt-auto" />}
      {bottom.map((item) => (
        <NavItemLink key={item.to} item={item} compact={compact} onNavigate={props.onNavigate} />
      ))}
    </nav>
  );
}

/**
 * Badge menu Percakapan: hijau ala WhatsApp = review belum dilihat; bila semua sudah dilihat
 * tetapi belum selesai → kuning = jumlah review yang masih menunggu.
 */
function InboxBadge(props: { compact?: boolean }) {
  const { data } = useInboxSummaryQuery();
  if (!data?.attention && !data?.unseen) return null;
  const fresh = data.unseen > 0;
  const n = fresh ? data.unseen : data.attention;
  return (
    <span
      className={cn(
        'grid min-w-5 place-items-center rounded-full px-1.5 text-xs font-semibold text-white',
        fresh ? 'bg-emerald-500' : 'bg-amber-500',
        // Rel ikon: gelembung kecil di pojok ikon, seperti WhatsApp Web.
        props.compact
          ? 'absolute -right-0.5 -top-0.5 h-[18px] min-w-[18px] px-1 text-[10px] ring-2 ring-sidebar'
          : 'ml-auto h-5',
      )}
    >
      <span aria-hidden>{n > 99 ? '99+' : n}</span>
      <span className="sr-only">{fresh ? `${n} review belum dilihat` : `${n} perlu tindakan`}</span>
    </span>
  );
}

const BASE_TITLE = 'Recruiter Recap';

/**
 * Notif review belum dilihat di semua halaman: jumlahnya di judul tab "(2) Recruiter Recap",
 * dan toast setiap kali ada review baru (seperti notif chat masuk WhatsApp).
 */
function ReviewNotifier() {
  const { data } = useInboxSummaryQuery();
  const navigate = useNavigate();
  const prev = useRef<number | null>(null);
  const unseen = data?.unseen;

  useEffect(() => {
    document.title = unseen ? `(${unseen}) ${BASE_TITLE}` : BASE_TITLE;
    return () => {
      document.title = BASE_TITLE;
    };
  }, [unseen]);

  useEffect(() => {
    if (unseen === undefined) return;
    // Muat pertama tidak memicu toast — hanya kenaikan sesudahnya.
    if (prev.current !== null && unseen > prev.current) {
      toast.info(`Review baru: ${unseen} chat belum dilihat`, {
        id: 'review-unseen',
        action: {
          label: 'Lihat',
          onClick: () => navigate(NAV.conversations.to),
        },
      });
    }
    prev.current = unseen;
  }, [unseen, navigate]);
  return null;
}

/** Inisial nama untuk avatar bulat (seperti foto profil di WhatsApp Web). */
const initials = (name: string | undefined) =>
  (name ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || '?';

/**
 * Menu akun: profil, ganti password, keluar. `avatar` = tombol bulat di bawah rel (desktop);
 * tanpa itu = nama & role di header (HP).
 */
function AccountMenu(props: { avatar?: { expanded: boolean } }) {
  const { data: me } = useMeQuery();
  const logout = useLogoutMutation();
  const [dialog, setDialog] = useState<'profile' | 'password' | null>(null);
  const close = (o: boolean) => !o && setDialog(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {props.avatar ? (
            <button
              type="button"
              aria-label="Profil & akun"
              title={props.avatar.expanded ? undefined : me?.name}
              className={cn(
                'flex items-center gap-3 rounded-full text-left outline-none hover:bg-sidebar-accent focus-visible:ring-[3px] focus-visible:ring-ring/50',
                props.avatar.expanded ? 'w-full p-1 pr-3' : 'p-1',
              )}
            >
              <span
                aria-hidden
                className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-600 text-xs font-semibold text-white"
              >
                {initials(me?.name)}
              </span>
              {props.avatar.expanded && (
                <span className="min-w-0 text-xs font-medium leading-tight">
                  <span className="block truncate">{me?.email}</span>
                </span>
              )}
            </button>
          ) : (
            <Button
              variant="ghost"
              className="h-auto min-w-0 gap-2 px-2 py-1"
              aria-label="Menu akun"
            >
              <span className="min-w-0 text-right leading-tight">
                <span className="block truncate text-sm font-medium">{me?.name}</span>
                <span className="block text-xs font-normal text-muted-foreground">
                  {me ? (ROLE_LABEL[me.role] ?? me.role) : ''}
                </span>
              </span>
              <ChevronDown className="size-4 shrink-0" aria-hidden />
            </Button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align={props.avatar ? 'start' : 'end'}
          side={props.avatar ? 'right' : 'bottom'}
          className="w-56"
        >
          {props.avatar && (
            <DropdownMenuLabel className="truncate">
              {me?.name}
              <span className="block text-xs font-normal text-muted-foreground">
                {me ? (ROLE_LABEL[me.role] ?? me.role) : ''}
              </span>
            </DropdownMenuLabel>
          )}
          <DropdownMenuLabel className="truncate font-normal text-muted-foreground">
            {me?.email}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setDialog('profile')}>
            <UserPen /> Edit profil
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog('password')}>
            <KeyRound /> Ganti password
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={logout.isPending} onSelect={() => logout.mutate()}>
            <LogOut /> Keluar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ProfileDialog open={dialog === 'profile'} onOpenChange={close} />
      <ChangePasswordDialog open={dialog === 'password'} onOpenChange={close} />
    </>
  );
}

const EXPANDED_KEY = 'recap.sidebar.expanded';

/** Sidebar diciutkan (rel ikon) secara bawaan; pilihan diingat per browser. */
function useSidebarExpanded() {
  const [expanded, setExpanded] = useState(() => {
    try {
      return localStorage.getItem(EXPANDED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setExpanded((v) => {
      try {
        localStorage.setItem(EXPANDED_KEY, v ? '0' : '1');
      } catch {
        // penyimpanan diblokir browser → cukup untuk sesi ini
      }
      return !v;
    });
  return [expanded, toggle] as const;
}

/**
 * Tata letak ala WhatsApp Web: rel ikon ramping di kiri (bisa dilebarkan untuk menampilkan
 * nama menu), avatar akun di bawah. HP: header + menu laci.
 */
export function Layout() {
  const [open, setOpen] = useState(false);
  const [expanded, toggleExpanded] = useSidebarExpanded();
  const { data: me } = useMeQuery();
  const canReview = hasAny(me, NAV.conversations.any);
  // Percakapan memenuhi layar seperti WhatsApp Web (tanpa batas lebar & padding).
  const fullBleed = useLocation().pathname.startsWith(NAV.conversations.to);

  return (
    <div className="flex min-h-svh">
      {canReview && <ReviewNotifier />}
      <aside
        aria-label="Sidebar"
        className={cn(
          'sticky top-0 hidden h-svh shrink-0 flex-col gap-2 border-r bg-sidebar py-3 transition-[width] duration-200 md:flex',
          expanded ? 'w-56 px-3' : 'w-16 items-center px-2',
        )}
      >
        <div className={cn('flex items-center gap-2', expanded ? 'justify-between pl-3' : '')}>
          {expanded && <span className="truncate font-semibold">Recruiter Recap</span>}
          <Button
            variant="ghost"
            size="icon"
            className="size-10 shrink-0 rounded-full text-muted-foreground"
            aria-label={expanded ? 'Ciutkan menu' : 'Lebarkan menu'}
            aria-expanded={expanded}
            title={expanded ? 'Ciutkan menu' : 'Lebarkan menu'}
            onClick={toggleExpanded}
          >
            {expanded ? <PanelLeftClose /> : <PanelLeftOpen />}
          </Button>
        </div>
        <NavList compact={!expanded} />
        <div className={cn('border-t pt-2', expanded ? '' : 'flex justify-center')}>
          <AccountMenu avatar={{ expanded }} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur md:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Buka menu">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-72 flex-col bg-sidebar p-3">
              <SheetHeader className="px-3">
                <SheetTitle>Recruiter Recap</SheetTitle>
              </SheetHeader>
              <NavList onNavigate={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <AccountMenu />
          </div>
        </header>
        <main
          className={cn(
            'w-full flex-1',
            fullBleed ? 'flex min-h-0 flex-col' : 'mx-auto max-w-6xl p-3 sm:p-4 md:p-6',
          )}
        >
          <Suspense fallback={<LoadingState rows={4} label="Memuat halaman…" />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
