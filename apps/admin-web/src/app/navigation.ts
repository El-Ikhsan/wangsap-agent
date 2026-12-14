import type { Permission } from '@recap/core';
import {
  Bot,
  BriefcaseBusiness,
  LayoutDashboard,
  type LucideIcon,
  MessageSquareWarning,
  MessagesSquare,
  Settings,
  Smartphone,
  Users,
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
  /** Alur rekrutmen: lowongan → slot → undangan → rekap (ala konsol cloud). */
  positions: {
    to: '/positions',
    label: 'Lowongan',
    icon: BriefcaseBusiness,
    any: ['recap:own', 'recap:all', 'invite:own', 'invite:all'],
  },
  conversations: {
    to: '/conversations',
    label: 'Percakapan',
    icon: MessagesSquare,
    any: ['review:own', 'review:all'],
  },
  review: {
    to: '/review',
    label: 'Antrean Review',
    icon: MessageSquareWarning,
    any: ['review:own', 'review:all'],
  },
  channels: {
    to: '/channels',
    label: 'Nomor WhatsApp',
    icon: Smartphone,
    any: ['health:own', 'health:all'],
  },
  assistant: { to: '/assistant', label: 'Asisten', icon: Bot, any: ['invite:own', 'invite:all'] },
  users: { to: '/users', label: 'Pengguna', icon: Users, any: ['users:manage'] },
  settings: { to: '/settings', label: 'Pengaturan', icon: Settings, any: ['settings:manage'] },
} as const satisfies Record<string, NavItem>;

export const NAV_ITEMS: readonly NavItem[] = Object.values(NAV);

/** Izin halaman slot (detail & undang) — tidak tampil sebagai menu, dibuka dari lowongan. */
export const SLOT_ACCESS = ['invite:own', 'invite:all'] as const satisfies readonly Permission[];
