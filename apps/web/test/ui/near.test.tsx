import { render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SpecimenTank, SwaySprite } from '../../src/ui';

/*
 * The observers' root is the nearest scrolling ancestor (a room's body), so their root margins (300 px for a sway
 * sheet, 120 px for a tank's motion) reach below the room's fold; without a scroller it is the viewport (null).
 */
let made: { root: Element | Document | null | undefined; rootMargin: string | undefined; targets: Element[] }[] = [];
beforeEach(() => {
  made = [];
  vi.stubGlobal('IntersectionObserver', class {
    private rec: (typeof made)[number];
    constructor(_cb: IntersectionObserverCallback, opts?: IntersectionObserverInit) {
      this.rec = { root: opts?.root, rootMargin: opts?.rootMargin, targets: [] };
      made.push(this.rec);
    }
    observe(el: Element) { this.rec.targets.push(el); }
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

const observerOf = (el: Element) => made.find((m) => m.targets.includes(el));

it('a tank and a sway sprite inside a scrolling room body are observed against that body', () => {
  const { getByTestId, container } = render(
    <div data-testid="body" style={{ overflowY: 'auto' }}>
      <div style={{ overflow: 'hidden' }}>
        <SpecimenTank seed="h2"><SwaySprite src="/s/h2.webp" size={104} seed="h2" fallback={<img alt="" src="/t.png" />} /></SpecimenTank>
      </div>
    </div>,
  );
  const body = getByTestId('body');
  const tank = container.querySelector('.hud-tank')!;
  const sprite = container.querySelector('.hud-sway')!;
  expect(observerOf(tank)).toMatchObject({ root: body, rootMargin: '120px 0px' });
  expect(observerOf(sprite)).toMatchObject({ root: body, rootMargin: '300px 0px' });
});

it('without a scrolling ancestor the root is the viewport; one observer per root and margin is shared', () => {
  const { container } = render(
    <>
      <SpecimenTank seed="o2"><img alt="" src="/x.png" /></SpecimenTank>
      <SpecimenTank seed="n2"><img alt="" src="/y.png" /></SpecimenTank>
    </>,
  );
  const [a, b] = Array.from(container.querySelectorAll('.hud-tank'));
  expect(observerOf(a!)).toMatchObject({ root: null, rootMargin: '120px 0px' });
  expect(observerOf(b!)).toBe(observerOf(a!));
});
