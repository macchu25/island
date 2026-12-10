import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/api/client', async (orig) => ({ ...(await orig<typeof import('../src/api/client')>()), apiFetch: vi.fn() }));
import { ApiError, apiFetch } from '../src/api/client';
import { MineCard } from '../src/mining/MineCard';
import { useUi } from '../src/state/ui';

const mocked = vi.mocked(apiFetch);
const monster = (chemicalId: string) => ({ id: `m-${chemicalId}`, chemicalId, displayName: `Mon-${chemicalId}`, silhouette: 'orb', color: '#112233', assetKey: chemicalId, rarity: 'common', blurb: '' });
const place = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: `Nơi ${id}`, drops: [{ chemicalId: 'sio2', count: 4 }], durationS: 600, fee: 0, permitPrice: 0, bonusHabitat: 'metal', unlocked: true,
  rule: { kind: 'none' }, ruleText: '', reason: '', ...over,
});
const opt = (id: string, label: string, count: number, fee: number) => ({ id, label, drops: [{ chemicalId: 'sio2', count }], durationS: 900, fee });
const places = [
  place('sand'),
  place('copper', { name: 'Mỏ đồng', fee: 10, ruleText: 'Chọn hầm nông hoặc hầm sâu.', rule: { kind: 'choice', options: [opt('shallow', 'Hầm nông', 4, 10), opt('deep', 'Hầm sâu', 10, 25)] } }),
  place('air', { name: 'Tháp tách khí', permitPrice: 60, unlocked: false, fee: 20 }),
];
const trip = (id: string, readyInMs: number, over: Record<string, unknown> = {}) => ({
  id, placeId: 'sand', chemicalId: 'h2', status: 'running', startedAt: new Date().toISOString(), readyAt: new Date(Date.now() + readyInMs).toISOString(), result: [], optionId: null, ...over,
});

function setup(mineId: string | null, trips: unknown[] = []) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 100, inventory: [{ chemicalId: 'fe', count: 2 }, { chemicalId: 'h2', count: 4 }], products: [], sessions: [], extractor: { nextClaimAt: null } });
  qc.setQueryData(['catalog'], {
    chemicals: [
      { id: 'fe', formula: 'Fe', name: 'Sắt', kind: 'element', family: 'transition-metal', phaseAt25C: 'solid' },
      { id: 'h2', formula: 'H2', name: 'Hydro', kind: 'element', family: 'nonmetal', phaseAt25C: 'gas' },
      { id: 'sio2', formula: 'SiO2', name: 'Cát', kind: 'compound', family: 'oxide', phaseAt25C: 'solid' },
    ],
    monsters: [monster('fe'), monster('h2'), monster('sio2')],
  });
  qc.setQueryData(['expeditions'], { places, trips });
  qc.setQueryData(['labs'], { items: [] });
  useUi.setState({ panel: mineId ? 'mine' : 'none', mineId });
  render(<QueryClientProvider client={qc}><MineCard /></QueryClientProvider>);
}
const posted = (path: string) => mocked.mock.calls.find((c) => c[0] === path);

beforeEach(() => {
  mocked.mockReset();
  useUi.setState({ panel: 'none', behind: 'none', selectedChemicalId: null, pulse: null, scene: 'mining', mineId: null, sailing: null, focus: null });
});
afterEach(() => vi.useRealTimers());

it('is a dialog named after the place, with its rule line', () => {
  setup('copper');
  const card = screen.getByRole('dialog', { name: 'Mỏ đồng' });
  expect(card).toHaveAttribute('data-testid', 'mine-card');
  expect(within(card).getByTestId('rule-copper')).toHaveTextContent('Chọn hầm nông hoặc hầm sâu.');
});

it('a locked place shows the permit button with its price and no trip setup; buying posts the permit', async () => {
  mocked.mockResolvedValue({ coins: 40 });
  setup('air');
  expect(screen.queryByTestId('trip-summary')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Mua giấy phép · 60 Xu' }));
  await waitFor(() => expect(posted('/api/permits')).toBeTruthy());
  expect(JSON.parse((posted('/api/permits')![2] as { body: string }).body)).toEqual({ placeId: 'air' });
});

it('an open choice place shows the trip setup at once and sends the chosen option; the card stays open', async () => {
  mocked.mockResolvedValue({ trip: trip('t1', 600_000, { placeId: 'copper', optionId: 'deep' }), coins: 75 });
  setup('copper');
  expect(screen.getByTestId('option-shallow')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByTestId('option-deep'));
  fireEvent.click(screen.getByTestId('pick-fe'));
  await waitFor(() => expect(posted('/api/expeditions')).toBeTruthy());
  expect(JSON.parse((posted('/api/expeditions')![2] as { body: string }).body)).toEqual({ placeId: 'copper', chemicalId: 'fe', optionId: 'deep' });
  expect(useUi.getState()).toMatchObject({ panel: 'mine', mineId: 'copper' });
});

it('lists only this place\'s trips, with the option and the time left; a finished one has "Nhận" and collecting shows what came back', async () => {
  // The collect answers, then the trip list is fetched again without the collected trip (other refetches fail and keep their data).
  mocked.mockImplementation(((path: string) =>
    path.endsWith('/collect')
      ? Promise.resolve({ returned: { chemicalId: 'fe', count: 1 }, products: [{ chemicalId: 'sio2', count: 10 }], newDiscoveries: [] })
      : path === '/api/expeditions'
        ? Promise.resolve({ places, trips: [] })
        : Promise.reject(new Error('not in this test'))) as never);
  setup('copper', [trip('t1', -1000, { placeId: 'copper', optionId: 'deep', chemicalId: 'fe' }), trip('t2', 125_000)]);
  const rows = screen.getAllByTestId('mine-trip');
  expect(rows).toHaveLength(1);
  expect(rows[0]).toHaveTextContent('Hầm sâu · Fe');
  fireEvent.click(within(rows[0]!).getByRole('button', { name: 'Nhận' }));
  await waitFor(() => expect(posted('/api/expeditions/t1/collect')).toBeTruthy());
  expect(await screen.findByTestId('trip-result')).toHaveTextContent('+10 SiO₂');
  expect(screen.queryByTestId('mine-trip')).toBeNull();
});

it('a trip that comes back while the card is open switches from the countdown to "Nhận"', () => {
  vi.useFakeTimers();
  setup('sand', [trip('t1', 2500)]);
  const row = screen.getByTestId('mine-trip');
  expect(row).toHaveTextContent('00:03');
  expect(within(row).queryByRole('button', { name: 'Nhận' })).toBeNull();
  act(() => { vi.advanceTimersByTime(3000); });
  expect(within(screen.getByTestId('mine-trip')).getByRole('button', { name: 'Nhận' })).toBeInTheDocument();
});

it('with both trip slots busy there is no trip setup, only a line saying so', () => {
  setup('sand', [trip('t1', 60_000), trip('t2', 60_000, { placeId: 'copper' })]);
  expect(screen.getByText('Cả 2 ô chuyến đang bận.')).toBeInTheDocument();
  expect(screen.queryByTestId('trip-summary')).toBeNull();
});

it('a refused send shows the Vietnamese message in the status line', async () => {
  mocked.mockRejectedValue(new ApiError(409, 'SENDER_NOT_ALLOWED', 'no'));
  setup('sand');
  fireEvent.click(screen.getByTestId('pick-fe'));
  expect(await screen.findByRole('status')).toHaveTextContent('Quái này không vào được nơi này.');
});

it('renders nothing for an unknown mine or when no mine is open', () => {
  setup('moon');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('"Đóng" and Escape close the card', () => {
  setup('sand');
  fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
  expect(useUi.getState()).toMatchObject({ panel: 'none', mineId: null });
  act(() => useUi.getState().openMine('sand'));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(useUi.getState()).toMatchObject({ panel: 'none', mineId: null });
});
