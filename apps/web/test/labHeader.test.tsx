import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-three/fiber', () => ({ Canvas: () => null }));
vi.mock('../src/island/IslandScene', () => ({ IslandScene: () => null }));
vi.mock('../src/api/queries', () => ({
  useMe: () => ({ data: undefined }),
  useLogout: () => ({ mutate: vi.fn() }),
}));
vi.mock('../src/sound/engine', () => ({ setMuted: vi.fn(), setBusVolume: vi.fn() }));
vi.mock('../src/breeding/BreedingPanel', () => ({ BreedingPanel: () => null }));
vi.mock('../src/breeding/DiscoveryOverlay', () => ({ DiscoveryOverlay: () => null }));
vi.mock('../src/breeding/SessionList', () => ({ SessionList: () => null }));
vi.mock('../src/codex/CodexPanel', () => ({ CodexPanel: () => null }));
vi.mock('../src/codex/MonsterDetail', () => ({ MonsterDetail: () => null }));
vi.mock('../src/codex/PeriodicTable', () => ({ PeriodicTable: () => null }));
vi.mock('../src/extractor/ExtractorButton', () => ({ ExtractorButton: () => null }));
vi.mock('../src/expeditions/ExpeditionPanel', () => ({ ExpeditionPanel: () => null }));
vi.mock('../src/expeditions/TripList', () => ({ TripList: () => null }));
vi.mock('../src/workshop/WorkshopPanel', () => ({ WorkshopPanel: () => null }));
vi.mock('../src/workshop/JobList', () => ({ JobList: () => null }));
vi.mock('../src/market/MarketPanel', () => ({ MarketPanel: () => null }));
vi.mock('../src/lab/CoinCounter', () => ({ CoinCounter: () => null }));
vi.mock('../src/labs/LabsPanel', () => ({ LabsPanel: () => null }));
vi.mock('../src/quests/QuestPanel', () => ({ QuestPanel: () => null }));
import { LabScreen } from '../src/lab/LabScreen';

describe('LabScreen header', () => {
  it('wraps on narrow screens and holds the speaker button', () => {
    render(<QueryClientProvider client={new QueryClient()}><LabScreen /></QueryClientProvider>);
    const header = screen.getByRole('banner');
    expect(header.className).toContain('flex-wrap');
    expect(header).toContainElement(screen.getByRole('button', { name: 'Âm thanh' }));
  });
});
