import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

/* The island canvas holds the pause once, beside the scene (not inside one scene variant). */
vi.mock('@react-three/fiber', () => ({ Canvas: ({ children }: { children: unknown }) => <div data-testid="canvas">{children as never}</div> }));
// The scene chooser (island C by default, classic with island=classic) stands in for whichever scene is shown.
vi.mock('../src/island/IslandView', async (orig) => ({
  ...(await orig<typeof import('../src/island/IslandView')>()),
  IslandView: () => <i data-testid="scene" />,
}));
vi.mock('../src/mining/MiningScene', () => ({ MiningScene: () => <i data-testid="mining-scene" /> }));
vi.mock('../src/island/PauseBehindRooms', () => ({ PauseBehindRooms: () => <i data-testid="pause" /> }));
vi.mock('../src/hud/Hud', () => ({ Hud: () => null }));

import { LabScreen } from '../src/lab/LabScreen';
import { useUi } from '../src/state/ui';

afterEach(() => {
  window.history.replaceState({}, '', '/');
  useUi.setState({ scene: 'home' });
});
const show = () => {
  const qc = new QueryClient();
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory: [], products: [], sessions: [], extractor: { nextClaimAt: null } });
  render(<QueryClientProvider client={qc}><LabScreen /></QueryClientProvider>);
};

it('the island canvas mounts PauseBehindRooms once, next to the scene', () => {
  const qc = new QueryClient();
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory: [], products: [], sessions: [], extractor: { nextClaimAt: null } });
  render(<QueryClientProvider client={qc}><LabScreen /></QueryClientProvider>);
  const canvas = screen.getByTestId('canvas');
  expect(canvas.querySelectorAll('[data-testid="pause"]')).toHaveLength(1);
  expect(screen.getByTestId('pause').parentElement).toBe(screen.getByTestId('scene').parentElement);
});

it('on the mining scene with mining=1, the mining island is mounted instead of the home island', () => {
  window.history.replaceState({}, '', '/?mining=1');
  useUi.setState({ scene: 'mining' });
  show();
  expect(screen.getByTestId('mining-scene')).toBeInTheDocument();
  expect(screen.queryByTestId('scene')).toBeNull();
  expect(screen.getAllByTestId('pause')).toHaveLength(1);
});

it('without the switch the home island shows, whatever the scene state says', () => {
  useUi.setState({ scene: 'mining' });
  show();
  expect(screen.getByTestId('scene')).toBeInTheDocument();
  expect(screen.queryByTestId('mining-scene')).toBeNull();
});
