import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { TimePicker } from './time-picker.component';

function Wrap(props: { initial: string }) {
  const [v, setV] = useState(props.initial);
  return (
    <>
      <TimePicker id="t" value={v} onChange={setV} />
      <output>{v}</output>
    </>
  );
}

describe('TimePicker', () => {
  it('popup jam 00–23 & menit kelipatan 5; pilih menit menutup popup', async () => {
    render(<Wrap initial="" />);
    expect(screen.getByRole('button', { name: /Pilih jam/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Pilih jam/ }));
    const hours = await screen.findByRole('list', { name: 'Jam' });
    expect(within(hours).getAllByRole('button')).toHaveLength(24);
    expect(within(screen.getByRole('list', { name: 'Menit' })).getAllByRole('button')).toHaveLength(
      12,
    );
    await userEvent.click(within(hours).getByRole('button', { name: '14' }));
    expect(screen.getByRole('status')).toHaveTextContent('14:00');
    await userEvent.click(
      within(screen.getByRole('list', { name: 'Menit' })).getByRole('button', { name: '30' }),
    );
    expect(screen.getByRole('status')).toHaveTextContent('14:30');
    expect(screen.queryByRole('list', { name: 'Jam' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /14\.30/ })).toBeInTheDocument();
  });

  it('nilai terpilih ditandai', async () => {
    render(<Wrap initial="09:15" />);
    await userEvent.click(screen.getByRole('button', { name: /09\.15/ }));
    const hours = await screen.findByRole('list', { name: 'Jam' });
    expect(within(hours).getByRole('button', { name: '09' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
