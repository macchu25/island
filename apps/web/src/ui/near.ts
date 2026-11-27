import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';

/*
 * One IntersectionObserver for every element that loads something heavy only near the viewport (a sway sheet).
 * "Near" is within 300 px above or below the viewport. Without IntersectionObserver (tests, old browsers) nothing is
 * ever near, so callers keep their light fallback.
 */
const callbacks = new Map<Element, (near: boolean) => void>();
let observer: IntersectionObserver | null = null;

function observe(el: Element, cb: (near: boolean) => void): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  observer ??= new IntersectionObserver((entries) => {
    for (const e of entries) callbacks.get(e.target)?.(e.isIntersecting);
  }, { rootMargin: '300px 0px' });
  callbacks.set(el, cb);
  observer.observe(el);
  return () => {
    callbacks.delete(el);
    observer?.unobserve(el);
  };
}

/** True while the element is within 300 px of the viewport. */
export function useNear(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => (ref.current ? observe(ref.current, setNear) : undefined), [ref]);
  return near;
}

const REDUCE = '(prefers-reduced-motion: reduce)';
const subscribeMotion = (l: () => void) => {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const m = window.matchMedia(REDUCE);
  m.addEventListener('change', l);
  return () => m.removeEventListener('change', l);
};

/** True when the player asked for reduced motion (follows the setting live). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeMotion, () => typeof window !== 'undefined' && !!window.matchMedia?.(REDUCE).matches, () => false);
}
