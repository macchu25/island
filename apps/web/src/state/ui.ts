import { create } from 'zustand';
import type { CardCat } from '../mining/catCards';
import { rememberScene, storedScene } from '../mining/variant';

export type Panel = 'none' | 'codex' | 'table' | 'monster' | 'breeding' | 'market' | 'expedition' | 'workshop' | 'labs' | 'mine' | 'cat';
/** The ship sails between these two islands. */
type Port = 'home' | 'mining';
/** The cloud flight goes between the home island and Đồi Mây. */
type Flight = 'home' | 'cloud';
/** The scene on screen (only one is mounted at a time). */
export type SceneId = Port | Flight;
/** HUD widgets a building on the island can point at (the breeding building opens its own panel instead). */
export type HudTarget = 'extractor';
/** How long a HUD widget pulses after its building is clicked. */
export const HUD_PULSE_MS = 1500;

interface UiState {
  panel: Panel;
  /** While the monster detail is open: the panel it was opened from, which stays open under it ('none' = the island).
   *  Closing the detail goes back to it. */
  behind: Panel;
  selectedChemicalId: string | null;
  /** HUD widget currently pulsing, if any. */
  pulse: HudTarget | null;
  /** The island place (habitat or building id) under the pointer: only its name board shows. */
  hoverPlace: string | null;
  enterPlace(id: string): void;
  /** Clears the hovered place only if it is still this one (the pointer may already be over the next place). */
  leavePlace(id: string): void;
  scene: SceneId;
  /** The mine whose card is open (panel 'mine'). */
  mineId: string | null;
  /** The cat whose card is open (panel 'cat'). */
  catKind: CardCat | null;
  /** While the ship transition runs: where it goes. The scene itself changes at `arrive`. */
  sailing: Port | null;
  flight: Flight | null;
  fly(to: Flight): void;
  crossClouds(): void;
  finishFlight(): void;
  /** A mine the camera should fly to; a new key on every request. */
  /** A camera move asked of the mining island: `zoom` comes close to the mine, without it the camera only pans. */
  focus: { placeId: string; key: number; zoom: boolean } | null;
  open(panel: Panel, id?: string): void;
  /** Close the top surface: the monster detail goes back to the panel behind it; any other panel to the island. */
  close(): void;
  /** Close everything, the detail and the panel behind it (a change of player). */
  closeAll(): void;
  pulseHud(target: HudTarget): void;
  /** Start the ship transition to another island. Ignored when already there or already sailing. Closes any panel. */
  sail(to: Port): void;
  /** Mid-transition: the destination island becomes the scene (and is remembered for a reload of this tab). */
  arrive(): void;
  /** The transition is over. */
  landed(): void;
  openMine(placeId: string): void;
  /** Opens a cat's card over the mining island. The camera stays: the cat walks on behind the card. */
  openCat(kind: CardCat): void;
  focusMine(placeId: string): void;
}

let pulseTimer: ReturnType<typeof setTimeout> | undefined;
let focusKey = 0;
const startScene = (): SceneId => (typeof window === 'undefined' ? 'home' : storedScene(window.location.search));

export const useUi = create<UiState>((set) => ({
  panel: 'none',
  behind: 'none',
  selectedChemicalId: null,
  pulse: null,
  hoverPlace: null,
  enterPlace: (id) => set({ hoverPlace: id }),
  leavePlace: (id) => set((s) => (s.hoverPlace === id ? { hoverPlace: null } : s)),
  scene: startScene(),
  mineId: null,
  catKind: null,
  sailing: null,
  flight: null,
  fly: (to) => set((s) =>
    s.flight || s.sailing || s.scene === 'mining' || s.scene === to || s.panel !== 'none'
      ? s : { flight: to, hoverPlace: null, pulse: null }),
  crossClouds: () => set((s) => s.flight ? { scene: s.flight } : s),
  finishFlight: () => set({ flight: null }),
  focus: null,
  // The monster detail is a card over the panel it was opened from (the Codex, the periodic table or the island).
  open: (panel, id) => set((s) => ({
    panel,
    behind: panel === 'monster' ? (s.panel === 'monster' ? s.behind : s.panel) : 'none',
    selectedChemicalId: id ?? null,
    mineId: null,
    catKind: null,
  })),
  close: () => set((s) => ({ panel: s.panel === 'monster' ? s.behind : 'none', behind: 'none', selectedChemicalId: null, mineId: null, catKind: null })),
  // A change of player also goes back to the home island: the next player must not start where the last one was.
  closeAll: () => {
    rememberScene('home');
    set({ panel: 'none', behind: 'none', selectedChemicalId: null, mineId: null, catKind: null, scene: 'home', sailing: null, flight: null, hoverPlace: null, focus: null });
  },
  pulseHud: (target) => {
    // A second click restarts the pulse instead of being cut short by the first timer.
    clearTimeout(pulseTimer);
    set({ pulse: target });
    pulseTimer = setTimeout(() => set({ pulse: null }), HUD_PULSE_MS);
  },
  sail: (to) => set((s) => (s.flight || s.scene === 'cloud' || s.sailing || s.scene === to ? s : { sailing: to, panel: 'none', behind: 'none', selectedChemicalId: null, mineId: null, catKind: null })),
  arrive: () => set((s) => {
    if (!s.sailing) return s;
    rememberScene(s.sailing);
    return { scene: s.sailing, focus: null };
  }),
  landed: () => set({ sailing: null }),
  // The camera pans to the mine too (the player keeps their zoom), so the card on the right does not cover the mine it is about.
  openMine: (placeId) => set({ panel: 'mine', behind: 'none', selectedChemicalId: null, catKind: null, mineId: placeId, focus: { placeId, key: ++focusKey, zoom: false } }),
  openCat: (kind) => set({ panel: 'cat', behind: 'none', selectedChemicalId: null, mineId: null, catKind: kind }),
  focusMine: (placeId) => set({ focus: { placeId, key: ++focusKey, zoom: true } }),
}));

/** Tailwind classes for a pulsing HUD widget (hud.css also lights its whole edge). Still under reduced motion. */
export const PULSE_CLASSES = 'animate-pulse motion-reduce:animate-none';
