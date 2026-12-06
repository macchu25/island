import { create } from 'zustand';

export type Panel = 'none' | 'codex' | 'table' | 'monster' | 'breeding' | 'market' | 'expedition' | 'workshop' | 'labs';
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
  open(panel: Panel, id?: string): void;
  /** Close the top surface: the monster detail goes back to the panel behind it; any other panel to the island. */
  close(): void;
  /** Close everything, the detail and the panel behind it (a change of player). */
  closeAll(): void;
  pulseHud(target: HudTarget): void;
}

let pulseTimer: ReturnType<typeof setTimeout> | undefined;

export const useUi = create<UiState>((set) => ({
  panel: 'none',
  behind: 'none',
  selectedChemicalId: null,
  pulse: null,
  hoverPlace: null,
  enterPlace: (id) => set({ hoverPlace: id }),
  leavePlace: (id) => set((s) => (s.hoverPlace === id ? { hoverPlace: null } : s)),
  // The monster detail is a card over the panel it was opened from (the Codex, the periodic table or the island).
  open: (panel, id) => set((s) => ({
    panel,
    behind: panel === 'monster' ? (s.panel === 'monster' ? s.behind : s.panel) : 'none',
    selectedChemicalId: id ?? null,
  })),
  close: () => set((s) => ({ panel: s.panel === 'monster' ? s.behind : 'none', behind: 'none', selectedChemicalId: null })),
  closeAll: () => set({ panel: 'none', behind: 'none', selectedChemicalId: null }),
  pulseHud: (target) => {
    // A second click restarts the pulse instead of being cut short by the first timer.
    clearTimeout(pulseTimer);
    set({ pulse: target });
    pulseTimer = setTimeout(() => set({ pulse: null }), HUD_PULSE_MS);
  },
}));

/** Tailwind classes for a pulsing HUD widget (hud.css also lights its whole edge). Still under reduced motion. */
export const PULSE_CLASSES = 'animate-pulse motion-reduce:animate-none';
