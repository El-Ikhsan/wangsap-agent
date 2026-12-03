import { lazy, type ReactNode, Suspense } from 'react';
import type { RouteObject } from 'react-router';
import { AuthGuard, RequirePermission } from './auth-guard.component';
import { Layout } from './layout.component';
import { NAV, type NavItem } from './navigation';
import { NotFoundPage } from './not-found.page';

/** Halaman dimuat per route (code-splitting); Suspense ada di Layout & di route /login. */
const LoginPage = lazy(() => import('@/access/login.page').then((m) => ({ default: m.LoginPage })));
const AttendancePage = lazy(() =>
  import('@/attendance/attendance.page').then((m) => ({ default: m.AttendancePage })),
);
const ReviewPage = lazy(() =>
  import('@/attendance/review.page').then((m) => ({ default: m.ReviewPage })),
);
const SlotDetailPage = lazy(() =>
  import('@/attendance/slot-detail.page').then((m) => ({ default: m.SlotDetailPage })),
);
const SlotsPage = lazy(() =>
  import('@/attendance/slots.page').then((m) => ({ default: m.SlotsPage })),
);
const ChannelsPage = lazy(() =>
  import('@/channels/channels.page').then((m) => ({ default: m.ChannelsPage })),
);
const AssistantPage = lazy(() =>
  import('@/messaging/assistant.page').then((m) => ({ default: m.AssistantPage })),
);
const ConversationsPage = lazy(() =>
  import('@/messaging/conversations.page').then((m) => ({ default: m.ConversationsPage })),
);
const UsersPage = lazy(() => import('@/access/users.page').then((m) => ({ default: m.UsersPage })));
const SettingsPage = lazy(() =>
  import('@/settings/settings.page').then((m) => ({ default: m.SettingsPage })),
);
const OverviewPage = lazy(() =>
  import('@/recap/overview.page').then((m) => ({ default: m.OverviewPage })),
);
const RecapPage = lazy(() => import('@/recap/recap.page').then((m) => ({ default: m.RecapPage })));

const guarded = (nav: NavItem, element: ReactNode) => (
  <RequirePermission any={nav.any}>{element}</RequirePermission>
);

/** Route aplikasi — dipakai createBrowserRouter (main.tsx) dan createMemoryRouter (tes). */
export const routes: RouteObject[] = [
  {
    path: '/login',
    element: (
      <Suspense fallback={null}>
        <LoginPage />
      </Suspense>
    ),
  },
  {
    element: (
      <AuthGuard>
        <Layout />
      </AuthGuard>
    ),
    children: [
      { index: true, element: guarded(NAV.overview, <OverviewPage />) },
      { path: 'recap', element: guarded(NAV.recap, <RecapPage />) },
      { path: 'conversations', element: guarded(NAV.conversations, <ConversationsPage />) },
      {
        path: 'conversations/:id',
        element: guarded(NAV.conversations, <ConversationsPage />),
      },
      { path: 'review', element: guarded(NAV.review, <ReviewPage />) },
      { path: 'slots', element: guarded(NAV.slots, <SlotsPage />) },
      { path: 'slots/:id', element: guarded(NAV.slots, <SlotDetailPage />) },
      {
        path: 'slots/:id/attendance',
        element: (
          <RequirePermission any={['attendance:own', 'attendance:all']}>
            <AttendancePage />
          </RequirePermission>
        ),
      },
      { path: 'channels', element: guarded(NAV.channels, <ChannelsPage />) },
      { path: 'assistant', element: guarded(NAV.assistant, <AssistantPage />) },
      { path: 'users', element: guarded(NAV.users, <UsersPage />) },
      { path: 'settings', element: guarded(NAV.settings, <SettingsPage />) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
