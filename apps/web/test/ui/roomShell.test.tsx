import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { ROOM_ACCENTS, RoomShell } from '../../src/ui';

function room(props: Partial<Parameters<typeof RoomShell>[0]> = {}) {
  const onClose = vi.fn();
  render(
    <RoomShell name="Chợ" accent="market" onClose={onClose} {...props}>
      <p>Nội dung phòng</p>
      <button type="button">Bán</button>
    </RoomShell>,
  );
  return onClose;
}

it('is a dialog named by the room name, with the name on the sign', () => {
  room();
  const dialog = screen.getByRole('dialog', { name: 'Chợ' });
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  expect(within(dialog).getByRole('heading', { name: 'Chợ' })).toBeInTheDocument();
});

it('closes from the round close button "Đóng"', () => {
  const onClose = room();
  fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('closes on Escape', () => {
  const onClose = room();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('covers the whole screen: a click on the scene or its outer layer never closes it', async () => {
  const user = userEvent.setup();
  const onClose = room({ testId: 'market-backdrop', backdrop: '/rooms/market.webp' });
  await user.click(screen.getByText('Nội dung phòng'));
  await user.click(screen.getByRole('dialog', { name: 'Chợ' }));
  fireEvent.mouseDown(screen.getByTestId('market-backdrop'));
  fireEvent.click(screen.getByTestId('market-backdrop'));
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByTestId('market-backdrop').className).toContain('fixed');
  expect(screen.getByTestId('market-backdrop').className).toContain('inset-x-0');
});

it('moves focus into the room on open and returns it to the opener on close', async () => {
  const user = userEvent.setup();
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Mở chợ</button>
        {open && <RoomShell name="Chợ" accent="market" onClose={() => setOpen(false)}><button type="button">Bán</button></RoomShell>}
      </>
    );
  }
  render(<Harness />);
  await user.click(screen.getByRole('button', { name: 'Mở chợ' }));
  const dialog = screen.getByRole('dialog', { name: 'Chợ' });
  expect(dialog.contains(document.activeElement)).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Đóng' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Mở chợ' })).toHaveFocus();
});

it('renders its content on the deep-sea colour when no image URL is given', () => {
  room();
  expect(screen.getByText('Nội dung phòng')).toBeVisible();
  const dialog = screen.getByRole('dialog', { name: 'Chợ' });
  expect(dialog.outerHTML).not.toContain('url(');
});

it('sets the scene images as backgrounds only when their URLs are given', () => {
  room({ backdrop: '/rooms/market.webp', band: '/rooms/market-band.webp' });
  const html = screen.getByRole('dialog', { name: 'Chợ' }).outerHTML;
  expect(html).toContain('/rooms/market.webp');
  expect(html).toContain('/rooms/market-band.webp');
  expect(screen.getByText('Nội dung phòng')).toBeVisible();
});

it('renders tabs as role="tab" with aria-selected, and selecting calls onSelect', () => {
  const onOrders = vi.fn();
  room({
    tabs: [
      { id: 'sell', label: 'Thu mua', selected: true, onSelect: vi.fn() },
      { id: 'orders', label: 'Đơn hàng', selected: false, onSelect: onOrders },
    ],
  });
  expect(screen.getByRole('tablist')).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Thu mua' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tab', { name: 'Đơn hàng' })).toHaveAttribute('aria-selected', 'false');
  fireEvent.click(screen.getByRole('tab', { name: 'Đơn hàng' }));
  expect(onOrders).toHaveBeenCalledTimes(1);
});

it('shows an error strip as role="alert" only when there is an error', () => {
  room({ error: null });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  document.body.innerHTML = '';
  room({ error: 'Có lỗi, thử lại.' });
  expect(screen.getByRole('alert')).toHaveTextContent('Có lỗi, thử lại.');
});

it('renders the footer action bar', () => {
  room({ footer: <button type="button">Gửi quái</button> });
  expect(screen.getByRole('button', { name: 'Gửi quái' })).toBeInTheDocument();
});

it('wraps Tab from the last control to the first, and Shift+Tab from the first to the last', () => {
  room();
  const close = screen.getByRole('button', { name: 'Đóng' });
  const last = screen.getByRole('button', { name: 'Bán' });
  last.focus();
  fireEvent.keyDown(last, { key: 'Tab' });
  expect(close).toHaveFocus();
  fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
  expect(last).toHaveFocus();
});

it('stops listening for Escape once the room is gone', () => {
  const onClose = vi.fn();
  const { unmount } = render(<RoomShell name="Chợ" accent="market" onClose={onClose}><p>x</p></RoomShell>);
  unmount();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(onClose).not.toHaveBeenCalled();
});

it('puts the room accent on the frame as colour channels', () => {
  room();
  const dialog = screen.getByRole('dialog', { name: 'Chợ' });
  const accent = ROOM_ACCENTS.market;
  expect(dialog.style.getPropertyValue('--hud-rgb')).toBe(accent.rgb);
  expect(dialog.style.getPropertyValue('--hud-bright-rgb')).toBe(accent.bright);
  expect(dialog.style.getPropertyValue('--hud-pale-rgb')).toBe(accent.pale);
  expect(dialog.style.getPropertyValue('--hud-ink')).toBe(accent.ink);
  expect(dialog.style.getPropertyValue('--title')).toBe(accent.title);
  expect(dialog).toHaveClass('room-frame');
});
