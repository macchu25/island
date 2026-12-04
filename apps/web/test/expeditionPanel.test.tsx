import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/api/client', async (orig) => ({ ...(await orig<typeof import('../src/api/client')>()), apiFetch: vi.fn() }));
import { ApiError, apiFetch } from '../src/api/client';
import { ExpeditionPanel } from '../src/expeditions/ExpeditionPanel';
import { useUi } from '../src/state/ui';

const mocked = vi.mocked(apiFetch);
const monster = (chemicalId: string) => ({ id: `m-${chemicalId}`, chemicalId, displayName: `Mon-${chemicalId}`, silhouette: 'orb', color: '#112233', assetKey: chemicalId, rarity: 'common', blurb: '' });
const place = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: `Nơi ${id}`, drops: [{ chemicalId: 'sio2', count: 4 }], durationS: 600, fee: 0, permitPrice: 0, bonusHabitat: 'metal', unlocked: true,
  rule: { kind: 'none' }, ruleText: '', reason: '', ...over,
});
const places = [
  place('sand'), place('salt'), place('iron', { fee: 10 }), place('copper', { fee: 10 }),
  place('air', { permitPrice: 60, unlocked: false, fee: 20 }), place('well', { permitPrice: 80, unlocked: false }),
  place('gold', { permitPrice: 150, unlocked: false }), place('volcano', { permitPrice: 100, unlocked: false }),
];
const trip = (id: string, readyInMs: number, over: Record<string, unknown> = {}) => ({ id, placeId: 'sand', chemicalId: 'h2', status: 'running', startedAt: new Date().toISOString(), readyAt: new Date(Date.now() + readyInMs).toISOString(), result: [], optionId: null, ...over });

function setup(trips: unknown[] = [], coins = 100, opts: { places?: unknown[]; labs?: string[] } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins, inventory: [{ chemicalId: 'fe', count: 2 }, { chemicalId: 'h2', count: 4 }], products: [], sessions: [], extractor: { nextClaimAt: null } });
  qc.setQueryData(['catalog'], {
    chemicals: [
      { id: 'fe', formula: 'Fe', name: 'Sắt', kind: 'element', family: 'transition-metal', phaseAt25C: 'solid' },
      { id: 'h2', formula: 'H2', name: 'Hydro', kind: 'element', family: 'nonmetal', phaseAt25C: 'gas' },
      { id: 'sio2', formula: 'SiO2', name: 'Cát', kind: 'compound', family: 'oxide', phaseAt25C: 'solid' },
    ],
    monsters: [monster('fe'), monster('h2'), monster('sio2')],
  });
  qc.setQueryData(['expeditions'], { places: opts.places ?? places, trips });
  qc.setQueryData(['labs'], { items: [
    { id: 'cold', kind: 'lab', name: 'Phòng lạnh', opens: '-78 °C', price: 60, owned: (opts.labs ?? []).includes('cold'), useful: true },
    { id: 'pressure', kind: 'lab', name: 'Buồng áp suất', opens: '100 atm', price: 120, owned: (opts.labs ?? []).includes('pressure'), useful: true },
  ] });
  render(<QueryClientProvider client={qc}><ExpeditionPanel /></QueryClientProvider>);
}

beforeEach(() => { mocked.mockReset(); useUi.setState({ panel: 'expedition', selectedChemicalId: null, pulse: null }); });

it('renders 8 places; locked ones show the permit price', () => {
  setup();
  expect(screen.getByRole('dialog', { name: 'Bến khai thác' })).toBeInTheDocument();
  expect(screen.getAllByTestId('place')).toHaveLength(8);
  expect(screen.getByRole('button', { name: 'Mua giấy phép · 60 Xu' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Mua giấy phép · 150 Xu' })).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Gửi quái' })).toHaveLength(4);
});

it('picking shows the yield with +50% on a habitat match, and sending posts and closes the picker', async () => {
  mocked.mockResolvedValue({ trip: trip('t1', 600_000), coins: 100 });
  setup();
  fireEvent.click(within(screen.getAllByTestId('place')[0]!).getByRole('button', { name: 'Gửi quái' }));
  const fe = screen.getByTestId('pick-fe');
  expect(fe).toHaveTextContent('+50%');
  expect(fe).toHaveTextContent('6');
  expect(screen.getByTestId('pick-h2')).not.toHaveTextContent('+50%');
  fireEvent.click(fe);
  await waitFor(() => expect(screen.queryByTestId('pick-fe')).toBeNull());
  const call = mocked.mock.calls.find((c) => c[0] === '/api/expeditions')!;
  expect(JSON.parse((call[2] as { body: string }).body)).toEqual({ placeId: 'sand', chemicalId: 'fe' });
});

it('buying a permit posts the place id', async () => {
  mocked.mockResolvedValue({ placeId: 'air', coins: 40 });
  setup();
  fireEvent.click(screen.getByRole('button', { name: 'Mua giấy phép · 60 Xu' }));
  await waitFor(() => expect(mocked.mock.calls.some((c) => c[0] === '/api/permits')).toBe(true));
  const call = mocked.mock.calls.find((c) => c[0] === '/api/permits')!;
  expect(JSON.parse((call[2] as { body: string }).body)).toEqual({ placeId: 'air' });
});

it('shows a refusal in its own words', async () => {
  mocked.mockRejectedValue(new ApiError(409, 'INSUFFICIENT_COINS', 'x'));
  setup();
  fireEvent.click(screen.getByRole('button', { name: 'Mua giấy phép · 60 Xu' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Không đủ Xu.'));
});

it('a ready trip shows Nhận, a running one a countdown', async () => {
  mocked.mockResolvedValue({ returned: { chemicalId: 'h2', count: 1 }, products: [{ chemicalId: 'sio2', count: 4 }], newDiscoveries: [] });
  setup([trip('t1', -1000), trip('t2', 90_000)]);
  const rows = screen.getAllByTestId('trip');
  expect(within(rows[0]!).getByRole('button', { name: 'Nhận' })).toBeEnabled();
  expect(rows[1]).toHaveTextContent('01:30');
  expect(within(rows[1]!).queryByRole('button', { name: 'Nhận' })).toBeNull();
  fireEvent.click(within(rows[0]!).getByRole('button', { name: 'Nhận' }));
  await waitFor(() => expect(mocked.mock.calls.some((c) => c[0] === '/api/expeditions/t1/collect')).toBe(true));
});

it('collecting the last trip shows what came back and what is new to the Codex', async () => {
  const body = { returned: { chemicalId: 'fe', count: 1 }, products: [{ chemicalId: 'sio2', count: 6 }], newDiscoveries: ['sio2'] };
  // The refetch after collect sees no running trip, so the trip row goes away.
  mocked.mockImplementation(async (path: string) => (path === '/api/expeditions' ? { places, trips: [] } : body) as never);
  setup([trip('t1', -1000)]);
  fireEvent.click(within(screen.getByTestId('trip')).getByRole('button', { name: 'Nhận' }));
  const line = await screen.findByTestId('trip-result');
  expect(line).toHaveTextContent('Nhận về: Mon-fe, +6 SiO₂');
  expect(line).toHaveTextContent('Khám phá mới: SiO₂');
  await waitFor(() => expect(screen.queryByTestId('trip')).toBeNull());
  expect(screen.getByTestId('trip-result')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Ẩn kết quả' }));
  expect(screen.queryByTestId('trip-result')).toBeNull();
});

it('a collect with nothing new shows no discovery line', async () => {
  mocked.mockResolvedValue({ returned: { chemicalId: 'h2', count: 1 }, products: [{ chemicalId: 'sio2', count: 4 }], newDiscoveries: [] });
  setup([trip('t1', -1000)]);
  fireEvent.click(within(screen.getByTestId('trip')).getByRole('button', { name: 'Nhận' }));
  const line = await screen.findByTestId('trip-result');
  expect(line).toHaveTextContent('Nhận về: Mon-h2, +4 SiO₂');
  expect(line).not.toHaveTextContent('Khám phá mới');
});

it.each([
  ['SLOTS_FULL', 'Đã hết chỗ: tối đa 2 chuyến.'],
  ['PLACE_LOCKED', 'Nơi này cần giấy phép.'],
])('%s shows its own message', async (code, text) => {
  mocked.mockRejectedValue(new ApiError(409, code as never, 'x'));
  setup();
  fireEvent.click(within(screen.getAllByTestId('place')[0]!).getByRole('button', { name: 'Gửi quái' }));
  fireEvent.click(screen.getByTestId('pick-h2'));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text));
});

// ---- place rules ----
const opt = (id: string, label: string, chemicalId: string, count: number, durationS: number, fee: number) => ({ id, label, drops: [{ chemicalId, count }], durationS, fee });
const seam = place('iron', {
  name: 'Mỏ sắt', fee: 10, durationS: 900, drops: [{ chemicalId: 'sio2', count: 5 }],
  rule: { kind: 'choice', options: [opt('red', 'Vỉa đỏ', 'sio2', 5, 900, 10), opt('black', 'Vỉa đen', 'fe', 3, 1800, 25)] },
  ruleText: 'Chọn vỉa đỏ hoặc vỉa đen.', reason: 'Sắt có hai loại quặng: quặng đỏ và quặng đen.',
});
const tower = place('air', { name: 'Tháp tách khí', fee: 20, rule: { kind: 'lab', labId: 'cold', drops: [{ chemicalId: 'sio2', count: 7 }] }, ruleText: 'Có Phòng lạnh: Ar và Ne gấp đôi.', reason: 'Không khí được làm lạnh.' });
const volcano = place('volcano', { name: 'Miệng núi lửa', bonusHabitat: 'noble', rule: { kind: 'gate', match: { phase: 'solid' } }, ruleText: 'Chỉ quái thể rắn được vào.', reason: 'Miệng núi lửa rất nóng.' });
const river = place('gold', { name: 'Sông đãi vàng', bonusHabitat: 'noble', rule: { kind: 'sender', match: { chemicalIds: ['h2'] } }, ruleText: 'Gửi quái Hydro: +50%.', reason: 'Lý do.' });
const open = (i = 0) => fireEvent.click(within(screen.getAllByTestId('place')[i]!).getByRole('button', { name: 'Gửi quái' }));

it('every place shows its rule and its reason', () => {
  setup([], 100, { places: [seam, place('sand')] });
  const rule = screen.getByTestId('rule-iron');
  expect(rule).toHaveTextContent('Chọn chuyến');
  expect(rule).toHaveTextContent('Chọn vỉa đỏ hoặc vỉa đen.');
  expect(rule).toHaveTextContent('Sắt có hai loại quặng: quặng đỏ và quặng đen.');
  expect(screen.queryByTestId('rule-sand')).toBeNull(); // no rule text in the data: no line
});

it('a choice place: the first option is chosen; choosing the other changes the preview and what is sent', async () => {
  mocked.mockResolvedValue({ trip: trip('t1', 600_000), coins: 75 });
  setup([], 100, { places: [seam] });
  open();
  expect(screen.getByTestId('option-red')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('option-black')).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByTestId('trip-summary')).toHaveTextContent('5×SiO₂ · 15 phút · phí 10 Xu');
  expect(screen.getByTestId('pick-h2')).toHaveTextContent('5×SiO₂');
  fireEvent.click(screen.getByTestId('option-black'));
  expect(screen.getByTestId('option-black')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('trip-summary')).toHaveTextContent('3×Fe · 30 phút · phí 25 Xu');
  expect(screen.getByTestId('pick-h2')).toHaveTextContent('3×Fe');
  expect(screen.getByTestId('pick-fe')).toHaveTextContent('4×Fe'); // metal sender at a metal place: floor(3 * 1.5)
  expect(screen.getByTestId('pick-fe')).toHaveTextContent('+50%');
  fireEvent.click(screen.getByTestId('pick-h2'));
  await waitFor(() => expect(mocked.mock.calls.some((c) => c[0] === '/api/expeditions')).toBe(true));
  const call = mocked.mock.calls.find((c) => c[0] === '/api/expeditions')!;
  expect(JSON.parse((call[2] as { body: string }).body)).toEqual({ placeId: 'iron', chemicalId: 'h2', optionId: 'black' });
});

it('a choice place sends the first option when nothing was clicked', async () => {
  mocked.mockResolvedValue({ trip: trip('t1', 600_000), coins: 90 });
  setup([], 100, { places: [seam] });
  open();
  fireEvent.click(screen.getByTestId('pick-h2'));
  await waitFor(() => expect(mocked.mock.calls.some((c) => c[0] === '/api/expeditions')).toBe(true));
  expect(JSON.parse((mocked.mock.calls.find((c) => c[0] === '/api/expeditions')![2] as { body: string }).body)).toEqual({ placeId: 'iron', chemicalId: 'h2', optionId: 'red' });
});

it('a lab place without the lab says what the lab would do and previews the base drops', () => {
  setup([], 100, { places: [tower] });
  open();
  expect(screen.getByTestId('lab-hint')).toHaveTextContent('Có Phòng lạnh sẽ mang về nhiều hơn.');
  expect(screen.getByTestId('pick-h2')).toHaveTextContent('4×SiO₂');
});

it('a lab place with the lab says so and previews the lab drops', () => {
  setup([], 100, { places: [tower], labs: ['cold'] });
  open();
  expect(screen.getByTestId('lab-hint')).toHaveTextContent('Đang dùng Phòng lạnh.');
  expect(screen.getByTestId('trip-summary')).toHaveTextContent('7×SiO₂');
  expect(screen.getByTestId('pick-h2')).toHaveTextContent('7×SiO₂');
});

it('a gated monster cannot be picked and says why', () => {
  setup([], 100, { places: [volcano] });
  open();
  const h2 = screen.getByTestId('pick-h2');
  expect(h2).toBeDisabled();
  expect(h2).toHaveTextContent('Chỉ quái thể rắn được vào.');
  fireEvent.click(h2);
  expect(mocked.mock.calls.some((c) => c[0] === '/api/expeditions')).toBe(false);
  expect(screen.getByTestId('pick-fe')).toBeEnabled();
  expect(screen.getByTestId('pick-fe')).toHaveTextContent('4×SiO₂');
});

it('a sender rule shows +50% on the matching monster only', () => {
  setup([], 100, { places: [river] });
  open();
  expect(screen.getByTestId('pick-h2')).toHaveTextContent('6×SiO₂');
  expect(screen.getByTestId('pick-h2')).toHaveTextContent('+50%');
  expect(screen.getByTestId('pick-fe')).not.toHaveTextContent('+50%');
});

it('a trip row names its option; a trip without one does not', () => {
  setup([trip('t1', 90_000, { placeId: 'iron', optionId: 'black' }), trip('t2', 90_000, { placeId: 'iron' })], 100, { places: [seam] });
  const rows = screen.getAllByTestId('trip');
  expect(rows[0]).toHaveTextContent('Mỏ sắt · Vỉa đen · H₂');
  expect(rows[1]).toHaveTextContent('Mỏ sắt · H₂');
  expect(rows[1]).not.toHaveTextContent('Vỉa');
});

it.each([
  ['UNKNOWN_OPTION', 'Không có phương án này.'],
  ['SENDER_NOT_ALLOWED', 'Quái này không vào được nơi này.'],
])('%s shows its own message', async (code, text) => {
  mocked.mockRejectedValue(new ApiError(409, code as never, 'x'));
  setup();
  open();
  fireEvent.click(screen.getByTestId('pick-h2'));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text));
});
