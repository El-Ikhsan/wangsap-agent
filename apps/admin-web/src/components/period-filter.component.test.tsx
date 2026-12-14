import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import type { Period } from '@/lib/period';
import { PeriodFilter } from './period-filter.component';

function Wrap(props: { initial: Period; marked?: string[] }) {
  const [p, setP] = useState(props.initial);
  return (
    <>
      <PeriodFilter
        id="period"
        period={p}
        onChange={setP}
        markedDays={props.marked ? new Set(props.marked) : undefined}
        markedLabel="Ada jadwal interview"
      />
      <output>{`${p.date_from}..${p.date_to}`}</output>
    </>
  );
}

describe('PeriodFilter', () => {
  it('mode Bulan: pilih bulan penuh, geser dengan panah, lompat lewat kisi bulan', async () => {
    render(<Wrap initial={{ date_from: '2026-12-10', date_to: '2026-12-20' }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Bulan' }));
    expect(screen.getByRole('status')).toHaveTextContent('2026-12-01..2026-12-31');

    await userEvent.click(screen.getByRole('button', { name: 'Bulan berikutnya' }));
    expect(screen.getByRole('status')).toHaveTextContent('2027-01-01..2027-01-31');

    await userEvent.click(screen.getByRole('button', { name: /Januari 2027/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Feb' }));
    expect(screen.getByRole('status')).toHaveTextContent('2027-02-01..2027-02-28');
  });

  it('periode satu bulan penuh dibuka langsung dalam mode Bulan', () => {
    render(<Wrap initial={{ date_from: '2026-11-01', date_to: '2026-11-30' }} />);
    expect(screen.getByRole('button', { name: 'Bulan' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /November 2026/ })).toBeInTheDocument();
  });

  it('mode Tanggal: tanggal yang punya jadwal diberi warna + keterangan', async () => {
    render(
      <Wrap initial={{ date_from: '2026-12-10', date_to: '2026-12-20' }} marked={['2026-12-03']} />,
    );
    await userEvent.click(screen.getByRole('button', { name: /10 Des 2026/ }));
    expect(await screen.findByText('Ada jadwal interview')).toBeInTheDocument();
    const marked = document.querySelector('[data-day="2026-12-03"]');
    const plain = document.querySelector('[data-day="2026-12-04"]');
    expect(marked?.className).toContain('bg-emerald-500/15');
    expect(plain?.className).not.toContain('bg-emerald-500/15');
  });
});
