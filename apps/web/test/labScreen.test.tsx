import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

/* The island canvas holds the pause once, beside the scene (not inside one scene variant). */
vi.mock('@react-three/fiber', () => ({ Canvas: ({ children }: { children: unknown }) => <div data-testid="canvas">{children as never}</div> }));
// The scene chooser (island C by default, classic with island=classic) stands in for whichever scene is shown.
vi.mock('../src/island/IslandView', async (orig) => ({
  ...(await orig<typeof import('../src/island/IslandView')>()),
  IslandView: () => <i data-testid="scene" />,
}));
vi.mock('../src/island/PauseBehindRooms', () => ({ PauseBehindRooms: () => <i data-testid="pause" /> }));
vi.mock('../src/hud/Hud', () => ({ Hud: () => null }));

import { LabScreen } from '../src/lab/LabScreen';

it('the island canvas mounts PauseBehindRooms once, next to the scene', () => {
  const qc = new QueryClient();
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory: [], products: [], sessions: [], extractor: { nextClaimAt: null } });
  render(<QueryClientProvider client={qc}><LabScreen /></QueryClientProvider>);
  const canvas = screen.getByTestId('canvas');
  expect(canvas.querySelectorAll('[data-testid="pause"]')).toHaveLength(1);
  expect(screen.getByTestId('pause').parentElement).toBe(screen.getByTestId('scene').parentElement);
});
