import type { Tier } from './slots';

export const TIER: Record<Tier, { shadowMap: 2048 | 1024; dprMax: number; scatterFraction: number }> = {
  high: { shadowMap: 2048, dprMax: 1.75, scatterFraction: 1 },
  low: { shadowMap: 1024, dprMax: 1.5, scatterFraction: 0.4 },
};

export const MEASURE_SECONDS = 4;
export const MIN_FPS = 30;
export const MIN_SAMPLES = 20;

export function forcedTier(search: string): Tier | null {
  const t = new URLSearchParams(search).get('tier');
  return t === 'high' || t === 'low' ? t : null;
}

export function initialTier(hint: { coarsePointer: boolean; minScreenSide: number }): Tier {
  return hint.coarsePointer && hint.minScreenSide < 900 ? 'low' : 'high';
}

export function shouldStepDown(frameMs: readonly number[]): boolean {
  if (frameMs.length < MIN_SAMPLES) return false;
  const mean = frameMs.reduce((a, b) => a + b, 0) / frameMs.length;
  return mean > 1000 / MIN_FPS;
}

/** A .glb or texture still not loaded after this is settled as failed (the queue moves on). */
export const LOAD_TIMEOUT_MS = 20_000;
/** Rendered frames after load and compile that are not sampled (texture uploads, first draws). */
export const WARMUP_S = 0.5;
/** Most one frame adds to the warm-up and compile counters, so a single stall cannot finish either. */
export const GATE_STEP_S = 0.1;
/** A shader compile that has not reported done after this many seconds of frames is not waited for. */
export const COMPILE_GIVE_UP_S = 5;
/** A loading manager still busy this long after the island files settled (a hung request) is not waited for. */
export const IDLE_GIVE_UP_S = LOAD_TIMEOUT_MS / 1000;
