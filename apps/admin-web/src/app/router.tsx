import type { ReactNode } from 'react';
import type { RouteObject } from 'react-router';
import { LoginPage } from '@/access/login.page';
import { AttendancePage } from '@/attendance/attendance.page';
import { ReviewPage } from '@/attendance/review.page';
import { SlotDetailPage } from '@/attendance/slot-detail.page';
import { SlotsPage } from '@/attendance/slots.page';
import { OverviewPage } from '@/recap/overview.page';
import { RecapPage } from '@/recap/recap.page';
import { AuthGuard, RequirePermission } from './auth-guard.component';
import { ComingSoonPage } from './coming-soon.page';
import { Layout } from './layout.component';
import { NAV, type NavItem } from './navigation';
import { NotFoundPage } from './not-found.page';

const guarded = (nav: NavItem, element: ReactNode) => (
  <RequirePermission any={nav.any}>{element}</RequirePermission>
);

/** Route aplikasi — dipakai createBrowserRouter (main.tsx) dan createMemoryRouter (tes). */
export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  {
    element: (
      <AuthGuard>
        <Layout />
      </AuthGuard>
    ),
    children: [
      { index: true, element: guarded(NAV.overview, <OverviewPage />) },
      { path: 'recap', element: guarded(NAV.recap, <RecapPage />) },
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
      {
        path: 'channels',
        element: guarded(NAV.channels, <ComingSoonPage title="Nomor WhatsApp" />),
      },
      {
        path: 'settings',
        element: guarded(NAV.settings, <ComingSoonPage title="Pengaturan" />),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
