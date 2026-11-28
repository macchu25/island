import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

// The 3D scene is not drawn in jsdom: the canvas is a marker element.
vi.mock('@react-three/fiber', () => ({ Canvas: () => <div data-testid="canvas" /> }));
vi.mock('@react-three/drei', () => ({ OrbitControls: () => null }));
vi.mock('../src/monsters/MonsterModel', () => ({ MonsterModel: () => null }));
vi.mock('../src/three/LocalEnvironment', () => ({ LocalEnvironment: () => null }));
import { resetPlayerCache } from '../src/api/queries';
import { CodexPanel } from '../src/codex/CodexPanel';
import { MonsterDetail } from '../src/codex/MonsterDetail';
import { PeriodicTable } from '../src/codex/PeriodicTable';
import { useUi } from '../src/state/ui';
import { ROOM_ACCENTS } from '../src/ui';

/*
 * The archive rooms (style 4): Codex and Bảng tuần hoàn as rooms, and the monster detail as a modal card over whatever
 * it was opened from. codex.test.tsx guards the copy and the states; this file guards the rooms and the layering.
 * The harness renders the panels the way LabScreen does: the room under the detail stays mounted.
 */

const monster = (chemicalId: string) => ({ id: `m-${chemicalId}`, chemicalId, displayName: `M-${chemicalId}`, silhouette: 'orb', color: '#112233', assetKey: chemicalId, rarity: 'common', blurb: 'Một con quái.' });

function Screen() {
  const panel = useUi((s) => s.panel);
  const behind = useUi((s) => s.behind);
  const room = panel === 'monster' ? behind : panel;
  return (
    <>
      <div data-testid="island"><button type="button">Codex</button></div>
      {room === 'codex' && <CodexPanel />}
      {room === 'table' && <PeriodicTable />}
      {panel === 'monster' && <MonsterDetail />}
    </>
  );
}

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  qc.setQueryData(['catalog'], {
    chemicals: [
      { id: 'fe', formula: 'Fe', name: 'Sắt', kind: 'element', atomicNumber: 26 },
      { id: 'co2', formula: 'CO2', name: 'Carbon dioxide', kind: 'compound' },
      { id: 'h2o', formula: 'H2O', name: 'Nước', kind: 'compound' },
    ],
    monsters: [monster('fe'), monster('co2'), monster('h2o')],
  });
  qc.setQueryData(['codex'], { entries: [
    { chemicalId: 'fe', state: 'owned', count: 5, bred: false, firstDiscoverer: null },
    { chemicalId: 'co2', state: 'unknown', count: 0, bred: false, firstDiscoverer: null },
    { chemicalId: 'h2o', state: 'discovered', count: 2, bred: true, firstDiscoverer: { displayName: 'Alice', at: '2026-01-01T00:00:00.000Z' } },
  ] });
  render(<QueryClientProvider client={qc}><Screen /></QueryClientProvider>);
}

beforeEach(() => { useUi.setState({ panel: 'none', behind: 'none', selectedChemicalId: null, pulse: null }); });

const codex = () => screen.getByRole('dialog', { name: 'Codex' });
const detail = () => screen.getByRole('dialog', { name: 'M-h2o' });

it('the Codex and the periodic table are rooms in the archive: the silver accent and the shared scene', () => {
  act(() => useUi.getState().open('codex'));
  setup();
  expect(codex().style.getPropertyValue('--hud-rgb')).toBe(ROOM_ACCENTS.codex.rgb);
  expect(codex().style.getPropertyValue('--room-backdrop')).toBe('url("/assets/rooms/codex/backdrop.webp")');
  act(() => useUi.getState().open('table'));
  const table = screen.getByRole('dialog', { name: 'Bảng tuần hoàn' });
  expect(table.style.getPropertyValue('--hud-rgb')).toBe(ROOM_ACCENTS.codex.rgb);
  expect(table.style.getPropertyValue('--room-backdrop')).toBe('url("/assets/rooms/codex/backdrop.webp")');
});

it('the Codex heading\'s parent is the whole room, and a card\'s deepest div holds its name, formula, count and discoverer (loop.spec finds them so)', () => {
  act(() => useUi.getState().open('codex'));
  setup();
  const panel = screen.getByRole('heading', { name: 'Codex' }).parentElement!;
  expect(panel).toBe(codex());
  expect(within(panel).getByRole('button', { name: 'Đóng' })).toBeInTheDocument();
  const holding = Array.from(panel.querySelectorAll('div')).filter((d) => within(d).queryByText('Nước', { exact: true }));
  const card = holding[holding.length - 1]!;
  expect(card).toHaveTextContent('H₂O');
  expect(card).toHaveTextContent('×2');
  expect(card).toHaveTextContent('Khám phá bởi Alice');
  expect(card).not.toHaveTextContent('Sắt');
});

it('cards show static pictures only, lazy and with a fixed size; an unknown one is a silhouette with "???" and no text fallback', () => {
  act(() => useUi.getState().open('codex'));
  setup();
  const known = screen.getByText('Sắt').parentElement!;
  const img = known.querySelector('.hud-hex img')!;
  expect(img).toHaveAttribute('loading', 'lazy');
  expect(img).toHaveAttribute('width', '52');
  expect(img).toHaveAttribute('height', '52');
  const unknown = screen.getByText('???').parentElement!;
  const shadow = unknown.querySelector('.hud-sealed img')!;
  expect(shadow).toHaveAttribute('loading', 'lazy');
  expect(shadow).toHaveAttribute('width', '52');
  expect(unknown.querySelector('[data-testid="thumb-fallback"]')).toBeNull();
  expect(unknown).toHaveTextContent(/^\?\?\?CO$/);
  // No live motion in the grid: no tank bubbles, no sway sprites.
  expect(codex().querySelector('.hud-tank-bubble, .hud-sway')).toBeNull();
});

it('"Xem" opens the detail over the Codex: modal, the room inert, Tab kept inside; Escape closes the detail first, then the room', () => {
  act(() => useUi.getState().open('codex'));
  setup();
  const xem = within(screen.getByText('Nước').parentElement!).getByRole('button', { name: 'Xem' });
  xem.focus();
  fireEvent.click(xem);
  expect(useUi.getState()).toMatchObject({ panel: 'monster', behind: 'codex', selectedChemicalId: 'h2o' });
  expect(detail()).toHaveAttribute('aria-modal', 'true');
  expect(within(detail()).getByRole('heading', { name: 'M-h2o' }).parentElement).toHaveTextContent('H₂O · Nước');
  const close = within(detail()).getByRole('button', { name: 'Đóng' });
  expect(close).toHaveFocus();
  // The room stays open under the card, inert.
  expect(codex().closest('[inert]')).not.toBeNull();
  expect(screen.getByTestId('island').closest('[inert]')).not.toBeNull();
  expect(detail().closest('[inert]')).toBeNull();
  fireEvent.keyDown(close, { key: 'Tab' });
  expect(close).toHaveFocus();
  fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
  expect(close).toHaveFocus();
  // Escape: the detail only. Focus goes back to "Xem", nothing stays inert.
  act(() => { fireEvent.keyDown(window, { key: 'Escape' }); });
  expect(screen.queryByRole('dialog', { name: 'M-h2o' })).toBeNull();
  expect(useUi.getState()).toMatchObject({ panel: 'codex', behind: 'none' });
  expect(xem).toHaveFocus();
  expect(document.querySelector('[inert]')).toBeNull();
  // Escape again: the room.
  act(() => { fireEvent.keyDown(window, { key: 'Escape' }); });
  expect(screen.queryByRole('dialog', { name: 'Codex' })).toBeNull();
  expect(useUi.getState().panel).toBe('none');
});

it('a lit cell opens the detail over the table; "Đóng" goes back to the table', () => {
  act(() => useUi.getState().open('table'));
  setup();
  fireEvent.click(screen.getByRole('button', { name: 'Fe' }));
  const card = screen.getByRole('dialog', { name: 'M-fe' });
  expect(screen.getByRole('dialog', { name: 'Bảng tuần hoàn', hidden: true }).closest('[inert]')).not.toBeNull();
  act(() => { fireEvent.click(within(card).getByRole('button', { name: 'Đóng' })); });
  expect(screen.queryByRole('dialog', { name: 'M-fe' })).toBeNull();
  expect(screen.getByRole('dialog', { name: 'Bảng tuần hoàn' })).toBeInTheDocument();
  expect(useUi.getState().panel).toBe('table');
});

it('cells keep their block colour and state: a lit cell is a button, every other cell a plate', () => {
  act(() => useUi.getState().open('table'));
  setup();
  const cells = screen.getAllByTestId('cell');
  expect(cells).toHaveLength(118);
  expect(cells.find((c) => c.textContent === 'H')).toHaveAttribute('data-block', 's');
  expect(cells.find((c) => c.textContent === 'He')).toHaveAttribute('data-block', 'p');
  expect(screen.getByRole('button', { name: 'Fe' })).toHaveAttribute('data-block', 'd');
  expect(screen.getByRole('button', { name: 'Fe' })).toHaveTextContent('Fe×5');
  expect(cells.find((c) => c.textContent === 'U')).toHaveAttribute('data-block', 'f');
  expect(cells.filter((c) => c.tagName === 'BUTTON')).toHaveLength(1);
});

it('over the island (no room open), the detail is the only layer: the island is inert and "Đóng" goes back to the island', () => {
  setup();
  act(() => useUi.getState().open('monster', 'h2o'));
  expect(useUi.getState()).toMatchObject({ panel: 'monster', behind: 'none' });
  expect(screen.queryByRole('dialog', { name: 'Codex' })).toBeNull();
  expect(detail()).toHaveAttribute('aria-modal', 'true');
  expect(screen.getByTestId('island').closest('[inert]')).not.toBeNull();
  expect(within(detail()).getByTestId('canvas')).toBeInTheDocument();
  act(() => { fireEvent.click(within(detail()).getByRole('button', { name: 'Đóng' })); });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(useUi.getState().panel).toBe('none');
  expect(document.querySelector('[inert]')).toBeNull();
});

it('a change of player closes the detail and the room under it, not only the detail', async () => {
  act(() => useUi.getState().open('codex'));
  act(() => useUi.getState().open('monster', 'h2o'));
  expect(useUi.getState()).toMatchObject({ panel: 'monster', behind: 'codex' });
  await resetPlayerCache(new QueryClient());
  expect(useUi.getState()).toMatchObject({ panel: 'none', behind: 'none', selectedChemicalId: null });
});
