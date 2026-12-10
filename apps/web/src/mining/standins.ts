/**
 * Stand-in shapes of the eight mines until their models exist: one primitive each, different in outline, height and
 * colour, so a mine can be told from the whole-island view. `h` is the height, `w` the width (or diameter).
 */
export interface Standin {
  shape: 'box' | 'cylinder' | 'cone';
  h: number;
  w: number;
  color: string;
}

export const STANDIN: Readonly<Record<string, Standin>> = {
  sand: { shape: 'box', h: 0.8, w: 4.6, color: '#efe6cf' },
  salt: { shape: 'box', h: 1.4, w: 3.6, color: '#f3dfe2' },
  iron: { shape: 'box', h: 2.6, w: 4.4, color: '#9a4a2f' },
  copper: { shape: 'box', h: 3.4, w: 3.8, color: '#3f4a45' },
  air: { shape: 'cylinder', h: 7, w: 1.6, color: '#c9a35a' },
  well: { shape: 'cylinder', h: 1.6, w: 2.6, color: '#6f8fa8' },
  gold: { shape: 'box', h: 1.1, w: 3.2, color: '#8a6a3c' },
  volcano: { shape: 'cone', h: 9, w: 8, color: '#d98a2b' },
};

/** A site the table does not know. */
export const STANDIN_FALLBACK: Standin = { shape: 'box', h: 2, w: 3, color: '#8a8a8a' };

export const standinOf = (id: string): Standin => STANDIN[id] ?? STANDIN_FALLBACK;

/** Top height per site, for the camera frame. */
export const STANDIN_TOPS: Readonly<Record<string, number>> = Object.fromEntries(Object.entries(STANDIN).map(([id, s]) => [id, Math.max(4, s.h)]));
