import { render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { SpecimenTank } from '../../src/ui';
import { BUBBLE_LIMITS, bubblesFor, floatFor } from '../../src/ui/specimen';

const CSS = readFileSync(join(__dirname, '../../src/ui/tank.css'), 'utf8');

afterEach(() => vi.unstubAllGlobals());

it('the same seed gives the same bubbles and float; another seed gives others', () => {
  expect(bubblesFor('h2')).toEqual(bubblesFor('h2'));
  expect(floatFor('h2')).toEqual(floatFor('h2'));
  expect(bubblesFor('h2')).not.toEqual(bubblesFor('o2'));
  expect(floatFor('h2')).not.toEqual(floatFor('o2'));
});

it.each(['h2', 'o2', 'nacl', 'solar', 'c6h12o6', 'x'])('bubbles of %s stay inside the brief limits', (seed) => {
  for (const size of ['md', 'sm'] as const) {
    const bs = bubblesFor(seed, size);
    expect(bs.length).toBeGreaterThanOrEqual(9);
    expect(bs.length).toBeLessThanOrEqual(10);
    const [smin, smax] = BUBBLE_LIMITS.size[size];
    for (const b of bs) {
      expect(b.size).toBeGreaterThanOrEqual(smin);
      expect(b.size).toBeLessThanOrEqual(smax);
      expect(b.duration).toBeGreaterThanOrEqual(2.5);
      expect(b.duration).toBeLessThanOrEqual(6);
      expect(b.delay).toBeLessThanOrEqual(0);
      expect(b.delay).toBeGreaterThanOrEqual(-b.duration);
      expect(Math.abs(b.drift)).toBeLessThanOrEqual(6);
      expect(b.x).toBeGreaterThanOrEqual(10);
      expect(b.x).toBeLessThanOrEqual(86);
    }
    // About half rise in a stream: within 6 % of one column, off the middle.
    const stream = bs.slice(0, Math.floor(bs.length / 2)).map((b) => b.x);
    expect(Math.max(...stream) - Math.min(...stream)).toBeLessThanOrEqual(6);
    const mid = stream.reduce((a, b) => a + b, 0) / stream.length;
    expect(Math.abs(mid - 50)).toBeGreaterThanOrEqual(3);
  }
  const f = floatFor(seed);
  expect(f.duration).toBeGreaterThanOrEqual(3);
  expect(f.duration).toBeLessThanOrEqual(5);
  expect(Math.abs(f.tilt)).toBeGreaterThanOrEqual(1);
  expect(Math.abs(f.tilt)).toBeLessThanOrEqual(2.5);
});

it('renders the seeded bubbles, the item and the plate; at most 12 animated parts', () => {
  const { container, getByText } = render(
    <SpecimenTank seed="h2" tint="#88ccff" plate={<span>2 Xu / con</span>}><img alt="" src="/x.png" /></SpecimenTank>,
  );
  const bubbles = container.querySelectorAll('.hud-tank-bubble');
  expect(bubbles).toHaveLength(bubblesFor('h2').length);
  // With the sway sprite (one more), at most 12.
  expect(container.querySelectorAll('.hud-tank-bubble, .hud-tank-float').length).toBeLessThanOrEqual(11);
  expect((bubbles[0] as HTMLElement).style.getPropertyValue('--b-dur')).toBe(`${bubblesFor('h2')[0]!.duration}s`);
  expect((container.firstChild as HTMLElement).style.getPropertyValue('--tank-tint')).toBe('#88ccff');
  expect(container.querySelector('.hud-tank-item img')).not.toBeNull();
  // The plate is the only part a screen reader reads.
  expect(getByText('2 Xu / con').closest('[aria-hidden]')).toBeNull();
});

it('runs only while near the viewport (one shared IntersectionObserver)', () => {
  const observed: Element[] = [];
  let callback: IntersectionObserverCallback = () => {};
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb: IntersectionObserverCallback) { callback = cb; }
    observe(el: Element) { observed.push(el); }
    unobserve() {}
    disconnect() {}
  });
  const { container } = render(<SpecimenTank seed="o2"><img alt="" src="/x.png" /></SpecimenTank>);
  const tank = container.firstChild as HTMLElement;
  expect(observed).toContain(tank);
  expect(tank.dataset.run).toBeUndefined();
  callback([{ target: tank, isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
  expect(tank.dataset.run).toBe('');
  callback([{ target: tank, isIntersecting: false } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
  expect(tank.dataset.run).toBeUndefined();
});

it('CSS: paused off screen, frozen under reduced motion (last rule), transform and opacity only, no filter', () => {
  expect(CSS).toMatch(/\.hud-tank:not\(\[data-run\]\)[^{]*\{\s*animation-play-state: paused;/);
  const reduced = CSS.slice(CSS.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
  expect(reduced).toMatch(/\.hud-tank-float,\s*\.hud-tank-bubble\s*\{\s*animation: none;/);
  // Nothing after the reduced-motion block can turn an animation back on.
  expect(reduced.slice(reduced.indexOf('}') + 1)).not.toMatch(/animation(-name)?:/);
  for (const kf of CSS.matchAll(/@keyframes [\w-]+\s*\{([\s\S]*?)\n\}/g)) {
    const props = [...kf[1]!.matchAll(/([\w-]+):/g)].map((m) => m[1]);
    expect(props.every((p) => p === 'transform' || p === 'opacity'), kf[0].split('{')[0]).toBe(true);
  }
  expect(CSS.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/\bfilter:/);
});
