import type { ExpeditionView } from '@chemimon/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/api/client', async (orig) => ({ ...(await orig<typeof import('../src/api/client')>()), apiFetch: vi.fn(() => new Promise(() => {})) }));
import { TripList } from '../src/expeditions/TripList';
import { HomeButton } from '../src/mining/HomeButton';
import { SAIL_FRAMES, SAIL_IN_MS, SAIL_OUT_MS, SailOverlay } from '../src/mining/SailOverlay';
import { dockLabel, readyCount } from '../src/mining/state';
import { useUi } from '../src/state/ui';

const ui = () => useUi.getState();
const FRAME_MS = 16;
/** The new island gets this long to draw before the screen clears. */
const HOLD_MS = SAIL_FRAMES * FRAME_MS;
const reduced = (on: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q.includes('reduce'), addEventListener() {}, removeEventListener() {} }));

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  useUi.setState({ panel: 'none', behind: 'none', selectedChemicalId: null, pulse: null, scene: 'home', mineId: null, sailing: null, focus: null });
  reduced(false);
  // One frame = 16 ms of the fake clock.
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), FRAME_MS) as unknown as number);
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the ship transition', () => {
  it('lasts 1200 ms plus two frames, under the 2 s limit', () => {
    expect(SAIL_OUT_MS + SAIL_IN_MS).toBe(1200);
    expect(SAIL_OUT_MS + HOLD_MS + SAIL_IN_MS).toBeLessThan(2000);
  });

  it('shows nothing while no trip is under way', () => {
    render(<SailOverlay />);
    expect(screen.queryByTestId('sail-overlay')).toBeNull();
  });

  it('darkens, switches the island at 600 ms, stays dark until the new island has drawn, then clears and goes', () => {
    render(<SailOverlay />);
    act(() => ui().sail('mining'));
    expect(screen.getByTestId('sail-overlay')).toHaveAttribute('data-phase', 'out');
    expect(document.querySelector('.sail-ship')).not.toBeNull();
    act(() => { vi.advanceTimersByTime(SAIL_OUT_MS - 1); });
    expect(ui().scene).toBe('home');
    act(() => { vi.advanceTimersByTime(1); });
    expect(ui()).toMatchObject({ scene: 'mining', sailing: 'mining' });
    // Still dark: the fade back starts only after the new island's first frames, however long its mount took.
    expect(screen.getByTestId('sail-overlay')).toHaveAttribute('data-phase', 'out');
    act(() => { vi.advanceTimersByTime(HOLD_MS); });
    expect(screen.getByTestId('sail-overlay')).toHaveAttribute('data-phase', 'in');
    act(() => { vi.advanceTimersByTime(SAIL_IN_MS - 1); });
    expect(ui().sailing).toBe('mining');
    act(() => { vi.advanceTimersByTime(1); });
    expect(ui().sailing).toBeNull();
    expect(screen.queryByTestId('sail-overlay')).toBeNull();
  });

  it('a click skips it: the island switches at once and the overlay goes', () => {
    render(<SailOverlay />);
    act(() => ui().sail('mining'));
    fireEvent.click(screen.getByTestId('sail-overlay'));
    expect(ui()).toMatchObject({ scene: 'mining', sailing: null });
    expect(screen.queryByTestId('sail-overlay')).toBeNull();
    // The timers of the skipped trip do nothing later.
    act(() => { vi.advanceTimersByTime(5000); });
    expect(ui()).toMatchObject({ scene: 'mining', sailing: null });
  });

  it('a key skips it too', () => {
    render(<SailOverlay />);
    act(() => ui().sail('mining'));
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(ui()).toMatchObject({ scene: 'mining', sailing: null });
  });

  it('with reduced motion it only fades: no ship, same timing', () => {
    reduced(true);
    render(<SailOverlay />);
    act(() => ui().sail('mining'));
    expect(screen.getByTestId('sail-overlay')).toHaveAttribute('data-motion', 'reduced');
    expect(document.querySelector('.sail-ship')).toBeNull();
    act(() => { vi.advanceTimersByTime(SAIL_OUT_MS + HOLD_MS + SAIL_IN_MS); });
    expect(ui()).toMatchObject({ scene: 'mining', sailing: null });
  });
});

describe('the way home', () => {
  it('"Về đảo" shows only on the mining island and starts the trip home', () => {
    const { rerender } = render(<HomeButton />);
    expect(screen.queryByRole('button', { name: 'Về đảo' })).toBeNull();
    act(() => useUi.setState({ scene: 'mining' }));
    rerender(<HomeButton />);
    const b = screen.getByRole('button', { name: 'Về đảo' });
    expect(b.closest('[data-hud]')).not.toBeNull();
    fireEvent.click(b);
    expect(ui().sailing).toBe('home');
  });
});

describe('the dock sign', () => {
  const NOW = 1_000_000;
  const t = (readyInMs: number, status: 'running' | 'collected' = 'running') => ({ status, readyAt: new Date(NOW + readyInMs).toISOString() }) as ExpeditionView;
  it('counts the trips that are back and not collected', () => {
    expect(readyCount([t(-1), t(0), t(500), t(-1, 'collected')], NOW)).toBe(2);
  });
  it('gets a dot while a trip waits', () => {
    expect(dockLabel('Bến khai thác', 0)).toBe('Bến khai thác');
    expect(dockLabel('Bến khai thác', 2)).toBe('Bến khai thác •');
  });
});

describe('a trip row in the HUD', () => {
  const trip = { id: 't1', placeId: 'iron', chemicalId: 'h2', status: 'running', startedAt: new Date().toISOString(), readyAt: new Date(Date.now() + 60_000).toISOString(), result: [], optionId: null };
  const wrap = (children: ReactNode) => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    qc.setQueryData(['expeditions'], { places: [{ id: 'iron', name: 'Mỏ sắt', rule: { kind: 'none' } }], trips: [trip] });
    qc.setQueryData(['catalog'], { chemicals: [{ id: 'h2', formula: 'H2' }], monsters: [] });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
  it('on the mining island its title is a button that sends the camera to the mine', () => {
    useUi.setState({ scene: 'mining' });
    render(wrap(<TripList />));
    fireEvent.click(screen.getByRole('button', { name: 'Mỏ sắt · H₂: tới mỏ' }));
    expect(ui().focus).toMatchObject({ placeId: 'iron' });
  });
  it('on the home island the row has no such button', () => {
    render(wrap(<TripList />));
    expect(screen.getByTestId('trip')).toHaveTextContent('Mỏ sắt · H₂');
    expect(screen.queryByRole('button', { name: /tới mỏ/ })).toBeNull();
  });
});
