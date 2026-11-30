import type { Permission } from '@recap/core';
import {
  CalendarClock,
  ClipboardList,
  LayoutDashboard,
  type LucideIcon,
  MessageSquareWarning,
  Settings,
  Smartphone,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Menu tampil bila user punya SALAH SATU izin ini. */
  any: readonly Permission[];
}

/** Peta menu ↔ izin (satu sumber untuk menu & penjaga route). */
export const NAV = {
  overview: {
    to: '/',
    label: 'Ringkasan',
    icon: LayoutDashboard,
    any: ['recap:own', 'recap:all'],
  },
  recap: { to: '/recap', label: 'Rekap', icon: ClipboardList, any: ['recap:own', 'recap:all'] },
  review: {
    to: '/review',
    label: 'Antrean Review',
    icon: MessageSquareWarning,
    any: ['review:own', 'review:all'],
  },
  slots: {
    to: '/slots',
    label: 'Jadwal & Undangan',
    icon: CalendarClock,
    any: ['invite:own', 'invite:all'],
  },
  channels: {
    to: '/channels',
    label: 'Nomor WhatsApp',
    icon: Smartphone,
    any: ['health:own', 'health:all'],
  },
  settings: { to: '/settings', label: 'Pengaturan', icon: Settings, any: ['settings:manage'] },
} as const satisfies Record<string, NavItem>;

export const NAV_ITEMS: readonly NavItem[] = Object.values(NAV);
