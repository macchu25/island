import { beforeEach, describe, expect, it } from 'vitest';
import { miningEnabled, SCENE_KEY, storedScene } from '../src/mining/variant';
import { useUi } from '../src/state/ui';

const ui = () => useUi.getState();
const store = (v: string | null) => ({ getItem: (k: string) => (k === SCENE_KEY ? v : null) });

beforeEach(() => {
  sessionStorage.clear();
  useUi.setState({ panel: 'none', behind: 'none', selectedChemicalId: null, pulse: null, scene: 'home', mineId: null, sailing: null, focus: null });
});

describe('the mining switch', () => {
  it('is on only for mining=1', () => {
    expect(miningEnabled('?mining=1')).toBe(true);
    expect(miningEnabled('?e2e=1&mining=1')).toBe(true);
    expect(miningEnabled('')).toBe(false);
    expect(miningEnabled('?mining=0')).toBe(false);
    expect(miningEnabled('?mining')).toBe(false);
  });

  it('the stored scene counts only with the switch on (a tab that was on the mining island, then opened without it, shows home)', () => {
    expect(storedScene('?mining=1', store('mining'))).toBe('mining');
    expect(storedScene('', store('mining'))).toBe('home');
    expect(storedScene('?mining=1', store(null))).toBe('home');
    expect(storedScene('?mining=1', store('moon'))).toBe('home');
  });

  it('storage that throws (private mode) reads as home', () => {
    expect(storedScene('?mining=1', { getItem: () => { throw new Error('denied'); } })).toBe('home');
  });
});

describe('scene state', () => {
  it('starts on the home island with no mine open', () => {
    expect(ui()).toMatchObject({ scene: 'home', mineId: null, sailing: null, focus: null });
  });

  it('sail starts one transition and closes any open panel; a second sail while sailing is ignored', () => {
    ui().open('market');
    ui().sail('mining');
    expect(ui()).toMatchObject({ sailing: 'mining', scene: 'home', panel: 'none' });
    ui().sail('home');
    expect(ui().sailing).toBe('mining');
  });

  it('sail to the island the player is on does nothing', () => {
    ui().sail('home');
    expect(ui().sailing).toBeNull();
  });

  it('arrive switches the scene and remembers it for a reload; landed ends the transition', () => {
    ui().sail('mining');
    ui().arrive();
    expect(ui()).toMatchObject({ scene: 'mining', sailing: 'mining' });
    expect(sessionStorage.getItem(SCENE_KEY)).toBe('mining');
    ui().landed();
    expect(ui().sailing).toBeNull();
    ui().sail('home');
    ui().arrive();
    ui().landed();
    expect(ui().scene).toBe('home');
    expect(sessionStorage.getItem(SCENE_KEY)).toBeNull();
  });

  it('arrive without a sail in progress changes nothing', () => {
    ui().arrive();
    expect(ui().scene).toBe('home');
  });

  it('openMine opens the mine card and turns the camera to that mine; close puts the card away', () => {
    ui().openMine('iron');
    // A pan only: the player keeps their zoom, so the other mines stay in view after the card closes.
    expect(ui()).toMatchObject({ panel: 'mine', mineId: 'iron', focus: { placeId: 'iron', zoom: false } });
    ui().focusMine('iron');
    expect(ui().focus).toMatchObject({ placeId: 'iron', zoom: true });
    ui().close();
    expect(ui()).toMatchObject({ panel: 'none', mineId: null });
  });

  it('openCat opens that cat\'s card over the island, without moving the camera; close puts it away', () => {
    ui().openCat('engineer');
    expect(ui()).toMatchObject({ panel: 'cat', catKind: 'engineer', mineId: null, focus: null });
    ui().close();
    expect(ui()).toMatchObject({ panel: 'none', catKind: null });
    ui().openCat('thief');
    ui().closeAll();
    expect(ui()).toMatchObject({ panel: 'none', catKind: null });
  });

  it('focusMine gives a new key on every call, also for the same mine', () => {
    ui().focusMine('iron');
    const first = ui().focus!;
    ui().focusMine('iron');
    expect(ui().focus).toMatchObject({ placeId: 'iron' });
    expect(ui().focus!.key).not.toBe(first.key);
  });

  it('a change of player goes back to the home island and forgets the stored scene', () => {
    ui().sail('mining');
    ui().arrive();
    ui().landed();
    ui().openMine('iron');
    ui().closeAll();
    expect(ui()).toMatchObject({ scene: 'home', sailing: null, mineId: null, panel: 'none', focus: null });
    expect(sessionStorage.getItem(SCENE_KEY)).toBeNull();
  });
});
