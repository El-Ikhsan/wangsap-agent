import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '@/testing/render';
import { useRescheduleMutation } from './slots.query';

const INV = '00000000-0000-4000-8000-0000000001a0';

describe('useRescheduleMutation', () => {
  it('pindah lowongan: `position` ikut terkirim bersama jadwal baru', async () => {
    const { calls } = mockApi({
      [`POST /api/invitations/${INV}/reschedule`]: {
        status: 201,
        body: { invitation_id: 'new', slot_id: 'slot' },
      },
    });
    const qc = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children);
    const { result } = renderHook(() => useRescheduleMutation(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        invitationId: INV,
        starts_at: '2099-01-05T09:00:00+07:00',
        position: 'A',
      }),
    );
    expect(calls.find((c) => c.path.endsWith('/reschedule'))?.body).toEqual({
      starts_at: '2099-01-05T09:00:00+07:00',
      position: 'A',
    });
  });
});
