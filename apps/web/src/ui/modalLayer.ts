import { useEffect, useRef, type RefObject } from 'react';

/*
 * A modal layer shown on top of the page (and of an open room): everything else becomes inert, so neither the pointer,
 * the Tab key nor assistive tech can reach it, and Tab stays inside the layer.
 */

/**
 * Make every element outside `layer` inert: the siblings of the layer and of each of its ancestors up to <body>.
 * Elements that already were inert are left alone. The returned function takes the attribute off again (only where it
 * was set here), so call it before moving focus back behind the layer.
 */
export function isolateLayer(layer: HTMLElement): () => void {
  const made: HTMLElement[] = [];
  for (let el: HTMLElement | null = layer; el && el !== document.body; el = el.parentElement) {
    for (const sib of Array.from(el.parentElement?.children ?? [])) {
      if (sib === el || !(sib instanceof HTMLElement) || sib.hasAttribute('inert') || sib.tagName === 'SCRIPT') continue;
      sib.setAttribute('inert', '');
      made.push(sib);
    }
  }
  return () => made.forEach((el) => el.removeAttribute('inert'));
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keep Tab and Shift+Tab inside `layer` (use it as a keydown handler): Tab on the last control goes to the first,
 * Shift+Tab on the first control (or on the layer itself) goes to the last. Between them the browser's own Tab order
 * applies. Rooms (RoomShell) and modal layers over them share this one trap.
 */
export function trapTab(layer: HTMLElement, e: { key: string; shiftKey: boolean; preventDefault(): void }) {
  if (e.key !== 'Tab') return;
  const items = Array.from(layer.querySelectorAll<HTMLElement>(FOCUSABLE));
  if (items.length === 0) {
    e.preventDefault();
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement;
  const outside = !(active instanceof Node) || !layer.contains(active);
  if (e.shiftKey && (active === first || active === layer || outside)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || outside)) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * Run `layer` as a modal layer over the page while it is mounted: everything behind is inert; focus moves to what
 * `focusFirst` returns; Escape closes only this layer (a capture listener on window runs before a room's own Escape
 * handler and stops it). On close, the page behind stops being inert first, then focus goes back to where it was or,
 * when that control is gone, to the open room's frame. Returns the keydown handler that keeps Tab inside the layer.
 */
export function useModalLayer(layer: RefObject<HTMLElement | null>, onClose: () => void, focusFirst: () => HTMLElement | null | undefined) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const focusRef = useRef(focusFirst);
  focusRef.current = focusFirst;

  useEffect(() => {
    const release = layer.current ? isolateLayer(layer.current) : () => {};
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    focusRef.current()?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onCloseRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      // Not inert any more first: an inert element cannot take focus.
      release();
      if (opener?.isConnected && opener !== document.body) opener.focus();
      else document.querySelector<HTMLElement>('.room-frame')?.focus();
    };
  }, [layer]);

  return (e: { key: string; shiftKey: boolean; preventDefault(): void }) => {
    if (layer.current) trapTab(layer.current, e);
  };
}
