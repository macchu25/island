import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/api/client', async (orig) => ({ ...(await orig<typeof import('../src/api/client')>()), apiFetch: vi.fn(() => new Promise(() => {})) }));
import { ARC_MIN_SCALE, arcScale, CommandFan, fanOffsets, NAV } from '../src/hud/CommandFan';
import { Hud } from '../src/hud/Hud';
import { useUi } from '../src/state/ui';

const LABELS = ['Lai tạo', 'Chợ', 'Khai thác', 'Xưởng', 'Thí nghiệm', 'Codex', 'Bảng tuần hoàn', 'Cài đặt'];
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();

/** Ready to collect: 2 sessions (one done, one 'ready'), 1 job, 3 trips; plus one of each still running. */
function client(ready = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const past = ready ? -60_000 : 60_000;
  qc.setQueryData(['me'], {
    player: { id: 'p', email: 'e', displayName: 'MinhKhoa' }, coins: 200, inventory: [], products: [], extractor: { nextClaimAt: null },
    sessions: [
      { id: 's1', status: 'running', inputs: [], conditions: {}, readyAt: iso(past) },
      { id: 's2', status: 'ready', inputs: [], conditions: {}, readyAt: iso(past) },
      { id: 's3', status: 'running', inputs: [], conditions: {}, readyAt: iso(600_000) },
      { id: 's4', status: 'collected', inputs: [], conditions: {}, readyAt: iso(-600_000) },
    ],
  });
  qc.setQueryData(['workshop'], { products: [], jobs: [
    { id: 'j1', productId: 'can', status: 'running', startedAt: iso(-600_000), readyAt: iso(past) },
    { id: 'j2', productId: 'can', status: 'running', startedAt: iso(-60_000), readyAt: iso(600_000) },
  ] });
  qc.setQueryData(['expeditions'], { places: [], trips: [
    { id: 't1', placeId: 'a', chemicalId: 'h2', status: 'running', startedAt: iso(-600_000), readyAt: iso(past), result: [] },
    { id: 't2', placeId: 'a', chemicalId: 'h2', status: 'running', startedAt: iso(-600_000), readyAt: iso(past), result: [] },
    { id: 't3', placeId: 'a', chemicalId: 'h2', status: 'running', startedAt: iso(-600_000), readyAt: iso(past), result: [] },
    { id: 't4', placeId: 'a', chemicalId: 'h2', status: 'running', startedAt: iso(-60_000), readyAt: iso(600_000), result: [] },
  ] });
  qc.setQueryData(['catalog'], { chemicals: [], monsters: [] });
  qc.setQueryData(['quests'], { quests: [] });
  return qc;
}

const onSettings = vi.fn();
function fan(qc = client()) {
  return render(<QueryClientProvider client={qc}><CommandFan onSettings={onSettings} /></QueryClientProvider>);
}
const items = () => within(document.querySelector('.hud-fan') as HTMLElement).getAllByRole('button', { hidden: true });

beforeEach(() => {
  onSettings.mockClear();
  act(() => useUi.setState({ panel: 'none', behind: 'none' }));
});
afterEach(() => vi.useRealTimers());

it('closed: one round command button "Mở menu", not expanded; the fan is out of reach (inert)', () => {
  fan();
  const b = screen.getByRole('button', { name: 'Mở menu' });
  expect(b).toHaveAttribute('aria-expanded', 'false');
  expect(document.querySelector('.hud-fan')).toHaveAttribute('inert');
  // Only the command button is reachable: every item sits inside the inert list.
  expect(items()).toHaveLength(8);
  for (const i of items()) expect(i.closest('[inert]')).not.toBeNull();
  expect(b.closest('[inert]')).toBeNull();
});

it('opening: "Đóng menu", expanded, the 8 items in order named by their labels, focus on the first', async () => {
  fan();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Mở menu' }));
  const b = screen.getByRole('button', { name: 'Đóng menu' });
  expect(b).toHaveAttribute('aria-expanded', 'true');
  expect(document.querySelector('.hud-fan')).not.toHaveAttribute('inert');
  expect(items().map((i) => i.querySelector('.hud-fan-label')!.textContent)).toEqual(LABELS);
  for (const name of LABELS) expect(screen.getByRole('button', { name })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Lai tạo' })).toHaveFocus();
  expect(b.getAttribute('aria-controls')).toBe(document.querySelector('.hud-fan')!.id);
});

it('the 7 room buttons keep the top bar\'s names and order; Cài đặt is last', () => {
  expect(NAV.map((n) => n.label)).toEqual(LABELS.slice(0, 7));
  expect(NAV.map((n) => n.panel)).toEqual(['breeding', 'market', 'expedition', 'workshop', 'labs', 'codex', 'table']);
});

it('arrow keys, Home and End move between the items (and wrap)', async () => {
  fan();
  const u = userEvent.setup();
  await u.click(screen.getByRole('button', { name: 'Mở menu' }));
  await u.keyboard('{ArrowDown}');
  expect(screen.getByRole('button', { name: 'Chợ' })).toHaveFocus();
  await u.keyboard('{ArrowRight}');
  expect(screen.getByRole('button', { name: 'Khai thác' })).toHaveFocus();
  await u.keyboard('{ArrowUp}{ArrowLeft}{ArrowUp}');
  expect(screen.getByRole('button', { name: 'Cài đặt' })).toHaveFocus();
  await u.keyboard('{ArrowDown}');
  expect(screen.getByRole('button', { name: 'Lai tạo' })).toHaveFocus();
  await u.keyboard('{End}');
  expect(screen.getByRole('button', { name: 'Cài đặt' })).toHaveFocus();
  await u.keyboard('{Home}');
  expect(screen.getByRole('button', { name: 'Lai tạo' })).toHaveFocus();
});

it('Escape closes the fan and gives focus back to the command button', async () => {
  fan();
  const u = userEvent.setup();
  await u.click(screen.getByRole('button', { name: 'Mở menu' }));
  await u.keyboard('{Escape}');
  const b = screen.getByRole('button', { name: 'Mở menu' });
  expect(b).toHaveAttribute('aria-expanded', 'false');
  expect(b).toHaveFocus();
});

it('a click outside the fan closes it; the X closes it too', async () => {
  const { container } = render(
    <QueryClientProvider client={client()}><div><p data-testid="outside">island</p><CommandFan onSettings={onSettings} /></div></QueryClientProvider>,
  );
  const u = userEvent.setup();
  await u.click(screen.getByRole('button', { name: 'Mở menu' }));
  fireEvent.pointerDown(screen.getByTestId('outside'));
  expect(screen.getByRole('button', { name: 'Mở menu' })).toHaveAttribute('aria-expanded', 'false');
  await u.click(screen.getByRole('button', { name: 'Mở menu' }));
  // A press inside the fan keeps it open.
  fireEvent.pointerDown(container.querySelector('.hud-fan-label')!);
  expect(screen.getByRole('button', { name: 'Đóng menu' })).toBeInTheDocument();
  await u.click(screen.getByRole('button', { name: 'Đóng menu' }));
  expect(screen.getByRole('button', { name: 'Mở menu' })).toHaveFocus();
});

it.each(NAV.map((n) => [n.label, n.panel] as const))('choosing %s opens its room, closes the fan, and the command button holds focus first', async (label, panel) => {
  fan();
  const u = userEvent.setup();
  await u.click(screen.getByRole('button', { name: 'Mở menu' }));
  let focusAtOpen: Element | null = null;
  const off = useUi.subscribe((s) => { if (s.panel === panel) focusAtOpen = document.activeElement; });
  await u.click(screen.getByRole('button', { name: label }));
  off();
  expect(useUi.getState().panel).toBe(panel);
  const b = screen.getByRole('button', { name: 'Mở menu' });
  expect(focusAtOpen, 'focus when the room opens (it becomes the room\'s opener)').toBe(b);
  expect(onSettings).not.toHaveBeenCalled();
});

it('Cài đặt opens the settings panel (the callback) and closes the fan', async () => {
  fan();
  const u = userEvent.setup();
  await u.click(screen.getByRole('button', { name: 'Mở menu' }));
  await u.click(screen.getByRole('button', { name: 'Cài đặt' }));
  expect(onSettings).toHaveBeenCalledTimes(1);
  expect(useUi.getState().panel).toBe('none');
  expect(screen.getByRole('button', { name: 'Mở menu' })).toHaveFocus();
});

it('pips: ready sessions, workshop jobs and trips, as digits in the description; none at 0; the total on the closed button', async () => {
  fan();
  const b = screen.getByRole('button', { name: 'Mở menu' });
  expect(b).toHaveAccessibleDescription('6');
  expect(document.querySelector('.hud-cmd-pip')).toHaveTextContent('6');
  await userEvent.setup().click(b);
  expect(screen.getByRole('button', { name: 'Lai tạo' })).toHaveAccessibleDescription('2');
  expect(screen.getByRole('button', { name: 'Xưởng' })).toHaveAccessibleDescription('1');
  expect(screen.getByRole('button', { name: 'Khai thác' })).toHaveAccessibleDescription('3');
  for (const name of ['Chợ', 'Thí nghiệm', 'Codex', 'Bảng tuần hoàn', 'Cài đặt']) {
    expect(screen.getByRole('button', { name })).toHaveAccessibleDescription('');
  }
  // Pips are mint, hidden from assistive tech (the description carries them), and not part of the name.
  for (const p of document.querySelectorAll('.hud-pip')) expect(p).toHaveAttribute('aria-hidden', 'true');
  // Open: the command button shows no total.
  expect(screen.getByRole('button', { name: 'Đóng menu' })).toHaveAccessibleDescription('');
  expect(document.querySelector('.hud-cmd-pip')).toBeNull();
});

it('nothing ready: no pip anywhere; a row becomes ready on the 1 s clock', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  vi.setSystemTime(new Date('2026-12-03T10:00:00Z'));
  fan(client(false));
  expect(screen.getByRole('button', { name: 'Mở menu' })).toHaveAccessibleDescription('');
  expect(document.querySelectorAll('.hud-pip')).toHaveLength(0);
  // 61 s later the 60 s rows (2 sessions, 1 job, 3 trips) are due.
  act(() => vi.advanceTimersByTime(61_000));
  expect(screen.getByRole('button', { name: 'Mở menu' })).toHaveAccessibleDescription('6');
});

it('in the HUD: while the fan is open the right column is dimmed and inert; it comes back on close', async () => {
  render(<QueryClientProvider client={client()}><Hud room="none" onCollected={() => {}} onSettings={onSettings} /></QueryClientProvider>);
  const right = [document.querySelector('.hud-slot-ext')!, document.querySelector('.hud-slot-quests')!];
  for (const el of right) expect(el).not.toHaveAttribute('inert');
  const u = userEvent.setup();
  await u.click(screen.getByRole('button', { name: 'Mở menu' }));
  for (const el of right) {
    expect(el).toHaveAttribute('inert');
    expect(el).toHaveAttribute('data-dim', 'true');
  }
  // The running rows (left) stay usable.
  expect(document.querySelector('.hud-slot-runs')).not.toHaveAttribute('inert');
  await u.keyboard('{Escape}');
  for (const el of right) expect(el).not.toHaveAttribute('inert');
});

it('focus leaving the fan by keyboard closes it and stays where it went; a window blur or a move inside keeps it open', async () => {
  render(
    <QueryClientProvider client={client()}><div><button type="button">row</button><CommandFan onSettings={onSettings} /></div></QueryClientProvider>,
  );
  const u = userEvent.setup();
  await u.click(screen.getByRole('button', { name: 'Mở menu' }));
  // Between the items: still open.
  await u.keyboard('{ArrowDown}');
  expect(screen.getByRole('button', { name: 'Đóng menu' })).toHaveAttribute('aria-expanded', 'true');
  // The window loses focus (no element gets it): still open.
  fireEvent.focusOut(document.activeElement!, { relatedTarget: null });
  expect(screen.getByRole('button', { name: 'Đóng menu' })).toBeInTheDocument();
  // Focus goes to a control outside: closed, and focus is not pulled back.
  const row = screen.getByRole('button', { name: 'row' });
  act(() => row.focus());
  expect(screen.getByRole('button', { name: 'Mở menu' })).toHaveAttribute('aria-expanded', 'false');
  expect(row).toHaveFocus();
});

it('in the HUD: Shift+Tab from the open fan to a running row closes the fan and gives the right column back', async () => {
  render(<QueryClientProvider client={client()}><Hud room="none" onCollected={() => {}} onSettings={onSettings} /></QueryClientProvider>);
  const u = userEvent.setup();
  await u.click(screen.getByRole('button', { name: 'Mở menu' }));
  expect(document.querySelector('.hud-slot-ext')).toHaveAttribute('inert');
  await u.tab({ shift: true });
  const at = document.activeElement!;
  expect(document.querySelector('.hud-cmd-wrap')!.contains(at)).toBe(false);
  expect(document.querySelector('.hud-slot-runs')!.contains(at)).toBe(true);
  expect(screen.getByRole('button', { name: 'Mở menu' })).toHaveAttribute('aria-expanded', 'false');
  expect(document.querySelector('.hud-slot-ext')).not.toHaveAttribute('inert');
  expect(document.querySelector('.hud-slot-quests')).not.toHaveAttribute('inert');
  expect(at).toHaveFocus();
});

it('the arc fits the screen: scale 1 at 1080 px, smaller on a short screen, never below the minimum; 8 items top to bottom', () => {
  expect(arcScale(968)).toBe(1);
  expect(arcScale(623)).toBeCloseTo((623 - 56) / 715, 5);
  expect(arcScale(200)).toBe(ARC_MIN_SCALE);
  const at1 = fanOffsets(8, 1);
  // The mockup's positions (stage px from the button centre at 1920 x 1080).
  expect(at1[0]).toEqual({ x: -75, y: -715 });
  expect(at1[7]).toEqual({ x: -131, y: -74 });
  for (let i = 1; i < 8; i++) expect(at1[i]!.y).toBeGreaterThan(at1[i - 1]!.y);
  // Neighbours stay more than one 64 px button apart at the scale of a 720 px screen.
  const at720 = fanOffsets(8, arcScale(623));
  for (let i = 1; i < 8; i++) expect(Math.hypot(at720[i]!.x - at720[i - 1]!.x, at720[i]!.y - at720[i - 1]!.y)).toBeGreaterThan(64);
});
