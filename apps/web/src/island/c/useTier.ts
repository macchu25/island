import { useFrame } from '@react-three/fiber';
import { useRef, useState } from 'react';
import { forcedTier, initialTier, MEASURE_SECONDS, MIN_SAMPLES, shouldStepDown } from './tier';
import type { Tier } from './slots';

export interface TierEnv { search: string; coarsePointer: boolean; minScreenSide: number }

/** Samples above this are a backgrounded tab, not real frame cost. */
export const MAX_SAMPLE_MS = 1000;
/** A third over-long frame means the device is too slow: step down. */
export const MAX_RESTARTS = 3;

export function readTierEnv(): TierEnv {
  if (typeof window === 'undefined') return { search: '', coarsePointer: false, minScreenSide: 1e6 };
  return {
    search: window.location.search,
    coarsePointer: typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches,
    minScreenSide: Math.min(window.innerWidth, window.innerHeight),
  };
}

export function useTier(ready: boolean, env: TierEnv = readTierEnv()): Tier {
  const [initial] = useState(() => {
    const forced = forcedTier(env.search);
    return { forced, tier: forced ?? initialTier(env) };
  });
  const [tier, setTier] = useState<Tier>(initial.tier);
  const samples = useRef<number[]>([]);
  const elapsed = useRef(0);
  const restarts = useRef(0);
  const done = useRef(initial.forced !== null || initial.tier === 'low');

  useFrame((_, delta) => {
    if (!ready || done.current) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const ms = delta * 1000;
    if (ms > MAX_SAMPLE_MS) {
      samples.current = [];
      elapsed.current = 0;
      restarts.current += 1;
      if (restarts.current >= MAX_RESTARTS) {
        done.current = true;
        setTier('low');
      }
      return;
    }
    elapsed.current += delta;
    samples.current.push(ms);
    if (elapsed.current < MEASURE_SECONDS) return;
    done.current = true;
    // Too few valid samples means the device is too slow to render 20 frames in the window.
    if (samples.current.length < MIN_SAMPLES || shouldStepDown(samples.current)) setTier('low');
  });

  return tier;
}
