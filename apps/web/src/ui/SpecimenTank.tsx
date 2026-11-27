import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { bubblesFor, floatFor } from './specimen';

/*
 * One IntersectionObserver for every tank on the page. A tank runs its bubbles and float only while it is near the
 * viewport: the observer sets data-run on it, and the CSS pauses every animation in a tank without it. Where the browser
 * has no IntersectionObserver (tests, very old browsers) tanks simply always run.
 */
let observer: IntersectionObserver | null = null;
function watch(el: HTMLElement): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    el.dataset.run = '';
    return () => {};
  }
  observer ??= new IntersectionObserver((entries) => {
    for (const e of entries) {
      const t = e.target as HTMLElement;
      if (e.isIntersecting) t.dataset.run = '';
      else delete t.dataset.run;
    }
  }, { rootMargin: '120px 0px' });
  observer.observe(el);
  return () => observer?.unobserve(el);
}

export interface SpecimenTankProps {
  /** The item id: picks the bubbles and the float phase, the same ones on every render. */
  seed: string;
  /** The item's own colour (#rrggbb). The liquid mixes it toward the room slate, so many colours read as one set.
   *  Without it the liquid takes the room accent. */
  tint?: string;
  /** md: the picture a card is about (fills its box). sm: a small picture in a line of text (52 × 58 px). */
  size?: 'md' | 'sm';
  /** What floats in the liquid (an <img> or a sprite). */
  children: ReactNode;
  /** Text on the base plate (an opaque chip, e.g. a price tag); never on the liquid. */
  plate?: ReactNode;
  /** Powered down (a locked item): dark steel liquid, the emitter off, no bubbles and no float. Pass a static,
   *  darkened picture (Silhouette), not a sway sprite. */
  off?: boolean;
  /** Lit but still: no bubbles and no float (something finished, waiting to be taken out). */
  still?: boolean;
}

/**
 * A glass specimen tank from a science-fiction lab: a metal cap, dark glass round a liquid tinted by the item's colour
 * with a lit surface line, a vertical glass highlight, a base plate with an emitter glow in the room accent, and the item
 * floating in the middle while 9 or 10 bubbles rise from the base (about half in a stream from the emitter) and fade
 * at the surface.
 * Motion is CSS only (transform and opacity), seeded by `seed`. Under reduced motion the bubbles stand still at fixed
 * heights and the item does not float. Powered down (`off`), the tank is dark and still. `still`: lit, but no bubbles
 * and no float.
 * Decorative: the tank is hidden from assistive tech except its plate.
 */
export function SpecimenTank({ seed, tint, size = 'md', children, plate, off = false, still = false }: SpecimenTankProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const bubbles = useMemo(() => bubblesFor(seed, size), [seed, size]);
  const float = useMemo(() => floatFor(seed), [seed]);
  useEffect(() => (ref.current ? watch(ref.current) : undefined), []);

  const style = {
    ...(tint ? { '--tank-tint': tint } : {}),
    '--float-dur': `${float.duration}s`,
    '--float-delay': `${float.delay}s`,
    '--float-tilt': `${float.tilt}deg`,
  } as CSSProperties;

  return (
    <span ref={ref} className={`hud-tank${size === 'sm' ? ' hud-tank--sm' : ''}`} data-off={off ? '' : undefined}
      data-still={still && !off ? '' : undefined} style={style}>
      <span aria-hidden="true" className="hud-tank-cap" />
      <span aria-hidden="true" className="hud-tank-glass">
        <span className="hud-tank-liquid">
          {!off && !still && bubbles.map((b, i) => (
            <span key={i} className="hud-tank-bubble" style={{
              left: `${b.x}%`,
              '--b-size': `${b.size}px`,
              '--b-dur': `${b.duration}s`,
              '--b-delay': `${b.delay}s`,
              '--b-drift': `${b.drift}px`,
              '--b-still': `${-b.still}%`,
            } as CSSProperties} />
          ))}
        </span>
        <span className="hud-tank-float">
          <span className="hud-tank-item">{children}</span>
        </span>
        <span className="hud-tank-shine" />
      </span>
      <span aria-hidden="true" className="hud-tank-base" />
      {plate && <span className="hud-tank-plate">{plate}</span>}
    </span>
  );
}
