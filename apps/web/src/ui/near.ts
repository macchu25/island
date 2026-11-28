import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';

/*
 * Shared IntersectionObservers for elements that run or load something heavy only near what the player sees (a sway
 * sheet, a tank's bubbles). A root margin only grows the observer's root: inside a room the element scrolls in the
 * room's body, not in the viewport, so each element is observed against its nearest scrolling ancestor (found once,
 * when it is first observed), or the viewport when it has none. One observer per root and margin, dropped when it
 * watches nothing. Without IntersectionObserver (tests, old browsers) nothing is reported.
 */

/** The closest ancestor that scrolls (overflow auto or scroll on either axis), or null for the viewport. */
export function scrollRoot(el: Element): Element | null {
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (/(auto|scroll|overlay)/.test(`${s.overflow} ${s.overflowY} ${s.overflowX}`)) return p;
  }
  return null;
}

interface Watcher {
  io: IntersectionObserver;
  callbacks: Map<Element, (near: boolean) => void>;
}
const watchers = new Map<Element | null, Map<string, Watcher>>();

/** Call `cb` with true or false each time `el` comes within `margin` (CSS root margin) of its scroll root, or leaves. */
export function observeNear(el: Element, margin: string, cb: (near: boolean) => void): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  const root = scrollRoot(el);
  let byMargin = watchers.get(root);
  if (!byMargin) watchers.set(root, (byMargin = new Map()));
  let w = byMargin.get(margin);
  if (!w) {
    const callbacks = new Map<Element, (near: boolean) => void>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) callbacks.get(e.target)?.(e.isIntersecting);
    }, { root, rootMargin: margin });
    w = { io, callbacks };
    byMargin.set(margin, w);
  }
  const watcher = w;
  const group = byMargin;
  watcher.callbacks.set(el, cb);
  watcher.io.observe(el);
  return () => {
    watcher.callbacks.delete(el);
    watcher.io.unobserve(el);
    if (watcher.callbacks.size > 0) return;
    watcher.io.disconnect();
    group.delete(margin);
    if (group.size === 0) watchers.delete(root);
  };
}

/** True while the element is within 300 px above or below what its scroll root shows. */
export function useNear(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => (ref.current ? observeNear(ref.current, '300px 0px', setNear) : undefined), [ref]);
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
