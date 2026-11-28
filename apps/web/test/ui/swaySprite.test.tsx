import { act, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SWAY_STEPS, SwaySprite } from '../../src/ui';

/* A controllable IntersectionObserver, matchMedia and Image. */
let near: (on: boolean) => void = () => {};
let images: { src: string; onload: (() => void) | null; onerror: (() => void) | null }[] = [];
let reduce = false;
beforeEach(() => {
  images = [];
  reduce = false;
  vi.stubGlobal('IntersectionObserver', class {
    private cb: IntersectionObserverCallback;
    constructor(cb: IntersectionObserverCallback) { this.cb = cb; }
    observe(el: Element) {
      near = (on) => act(() => this.cb([{ target: el, isIntersecting: on } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver));
    }
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') && reduce, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('Image', class {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    src = '';
    constructor() { images.push(this); }
  });
});
afterEach(() => vi.unstubAllGlobals());

const thumb = <img alt="" src="/assets/monsters/thumbs/h2.png" data-testid="thumb" />;
const sheetOf = (c: HTMLElement) => c.querySelector<HTMLElement>('.hud-sway-sheet');

it('shows the static thumb until near the viewport, then plays the loaded sheet; far again, the thumb comes back', () => {
  const { container, queryByTestId } = render(<SwaySprite src="/s/h2.webp" size={104} seed="h2" fallback={thumb} />);
  expect(queryByTestId('thumb')).not.toBeNull();
  expect(images).toHaveLength(0); // not fetched while far
  near(true);
  expect(images).toHaveLength(1);
  expect(images[0]!.src).toBe('/s/h2.webp');
  expect(queryByTestId('thumb')).not.toBeNull(); // still loading: the thumb is the placeholder
  act(() => images[0]!.onload?.());
  expect(queryByTestId('thumb')).toBeNull();
  const sheet = sheetOf(container)!;
  expect(sheet.style.backgroundImage).toContain('/s/h2.webp');
  expect(sheet.style.animationDelay).toMatch(/^-\d/);
  near(false);
  expect(sheetOf(container)).toBeNull();
  expect(queryByTestId('thumb')).not.toBeNull();
});

it('keeps the thumb when the sheet fails or there is none', () => {
  const failed = render(<SwaySprite src="/s/x.webp" size={64} seed="x" fallback={thumb} />);
  near(true);
  act(() => images[0]!.onerror?.());
  expect(sheetOf(failed.container)).toBeNull();
  expect(failed.queryByTestId('thumb')).not.toBeNull();
  failed.unmount();
  images = [];
  const none = render(<SwaySprite src={null} size={64} seed="y" fallback={thumb} />);
  near(true);
  expect(images).toHaveLength(0);
  expect(none.queryByTestId('thumb')).not.toBeNull();
});

it('under reduced motion never fetches the sheet and shows the thumb', () => {
  reduce = true;
  const { container, queryByTestId } = render(<SwaySprite src="/s/h2.webp" size={104} seed="h2" fallback={thumb} />);
  near(true);
  expect(images).toHaveLength(0);
  expect(sheetOf(container)).toBeNull();
  expect(queryByTestId('thumb')).not.toBeNull();
});

it('the keyframes ping-pong over the 6 x 4 sheet: frames 0..23..1 in 46 steps, transform only', () => {
  const css = readFileSync(join(__dirname, '../../src/ui/sway.css'), 'utf8');
  const body = css.match(/@keyframes hud-sway \{([\s\S]*?)\n\}/)![1]!;
  const stops = [...body.matchAll(/([\d.]+)% \{\s*transform: translate\((-?[\d.]+)%, (-?[\d.]+)%\);\s*\}/g)];
  expect(stops).toHaveLength(SWAY_STEPS + 1);
  const frames = stops.map((m) => Math.abs(Math.round(Number(m[2]) / (100 / 6))) + 6 * Math.abs(Math.round(Number(m[3]) / 25)));
  const expected = [...Array(24).keys(), ...Array.from({ length: 22 }, (_, i) => 22 - i), 0];
  expect(frames).toEqual(expected);
  stops.forEach((m, i) => expect(Number(m[1])).toBeCloseTo((i * 100) / SWAY_STEPS, 3));
  expect(css).toMatch(/animation: hud-sway 4s step-end infinite;/);
  expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.hud-sway-sheet\s*\{\s*animation: none;/);
});
