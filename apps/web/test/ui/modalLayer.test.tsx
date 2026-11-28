import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { useModalLayer } from '../../src/ui';

/*
 * Two modal layers over a page (an island button and a HUD strip), opened in either order. The stack: the layer opened
 * last is the top; everything outside it is inert, lower layers included; Escape closes only the top.
 */
function Layer({ name, onClose }: { name: string; onClose(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const onKeyDown = useModalLayer(ref, onClose, () => close.current);
  return (
    <div ref={ref} role="dialog" aria-label={name} onKeyDown={onKeyDown}>
      <button ref={close} type="button">{`Đóng ${name}`}</button>
    </div>
  );
}

const api: { set: (open: string[]) => void } = { set: () => {} };
/** The DOM order is always a then b; the order they open in is the order they join `open`. */
function Page() {
  const [open, setOpen] = useState<string[]>([]);
  api.set = setOpen;
  const close = (n: string) => setOpen((o) => o.filter((x) => x !== n));
  return (
    <div>
      <button type="button" data-testid="island">island</button>
      <div data-testid="hud"><button type="button">hud</button></div>
      {['a', 'b'].filter((n) => open.includes(n)).map((n) => <Layer key={n} name={n} onClose={() => close(n)} />)}
    </div>
  );
}

const layer = (n: string) => screen.getByRole('dialog', { name: n, hidden: true });
const inert = (el: Element) => el.closest('[inert]') !== null;
const escape = () => act(() => { fireEvent.keyDown(window, { key: 'Escape' }); });

afterEach(() => document.querySelectorAll('[data-extra]').forEach((el) => el.remove()));

it.each([['a', 'b'], ['b', 'a']])('opened %s then %s: only the top is reachable; Escape closes the top, then the one below', (first, second) => {
  render(<Page />);
  act(() => api.set([first!]));
  act(() => api.set([first!, second!]));
  expect(inert(layer(second!))).toBe(false);
  expect(inert(layer(first!)), 'the lower layer is inert under the top').toBe(true);
  expect(inert(screen.getByTestId('island'))).toBe(true);
  expect(inert(screen.getByTestId('hud'))).toBe(true);
  expect(screen.getByRole('button', { name: `Đóng ${second}`, hidden: true })).toHaveFocus();

  escape();
  expect(screen.queryByRole('dialog', { name: second, hidden: true })).toBeNull();
  expect(layer(first!)).toBeInTheDocument();
  expect(inert(layer(first!))).toBe(false);
  expect(inert(screen.getByTestId('island')), 'the page stays inert under the remaining layer').toBe(true);
  // The top was opened from the lower layer's "Đóng": focus goes back there.
  expect(screen.getByRole('button', { name: `Đóng ${first}` })).toHaveFocus();

  escape();
  expect(screen.queryAllByRole('dialog', { hidden: true })).toHaveLength(0);
  expect(document.querySelector('[inert]')).toBeNull();
});

it('the lower layer closing first leaves the page inert under the top, and moves no focus', () => {
  render(<Page />);
  act(() => api.set(['a']));
  act(() => api.set(['a', 'b']));
  const top = screen.getByRole('button', { name: 'Đóng b' });
  act(() => api.set(['b']));
  expect(screen.queryByRole('dialog', { name: 'a', hidden: true })).toBeNull();
  expect(inert(screen.getByTestId('island'))).toBe(true);
  expect(inert(screen.getByTestId('hud'))).toBe(true);
  expect(inert(layer('b'))).toBe(false);
  expect(top).toHaveFocus();
  escape();
  expect(document.querySelector('[inert]')).toBeNull();
});

it('an element added to the page while a layer is open is inert too; it is released when the layer closes', async () => {
  render(<Page />);
  act(() => api.set(['a']));
  const late = document.createElement('div');
  late.dataset.extra = '';
  document.body.appendChild(late);
  // The MutationObserver reports after the current task.
  await act(async () => { await Promise.resolve(); });
  expect(late).toHaveAttribute('inert');
  escape();
  expect(late).not.toHaveAttribute('inert');
  expect(document.querySelector('[inert]')).toBeNull();
});

it('a layer added to the page before it registers (the observer ran first) is not left inert', async () => {
  render(<Page />);
  act(() => api.set(['a']));
  // A second layer's element arrives; the observer marks it before its own effect runs.
  const host = document.createElement('div');
  host.dataset.extra = '';
  document.body.appendChild(host);
  await act(async () => { await Promise.resolve(); });
  expect(host).toHaveAttribute('inert');
  const view = render(<Layer name="late" onClose={() => view.unmount()} />, { container: host });
  expect(inert(layer('late'))).toBe(false);
  expect(inert(layer('a')), 'the earlier layer is now under the top').toBe(true);
  expect(screen.getByRole('button', { name: 'Đóng late' })).toHaveFocus();
  escape();
  expect(inert(layer('a'))).toBe(false);
  expect(inert(host), 'the host is outside the remaining layer').toBe(true);
  escape();
  expect(document.querySelector('[inert]')).toBeNull();
});

it('closing the top: when its opener is inert (behind the layer below), focus goes to the layer below', () => {
  render(<Page />);
  act(() => api.set(['a']));
  // jsdom does not stop focus on an inert element, so the opener can be one behind the lower layer.
  const island = screen.getByTestId('island');
  island.focus();
  expect(inert(island)).toBe(true);
  act(() => api.set(['a', 'b']));
  escape();
  expect(screen.getByRole('button', { name: 'Đóng a' })).toHaveFocus();
  escape();
  expect(document.querySelector('[inert]')).toBeNull();
});

it('inert set by someone else is never touched', () => {
  render(<Page />);
  const hud = screen.getByTestId('hud');
  hud.setAttribute('inert', '');
  act(() => api.set(['a']));
  escape();
  expect(hud).toHaveAttribute('inert');
  hud.removeAttribute('inert');
});
