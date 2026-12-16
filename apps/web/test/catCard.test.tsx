import { RaritySchema } from '@chemimon/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The card's 3D stage needs WebGL: here it is a stand-in that says which cat it would draw.
vi.mock('../src/mining/CatIdle', () => ({ CatIdle: ({ kind }: { kind: string }) => <div data-testid="cat-idle" data-kind={kind} /> }));
vi.mock('../src/cloud/Pilot', () => ({ PilotStage: () => <div data-testid="pilot-stage" /> }));
import { CAT_CARDS, RARITY_LABEL } from '../src/mining/catCards';
import { CatCard } from '../src/mining/CatCard';
import { CATS } from '../src/mining/MiningCats';
import { useUi } from '../src/state/ui';

beforeEach(() => useUi.setState({ panel: 'none', behind: 'none', scene: 'mining', mineId: null, catKind: null }));

describe('the cats\' cards', () => {
  it('every cat on the island has a card: a name, a type, what it does, and a rarity of the game\'s own scale', () => {
    for (const cat of CATS) {
      const card = CAT_CARDS[cat.kind];
      expect(card, cat.kind).toBeDefined();
      for (const text of [card.name, card.type, card.job]) expect(text.trim().length, cat.kind).toBeGreaterThan(2);
      expect(RaritySchema.options).toContain(card.rarity);
    }
    for (const rarity of RaritySchema.options) expect(RARITY_LABEL[rarity].length).toBeGreaterThan(2);
  });

  it('shows nothing while no cat is chosen', () => {
    render(<CatCard />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('one side tells the cat\'s type, what it does and its rarity; the other shows it standing in 3D', () => {
    useUi.getState().openCat('engineer');
    render(<CatCard />);
    const card = screen.getByRole('dialog', { name: CAT_CARDS.engineer.name });
    const info = within(card).getByTestId('cat-card-info');
    expect(within(info).getByText(CAT_CARDS.engineer.type)).toBeTruthy();
    expect(within(info).getByText(CAT_CARDS.engineer.job)).toBeTruthy();
    expect(within(info).getByText(RARITY_LABEL[CAT_CARDS.engineer.rarity])).toBeTruthy();
    expect(card.querySelector('[data-rarity]')!.getAttribute('data-rarity')).toBe(CAT_CARDS.engineer.rarity);
    const stage = within(card).getByTestId('cat-card-stage');
    expect(within(stage).getByTestId('cat-idle').getAttribute('data-kind')).toBe('engineer');
    expect(info.contains(stage)).toBe(false);
  });

  it('the pilot, who flies and has a skeleton of its own, has its own stage', () => {
    useUi.getState().openCat('pilot');
    render(<CatCard />);
    const card = screen.getByRole('dialog', { name: CAT_CARDS.pilot.name });
    expect(within(card).getByTestId('pilot-stage')).toBeTruthy();
    expect(within(card).queryByTestId('cat-idle')).toBeNull();
  });

  it('"Đóng" and Escape put the card away', () => {
    useUi.getState().openCat('thief');
    const { unmount } = render(<CatCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(useUi.getState()).toMatchObject({ panel: 'none', catKind: null });
    unmount();
    useUi.getState().openCat('thief');
    render(<CatCard />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(useUi.getState().panel).toBe('none');
  });
});
