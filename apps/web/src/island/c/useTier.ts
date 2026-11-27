import { useProgress } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { COMPILE_GIVE_UP_S, forcedTier, GATE_STEP_S, IDLE_GIVE_UP_S, initialTier, MEASURE_SECONDS, MIN_SAMPLES, shouldStepDown, WARMUP_S } from './tier';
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
  // A hidden tab runs no frames, so the first frame after it is visible again spans the hidden time: skip it.
  const skipNext = useRef(false);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      if (!document.hidden) skipNext.current = true;
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useFrame((_, delta) => {
    if (!ready || done.current) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (skipNext.current) {
      skipNext.current = false;
      return;
    }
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

/**
 * True once the scene is ready to be measured (design 6.3: after everything has loaded and textures are
 * uploaded): the island files have settled, the loading manager is idle (monster models included), the
 * shaders are compiled (`gl.compileAsync`, best effort) and WARMUP_S of rendered frames have passed with the
 * manager still idle. A load that starts during the warm-up restarts it. A manager that stays busy for
 * IDLE_GIVE_UP_S (a hung request) or a compile that does not report done within COMPILE_GIVE_UP_S is not
 * waited for. One frame adds at most GATE_STEP_S to the warm-up and compile counters, so a stall cannot finish
 * them alone (the idle give-up counts real time). Never goes back to false.
 */
export function useIslandReady(filesSettled: boolean): boolean {
  const [ready, setReady] = useState(false);
  const s = useRef({ waited: 0, compile: 'none' as 'none' | 'running' | 'done', compileWaited: 0, warm: 0 });
  useFrame(({ gl, scene, camera }, delta) => {
    if (ready || !filesSettled) return;
    const st = s.current;
    st.waited += delta;
    const idle = !useProgress.getState().active || st.waited >= IDLE_GIVE_UP_S;
    if (!idle) {
      st.warm = 0;
      return;
    }
    if (st.compile === 'none') {
      st.compile = 'running';
      const done = () => {
        st.compile = 'done';
      };
      try {
        void Promise.resolve(gl.compileAsync(scene, camera)).then(done, done);
      } catch {
        done();
      }
    }
    const step = Math.min(delta, GATE_STEP_S);
    if (st.compile === 'running') {
      st.compileWaited += step;
      if (st.compileWaited < COMPILE_GIVE_UP_S) return;
      st.compile = 'done';
    }
    st.warm += step;
    if (st.warm >= WARMUP_S) setReady(true);
  });
  return ready;
}
