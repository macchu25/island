import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { hashSeed } from './specimen';
import { useNear, useReducedMotion } from './near';

/** One forward-and-back sway (24 frames there, 22 back), seconds. */
export const SWAY_SECONDS = 4;
/** Steps in one ping-pong cycle of a 24-frame sheet: frames 0..23, then 22..1. */
export const SWAY_STEPS = 46;

/**
 * A pre-rendered sway loop (a 6 x 4 sprite sheet of 24 frames, art/blender/sway.py) played with CSS steps, in place of a
 * static picture of the same framing. The static picture (`fallback`) shows:
 * - until the sheet has loaded, and if it fails or `src` is null;
 * - while the element is far from the viewport (the sheet is not even fetched, and a played sheet is dropped again);
 * - under reduced motion (the sheet is never fetched).
 * `seed` picks where in the sway an item starts and which way it is turning, so neighbours do not turn in step; every
 * start is near the middle of the sway, which matches the static picture.
 */
export function SwaySprite({ src, size, seed, fallback }: { src: string | null; size: number; seed: string; fallback: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const near = useNear(ref);
  const reduced = useReducedMotion();
  const want = Boolean(src) && near && !reduced;
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!want || !src || loaded === src || failed === src) return;
    const img = new Image();
    img.onload = () => setLoaded(src);
    img.onerror = () => setFailed(src);
    img.src = src;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [want, src, loaded, failed]);

  const play = want && loaded === src;
  // Start at step 11 (frame 11, turning right) or step 34 (frame 12, turning back left).
  const step = hashSeed(`${seed}:sway`) % 2 === 0 ? 11 : 34;
  const style = play ? ({ backgroundImage: `url("${src}")`, animationDelay: `${-(step * SWAY_SECONDS) / SWAY_STEPS}s` } as CSSProperties) : undefined;
  return (
    <span ref={ref} className="hud-sway" data-sway={play ? 'play' : 'still'} style={{ width: size, height: size }}>
      {play ? <span aria-hidden="true" className="hud-sway-sheet" style={style} /> : fallback}
    </span>
  );
}
