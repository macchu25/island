import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('@react-three/fiber', () => ({ Canvas: ({ children }: { children: unknown }) => <div data-testid="canvas">{children as never}</div> }));
vi.mock('../src/monsters/MonsterModel', () => ({ MonsterModel: () => null }));
vi.mock('../src/api/client', async (orig) => ({ ...(await orig<typeof import('../src/api/client')>()), apiFetch: vi.fn() }));
import { apiFetch } from '../src/api/client';
import { BreedingPanel } from '../src/breeding/BreedingPanel';
import { DiscoveryOverlay } from '../src/breeding/DiscoveryOverlay';
import { ApiError } from '../src/api/client';
import { useUi } from '../src/state/ui';
import { ROOM_ACCENTS } from '../src/ui';

/*
 * The breeding room (style 4): the machine, the tray, the instruments, the action bar and the incubators.
 * breedingPanel.test.tsx, sessionList.test.tsx and discovery.test.tsx guard the copy and the behaviour; this file guards
 * the room's own pieces.
 */

const mocked = vi.mocked(apiFetch);
const monster = (chemicalId: string, color = '#112233') => ({ id: `m-${chemicalId}`, chemicalId, displayName: `Mon-${chemicalId}`, silhouette: 'orb', color, assetKey: chemicalId, rarity: 'common', blurb: '' });
const PRICES = {
  temperatureC: { '-78': 20, '25': 0, '200': 5, '450': 15, '1000': 40, '2500': 120 },
  pressureAtm: { '1': 0, '10': 10, '100': 40, '200': 80 },
  environment: { air: 0, water: 2, inert: 10 },
  activation: { none: 0, spark: 3, light: 3 },
  catalyst: { none: 0, Fe: 0, Pt: 0, V2O5: 0, MnO2: 0 },
};
const FURNACE = { id: 'furnace', name: 'Lò cao', price: 150, unlocks: { temperatureC: [1000, 2500] } };
const session = (id: string, readyInMs: number) => ({
  id, status: 'running', inputs: [{ chemicalId: 'h2', count: 2 }, { chemicalId: 'o2', count: 1 }],
  conditions: { temperatureC: 25, pressureAtm: 1, catalyst: 'none', environment: 'air', activation: 'spark' },
  readyAt: new Date(Date.now() + readyInMs).toISOString(),
});

function setup({ sessions = [] as unknown[], labs = [] as unknown[], onCollected = vi.fn() } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 200, inventory: [{ chemicalId: 'h2', count: 4 }, { chemicalId: 'o2', count: 2 }], products: [], sessions, extractor: { nextClaimAt: null } });
  qc.setQueryData(['catalog'], { chemicals: [{ id: 'h2', formula: 'H2' }, { id: 'o2', formula: 'O2' }], monsters: [monster('h2', '#aabbcc'), monster('o2')] });
  qc.setQueryData(['economy'], { conditionPrices: PRICES, floorPrices: {}, labs });
  qc.setQueryData(['labs'], { items: [] });
  qc.setQueryData(['sway-manifest', 'monsters'], []);
  render(<QueryClientProvider client={qc}><BreedingPanel onCollected={onCollected} /></QueryClientProvider>);
  return { onCollected };
}
const dialog = () => screen.getByRole('dialog', { name: 'Phòng lai tạo' });

beforeEach(() => { mocked.mockReset(); useUi.setState({ panel: 'breeding', selectedChemicalId: null, pulse: null }); });

it('is the full-screen breeding room with its own ultraviolet accent and scene', () => {
  setup();
  expect(dialog().style.getPropertyValue('--hud-rgb')).toBe(ROOM_ACCENTS.breeding.rgb);
  expect(ROOM_ACCENTS.breeding.rgb).not.toBe(ROOM_ACCENTS.market.rgb);
  expect(dialog().style.getPropertyValue('--room-backdrop')).toBe('url("/assets/rooms/breeding/backdrop.webp")');
  expect(screen.getByTestId('breeding-backdrop')).toContainElement(dialog());
});

it('empty pods are lit tanks with their letter and hint; a filled pod tints its tank and puts the letter on the plate', () => {
  setup();
  const a = screen.getByTestId('slot-A');
  expect(a).not.toHaveAttribute('data-filled');
  expect(a.querySelector('.hud-tank')).not.toHaveAttribute('data-off');
  expect(a.querySelector('.hud-tank-bubble')).not.toBeNull();
  expect(a.querySelector('.brd-pod-letter')).toHaveTextContent('A');
  expect(a).toHaveTextContent('Chọn quái bên dưới');
  expect(screen.getByTestId('slot-B')).toHaveTextContent('(không bắt buộc)');
  // The conduit is dark until pod A holds a monster.
  expect(dialog().querySelector('.brd-machine')).not.toHaveAttribute('data-flow');

  fireEvent.click(screen.getByTestId('pick-h2'));
  expect(a).toHaveAttribute('data-filled', '');
  const tank = a.querySelector<HTMLElement>('.hud-tank')!;
  expect(tank.style.getPropertyValue('--tank-tint')).toBe('#aabbcc');
  expect(tank.querySelector('.hud-tank-plate')).toHaveTextContent('A');
  expect(tank.querySelector('img')).toHaveAttribute('src', '/assets/monsters/thumbs/h2.png');
  expect(dialog().querySelector('.brd-machine')).toHaveAttribute('data-flow', '');
  // The controls of a pod sit outside the tank (the tank's glass is hidden from assistive tech).
  expect(within(a).getByRole('button', { name: 'Bỏ A' })).toBeInTheDocument();
  expect(within(a).getByRole('button', { name: 'Tăng A' })).toBeInTheDocument();
});

it('a picked tray card is pressed and shows the pod it sits in', () => {
  setup();
  fireEvent.click(screen.getByTestId('pick-h2'));
  fireEvent.click(screen.getByTestId('pick-o2'));
  expect(screen.getByTestId('pick-h2').querySelector('.brd-card-pod')).toHaveTextContent('A');
  expect(screen.getByTestId('pick-o2').querySelector('.brd-card-pod')).toHaveTextContent('B');
  // One picture per card, and the accessible name stays the old one.
  expect(screen.getByTestId('pick-h2').querySelectorAll('img')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Mon-h2 H₂, có 4' })).toHaveAttribute('aria-pressed', 'true');
});

it('conditions are instruments: one group each, chips with a lamp, a locked value keeps its lock and reason', () => {
  setup({ labs: [FURNACE] });
  for (const name of ['Nhiệt độ', 'Áp suất', 'Xúc tác', 'Môi trường', 'Kích hoạt']) {
    const group = screen.getByRole('group', { name });
    expect(group).toHaveClass('hud-instr');
    expect(group.querySelector('.hud-instr-screen svg')).not.toBeNull();
    expect(group.querySelector('.hud-instr-screen')).toHaveAttribute('aria-hidden', 'true');
  }
  const temp = screen.getByRole('group', { name: 'Nhiệt độ' });
  const hot = within(temp).getByRole('button', { name: /1000 °C/ });
  expect(hot).toBeDisabled();
  expect(hot).toHaveClass('hud-opt');
  expect(hot).toHaveTextContent('🔒');
  expect(hot).toHaveTextContent('Cần Lò cao');
  const room = within(temp).getByRole('button', { name: '25 °C' });
  expect(room).toHaveAttribute('aria-pressed', 'true');
  // The thermometer's column rises with the picked temperature.
  const column = () => temp.querySelector('rect')!.getAttribute('y');
  const before = Number(column());
  fireEvent.click(within(temp).getByRole('button', { name: '450 °C' }));
  expect(Number(column())).toBeLessThan(before);
  // The switch is thrown when an activation is picked.
  const act = screen.getByRole('group', { name: 'Kích hoạt' });
  const lever = () => act.querySelector('.brd-schem-needle')!.getAttribute('d');
  const off = lever();
  fireEvent.click(within(act).getByRole('button', { name: 'Tia lửa' }));
  expect(lever()).not.toBe(off);
});

it('the action bar holds the fee on a price tag and "Bắt đầu"', () => {
  setup();
  fireEvent.click(screen.getByRole('button', { name: 'Tia lửa' }));
  const fee = screen.getByTestId('breeding-fee');
  expect(fee).toHaveTextContent('Chi phí: 3 Xu');
  expect(fee.querySelector('.hud-tag')).toHaveTextContent('3 Xu');
  const start = screen.getByRole('button', { name: 'Bắt đầu' });
  expect(start).toHaveClass('hud-btn', 'hud-btn--primary');
  // Both sit in the room's action bar, outside the scrolling body.
  expect(fee.parentElement).toBe(start.closest('.hud-btn')!.parentElement!.parentElement);
});

it('incubators: free slots are hidden idle bays; a running session counts down, a ready one is mint and harvests', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    mocked.mockResolvedValue({ products: [{ chemicalId: 'h2', count: 1 }], newDiscoveries: [], firstDiscoveries: [] } as never);
    const { onCollected } = setup({ sessions: [session('s1', 5000), session('s2', -1000)] });
    const region = screen.getByRole('region', { name: 'Máy đang chạy' });
    const [running, ready] = within(region).getAllByTestId('session');
    expect(running!.querySelector('.hud-incub')).toHaveAttribute('data-state', 'running');
    expect(running).toHaveTextContent('2×H₂ + 1×O₂');
    expect(within(running!).getByText('00:05')).toBeInTheDocument();
    expect(within(running!).getByRole('button', { name: 'Thu hoạch' })).toBeDisabled();
    expect(running!.querySelector('.hud-tank-bubble')).not.toBeNull();
    expect(ready!.querySelector('.hud-incub')).toHaveAttribute('data-state', 'done');
    expect(ready!.querySelector('.hud-incub')).toHaveClass('hud-incub--done');
    expect(ready!.querySelector('.hud-light')).toHaveAttribute('data-tone', 'ok');
    expect(ready!.querySelector('.hud-tank')).toHaveAttribute('data-still', '');
    expect(ready!.querySelector('.hud-tank-bubble')).toBeNull();
    expect(within(ready!).getByText('Xong')).toBeInTheDocument();
    // The running one becomes ready on a later tick.
    act(() => { vi.advanceTimersByTime(6000); });
    expect(within(running!).getByRole('button', { name: 'Thu hoạch' })).toBeEnabled();
    expect(within(running!).getByText('Xong')).toBeInTheDocument();
    const harvest = within(ready!).getByRole('button', { name: 'Thu hoạch' });
    fireEvent.click(harvest);
    fireEvent.click(harvest);
    await waitFor(() => expect(onCollected).toHaveBeenCalledTimes(1));
    expect(mocked.mock.calls.filter((c) => String(c[0]).endsWith('/collect'))).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});

it('with no session there is no "Máy đang chạy" region, only two hidden idle bays', () => {
  setup();
  expect(screen.queryByRole('region', { name: 'Máy đang chạy' })).toBeNull();
  const idle = dialog().querySelectorAll('.hud-incub[data-state="idle"]');
  expect(idle).toHaveLength(2);
  expect(idle[0]!.closest('[aria-hidden="true"]')).not.toBeNull();
});

it('the result shows over the room: "Đóng" is focused, Escape closes only the result', () => {
  const qc = new QueryClient();
  qc.setQueryData(['catalog'], { chemicals: [{ id: 'h2o', formula: 'H2O' }], monsters: [monster('h2o')] });
  const onClose = vi.fn();
  const roomEscape = vi.fn();
  window.addEventListener('keydown', roomEscape);
  try {
    render(<QueryClientProvider client={qc}><DiscoveryOverlay onClose={onClose} result={{
      products: [{ chemicalId: 'h2o', count: 2 }], newDiscoveries: ['h2o'], firstDiscoveries: ['h2o'] }} /></QueryClientProvider>);
    const result = screen.getByRole('dialog', { name: 'Kết quả' });
    expect(result).toHaveClass('room-accent', 'fixed', 'z-40');
    expect(result.style.getPropertyValue('--hud-rgb')).toBe(ROOM_ACCENTS.breeding.rgb);
    expect(within(result).getByRole('button', { name: 'Đóng' })).toHaveFocus();
    expect(within(result).getByText('Người khám phá đầu tiên!')).toHaveClass('brd-badge--first');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(roomEscape).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener('keydown', roomEscape);
  }
});

it('when the result closes and the control that opened it is gone, focus goes back to the open room', () => {
  const qc = new QueryClient();
  qc.setQueryData(['catalog'], { chemicals: [], monsters: [] });
  const frame = document.createElement('div');
  frame.className = 'room-frame';
  frame.tabIndex = -1;
  const harvest = document.createElement('button');
  frame.appendChild(harvest);
  document.body.appendChild(frame);
  try {
    harvest.focus();
    const { unmount } = render(<QueryClientProvider client={qc}><DiscoveryOverlay onClose={() => {}} result={{
      products: [], newDiscoveries: [], firstDiscoveries: [] }} /></QueryClientProvider>);
    expect(screen.getByRole('button', { name: 'Đóng' })).toHaveFocus();
    harvest.remove();
    unmount();
    expect(frame).toHaveFocus();
  } finally {
    frame.remove();
  }
});

it('tray pictures load lazily and decode off the main thread', () => {
  setup();
  const img = screen.getByTestId('pick-h2').querySelector('img')!;
  expect(img).toHaveAttribute('loading', 'lazy');
  expect(img).toHaveAttribute('decoding', 'async');
});

it('"no reaction" is a neutral notice; a refused start is an error notice; the text is the same as before', async () => {
  mocked.mockResolvedValueOnce({ status: 'NO_REACTION' } as never);
  setup();
  fireEvent.click(screen.getByTestId('pick-h2'));
  fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
  const status = await screen.findByText('Không có phản ứng. Thử đổi điều kiện hoặc tỷ lệ.');
  expect(status).toHaveAttribute('role', 'status');
  expect(status.parentElement).toHaveClass('hud-note--info');
  expect(status.parentElement).not.toHaveClass('hud-note--err');
  mocked.mockRejectedValueOnce(new ApiError(409, 'SLOTS_FULL', 'x'));
  fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
  const error = await screen.findByText('Cả 2 máy đang chạy. Chờ một máy xong nhé.');
  expect(error.parentElement).toHaveClass('hud-note--err');
});

it('the result over the open room is modal: the room is inert, Tab stays on "Đóng", one Escape closes only the result', () => {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 200, inventory: [{ chemicalId: 'h2', count: 4 }], products: [], sessions: [], extractor: { nextClaimAt: null } });
  qc.setQueryData(['catalog'], { chemicals: [{ id: 'h2', formula: 'H2' }], monsters: [monster('h2')] });
  qc.setQueryData(['economy'], { conditionPrices: PRICES, floorPrices: {}, labs: [] });
  qc.setQueryData(['labs'], { items: [] });
  qc.setQueryData(['sway-manifest', 'monsters'], []);
  function Screen() {
    const [open, setOpen] = useState(true);
    return (
      <QueryClientProvider client={qc}>
        <BreedingPanel />
        {open && <DiscoveryOverlay onClose={() => setOpen(false)} result={{ products: [{ chemicalId: 'h2', count: 1 }], newDiscoveries: [], firstDiscoveries: [] }} />}
      </QueryClientProvider>
    );
  }
  render(<Screen />);
  const result = screen.getByRole('dialog', { name: 'Kết quả' });
  expect(result).toHaveAttribute('aria-modal', 'true');
  const close = within(result).getByRole('button', { name: 'Đóng' });
  expect(close).toHaveFocus();
  // The room and everything else behind the result are inert: its controls cannot take focus.
  fireEvent.click(screen.getByTestId('pick-h2'));
  const start = screen.getByTestId('breeding-backdrop').querySelector<HTMLElement>('.hud-btn--primary')!;
  expect(start).toHaveTextContent('Bắt đầu');
  expect(start.closest('[inert]')).not.toBeNull();
  expect(result.closest('[inert]')).toBeNull();
  // Tab and Shift+Tab from "Đóng" stay in the result (its only control).
  fireEvent.keyDown(close, { key: 'Tab' });
  expect(close).toHaveFocus();
  fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
  expect(close).toHaveFocus();
  // One Escape: the result closes, the room stays open and is no longer inert.
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: 'Kết quả' })).toBeNull();
  expect(useUi.getState().panel).toBe('breeding');
  expect(screen.getByTestId('breeding-backdrop').closest('[inert]')).toBeNull();
  expect(document.querySelector('[inert]')).toBeNull();
});
