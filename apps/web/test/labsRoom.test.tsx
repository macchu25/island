import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/api/client', async (orig) => ({ ...(await orig<typeof import('../src/api/client')>()), apiFetch: vi.fn() }));
import { apiFetch } from '../src/api/client';
import { LabsPanel } from '../src/labs/LabsPanel';
import { schematicFor } from '../src/labs/LabSchematic';
import { POWER, labState } from '../src/labs/labState';
import { useUi } from '../src/state/ui';
import { ROOM_ACCENTS } from '../src/ui';

/*
 * The labs room (style 4): which picture and which state each lab item gets. labsPanel.test.tsx guards the copy and the
 * buy behaviour; this file guards the room's own pieces.
 */

const mocked = vi.mocked(apiFetch);
const lab = (id: string, name: string, owned: boolean, useful: boolean) =>
  ({ id, kind: 'lab', name, opens: `Mở ${id}`, price: 100, owned, useful });
const cat = (code: string, owned: boolean, useful: boolean, price = 40) =>
  ({ id: `catalyst:${code}`, kind: 'catalyst', name: `Xúc tác ${code}`, opens: `Mở xúc tác ${code}`, price, owned, useful });
const ITEMS = [
  lab('furnace', 'Lò cao', true, true),
  lab('pressure', 'Buồng áp suất', false, true),
  lab('cold', 'Phòng lạnh', false, false),
  lab('electrolysis', 'Buồng điện phân', false, true),
  cat('Fe', true, true),
  cat('Pt', false, true, 80),
  cat('V2O5', false, false, 60),
  cat('MnO2', false, false),
];
const FE = { id: 'fe', chemicalId: 'fe', displayName: 'Ferro', rarity: 'common', silhouette: 'block', color: '#9aa3ad', assetKey: 'fe', blurb: '' };

function setup(items: unknown[] = ITEMS) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  qc.setQueryData(['catalog'], { chemicals: [], monsters: [FE] });
  qc.setQueryData(['labs'], { items });
  qc.setQueryData(['economy'], { labs: [] });
  qc.setQueryData(['sway-manifest', 'monsters'], []);
  render(<QueryClientProvider client={qc}><LabsPanel /></QueryClientProvider>);
}
const item = (name: string) => screen.getByRole('group', { name });

beforeEach(() => { mocked.mockReset(); useUi.setState({ panel: 'labs', selectedChemicalId: null, pulse: null }); });

it('maps owned / useful to the three states, and each state to how the machine looks', () => {
  expect(labState({ owned: true, useful: true })).toBe('owned');
  expect(labState({ owned: true, useful: false })).toBe('owned');
  expect(labState({ owned: false, useful: true })).toBe('buy');
  expect(labState({ owned: false, useful: false })).toBe('off');
  expect(POWER).toEqual({ owned: 'on', buy: 'standby', off: 'off' });
});

it('each machine id has its own blueprint; an unknown id gets the flask', () => {
  expect(['furnace', 'pressure', 'cold', 'electrolysis', 'x'].map(schematicFor)).toEqual(['furnace', 'pressure', 'cold', 'electrolysis', 'flask']);
});

it('the room is full screen with the labs accent and scene, and Escape closes it', () => {
  setup();
  const dialog = screen.getByRole('dialog', { name: 'Phòng thí nghiệm' });
  expect(dialog.style.getPropertyValue('--hud-rgb')).toBe(ROOM_ACCENTS.labs.rgb);
  expect(dialog.style.getPropertyValue('--room-backdrop')).toBe('url("/assets/rooms/labs/backdrop.webp")');
  expect(screen.getByTestId('labs-backdrop')).toContainElement(dialog);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(useUi.getState().panel).toBe('none');
});

it('machines: their blueprint, the state, the status light and the action', () => {
  setup();
  const devices = screen.getAllByTestId('lab-item').filter((el) => el.querySelector('[data-schematic]'));
  expect(devices.map((d) => d.querySelector('[data-schematic]')!.getAttribute('data-schematic'))).toEqual(['furnace', 'pressure', 'cold', 'electrolysis']);

  const owned = item('Lò cao');
  expect(owned).toHaveAttribute('data-state', 'owned');
  expect(owned).toHaveAttribute('data-power', 'on');
  expect(owned.querySelector('[data-schematic]')).toHaveAttribute('data-power', 'on');
  expect(owned.querySelector('.hud-light')).toHaveAttribute('data-tone', 'ok');
  expect(within(owned).getByText('Đã có')).toBeInTheDocument();
  expect(within(owned).queryByRole('button')).toBeNull();

  const buy = item('Buồng áp suất');
  expect(buy).toHaveAttribute('data-state', 'buy');
  expect(buy.querySelector('[data-schematic]')).toHaveAttribute('data-power', 'standby');
  expect(buy.querySelector('.hud-light')).toHaveAttribute('data-tone', 'standby');
  expect(within(buy).getByRole('button', { name: 'Mua (100 Xu)' })).toBeEnabled();

  const off = item('Phòng lạnh');
  expect(off).toHaveAttribute('data-state', 'off');
  expect(off.querySelector('[data-schematic]')).toHaveAttribute('data-power', 'off');
  // The locked treatment: the blueprint sits in the Silhouette (scan lines, lock badge).
  expect(off.querySelector('.hud-sealed > svg[data-schematic]')).not.toBeNull();
  expect(off.querySelector('.hud-light')).toHaveAttribute('data-tone', 'off');
  expect(within(off).getByText('Chưa dùng được')).toBeInTheDocument();
  expect(within(off).queryByRole('button')).toBeNull();
  // The screen is decorative: a machine reads as its name, what it opens and its state.
  expect(off.querySelector('.hud-device-screen')).toHaveAttribute('aria-hidden', 'true');
});

it('catalysts stand in specimen tanks on the rack: lit when owned or buyable, powered down and locked when not usable', () => {
  setup();
  const rack = document.querySelector('.lab-rack')!;
  expect(within(rack as HTMLElement).getAllByTestId('lab-item').map((el) => el.getAttribute('aria-label')))
    .toEqual(['Xúc tác Fe', 'Xúc tác Pt', 'Xúc tác V2O5', 'Xúc tác MnO2']);

  // Fe has a monster in the catalog: it floats in the lit tank, in the monster's colour.
  const fe = item('Xúc tác Fe');
  const feTank = fe.querySelector('.hud-tank') as HTMLElement;
  expect(feTank).not.toHaveAttribute('data-off');
  expect(feTank.style.getPropertyValue('--tank-tint')).toBe('#9aa3ad');
  expect(feTank.querySelector('img')).toHaveAttribute('src', '/assets/monsters/thumbs/fe.png');
  expect(feTank.querySelectorAll('.hud-tank-bubble').length).toBeGreaterThan(0);
  expect(fe.querySelector('.hud-light')).toHaveAttribute('data-tone', 'ok');
  expect(within(fe).getByText('Đã có')).toBeInTheDocument();

  // Pt has no monster: a drawn sample, no broken image request.
  const pt = item('Xúc tác Pt');
  expect(pt.querySelector('.hud-tank img')).toBeNull();
  expect(pt.querySelector('svg[data-sample="Pt"]')).not.toBeNull();
  expect(within(pt).getByRole('button', { name: 'Mua (80 Xu)' })).toBeInTheDocument();

  // Not usable: the tank is powered down (no bubbles) and the sample sits behind the lock.
  const v = item('Xúc tác V2O5');
  const vTank = v.querySelector('.hud-tank') as HTMLElement;
  expect(vTank).toHaveAttribute('data-off');
  expect(vTank.querySelectorAll('.hud-tank-bubble')).toHaveLength(0);
  expect(vTank.querySelector('.hud-sealed > svg[data-sample="V2O5"]')).not.toBeNull();
  expect(v.querySelector('.hud-light')).toHaveAttribute('data-tone', 'off');
  expect(within(v).getByText('Chưa dùng được')).toBeInTheDocument();
});

it('a locked catalyst with a monster shows the still picture behind the lock, never the sway', () => {
  setup([cat('Fe', false, false)]);
  const tank = item('Xúc tác Fe').querySelector('.hud-tank')!;
  expect(tank.querySelector('.hud-sealed > img')).toHaveAttribute('src', '/assets/monsters/thumbs/fe.png');
  expect(tank.querySelector('.hud-sway')).toBeNull();
});

it('with no catalysts there is no rack, and with no items the list is empty', () => {
  setup([lab('furnace', 'Lò cao', false, true)]);
  expect(document.querySelector('.lab-rack')).toBeNull();
  expect(screen.getAllByTestId('lab-item')).toHaveLength(1);
});

it('an empty list shows nothing but the room', () => {
  setup([]);
  expect(screen.getByRole('region', { name: 'Danh sách' })).toBeEmptyDOMElement();
  expect(screen.queryByText('Đang tải…')).toBeNull();
});
