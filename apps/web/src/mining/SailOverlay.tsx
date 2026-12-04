import { useEffect, useState } from 'react';
import { useUi } from '../state/ui';
import './mining.css';

/** The screen darkens for this long, then the island is switched. */
export const SAIL_OUT_MS = 600;
/** Then it clears for this long. The two fades are 1200 ms (design 6.1: at most 2 s). */
export const SAIL_IN_MS = 600;
/**
 * Between the two fades the screen stays dark for this many animation frames. Mounting the new island blocks the page
 * for a while (longer on a slow GPU); a fade started before that would be over by the time anything is drawn.
 */
export const SAIL_FRAMES = 2;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The trip between the two islands: the screen darkens while a ship crosses it, the island is switched under the
 * dark, and the screen clears. A click or any key skips it. With reduced motion there is no ship, only the fade.
 * Mounted once in the game screen; draws nothing while no trip is under way.
 */
export function SailOverlay() {
  const sailing = useUi((s) => s.sailing);
  return sailing ? <Trip /> : null;
}

function Trip() {
  const arrive = useUi((s) => s.arrive);
  const landed = useUi((s) => s.landed);
  const [phase, setPhase] = useState<'out' | 'in'>('out');
  const [reduced] = useState(prefersReducedMotion);
  useEffect(() => {
    const skip = () => {
      arrive();
      landed();
    };
    let frame = 0;
    let end: ReturnType<typeof setTimeout> | undefined;
    // Wait `left` frames with the new island mounted, then clear the screen.
    const hold = (left: number) => {
      if (left > 0) {
        frame = requestAnimationFrame(() => hold(left - 1));
        return;
      }
      setPhase('in');
      end = setTimeout(landed, SAIL_IN_MS);
    };
    const mid = setTimeout(() => {
      arrive();
      hold(SAIL_FRAMES);
    }, SAIL_OUT_MS);
    window.addEventListener('keydown', skip);
    return () => {
      clearTimeout(mid);
      clearTimeout(end);
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', skip);
    };
  }, [arrive, landed]);
  return (
    <div data-testid="sail-overlay" data-phase={phase} data-motion={reduced ? 'reduced' : 'full'} className="sail-overlay"
      onClick={() => {
        arrive();
        landed();
      }}>
      {!reduced && (
        <svg className="sail-ship" aria-hidden="true" width="120" height="96" viewBox="0 0 120 96">
          <path d="M58 6v58M58 10l34 46H58zM52 18L26 56h26z" fill="currentColor" />
          <path d="M10 66h100l-14 20H24z" fill="currentColor" />
        </svg>
      )}
    </div>
  );
}
