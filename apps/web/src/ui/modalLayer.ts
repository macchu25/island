import { useEffect, useRef, type RefObject } from 'react';

/*
 * Modal layers shown on top of the page (and of an open room). Every open layer is on one stack; the layer opened last
 * is the top. Everything outside the TOP layer is inert, lower layers included, so neither the pointer, the Tab key
 * nor assistive tech can reach it, and Tab stays inside the top layer. Escape closes only the top layer.
 */

interface Layer {
  el: HTMLElement;
  /** Where focus goes back when this layer closes (if it is still in the page and not inert). */
  opener: HTMLElement | null;
  close: RefObject<() => void>;
  focusFirst: RefObject<() => HTMLElement | null | undefined>;
}

/** Open layers, in the order they opened: the last one is the top. */
const stack: Layer[] = [];
/** Elements made inert here; inert set by anyone else is never touched. */
const made = new Set<HTMLElement>();
let watcher: MutationObserver | null = null;

/** The siblings of `top` and of each of its ancestors up to <body>: everything that is not the top layer. */
function outside(top: HTMLElement): Set<HTMLElement> {
  const out = new Set<HTMLElement>();
  for (let el: HTMLElement | null = top; el && el !== document.body; el = el.parentElement) {
    for (const sib of Array.from(el.parentElement?.children ?? [])) {
      if (sib !== el && sib instanceof HTMLElement && sib.tagName !== 'SCRIPT') out.add(sib);
    }
  }
  return out;
}

/** The top layer that is still in the page (React removes a layer's DOM before its effect cleanup runs). */
const topLayer = () => [...stack].reverse().find((l) => l.el.isConnected);

/**
 * Make the page match the stack: inert everywhere outside the top layer, nowhere when no layer is open. Elements added
 * to the page later (a room mounting behind the layer) are caught by a MutationObserver on the top layer's ancestors.
 */
function sync() {
  const top = topLayer()?.el;
  const want = top ? outside(top) : new Set<HTMLElement>();
  for (const el of made) {
    if (want.has(el)) continue;
    el.removeAttribute('inert');
    made.delete(el);
  }
  for (const el of want) {
    if (made.has(el) || el.hasAttribute('inert')) continue;
    el.setAttribute('inert', '');
    made.add(el);
  }
  watcher?.disconnect();
  if (!top || typeof MutationObserver === 'undefined') return;
  watcher ??= new MutationObserver(sync);
  for (let p = top.parentElement; p; p = p === document.body ? null : p.parentElement) watcher.observe(p, { childList: true });
}

/** One capture listener on window for every layer: it runs before a room's own Escape handler and stops it. */
function onEscape(e: KeyboardEvent) {
  if (e.key !== 'Escape') return;
  const top = stack.at(-1);
  if (!top) return;
  e.stopImmediatePropagation();
  top.close.current();
}

const usable = (el: HTMLElement | null): el is HTMLElement =>
  !!el && el !== document.body && el.isConnected && !el.closest('[inert]');

function push(layer: Layer) {
  stack.push(layer);
  if (stack.length === 1) window.addEventListener('keydown', onEscape, true);
  // The new top may have been marked inert already (added to the page before this effect ran): sync clears that.
  sync();
  layer.focusFirst.current()?.focus();
}

function remove(layer: Layer) {
  const i = stack.indexOf(layer);
  if (i < 0) return;
  const wasTop = i === stack.length - 1;
  stack.splice(i, 1);
  if (stack.length === 0) window.removeEventListener('keydown', onEscape, true);
  // A lower layer closed first: the layer above it inherits its opener when its own one was inside it or is gone.
  const above = wasTop ? undefined : stack[i];
  if (above && (!above.opener?.isConnected || layer.el.contains(above.opener))) above.opener = layer.opener;
  // Not inert any more first: an inert element cannot take focus.
  sync();
  // Focus stays in the top layer when a lower one closes.
  if (!wasTop) return;
  if (usable(layer.opener)) {
    layer.opener.focus();
    return;
  }
  const next = topLayer();
  const target = next ? (next.focusFirst.current() ?? next.el) : document.querySelector<HTMLElement>('.room-frame');
  target?.focus();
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
  const outsideLayer = !(active instanceof Node) || !layer.contains(active);
  if (e.shiftKey && (active === first || active === layer || outsideLayer)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || outsideLayer)) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * Run `layer` as a modal layer over the page while it is mounted. It goes on top of the layer stack: everything outside
 * it (the page, an open room, a layer opened before it) is inert; focus moves to what `focusFirst` returns; Escape
 * closes only the top layer. On close, the page is synced first (a lower layer, or the page, stops being inert), then
 * focus goes back to where it was when that control is still there and not inert, else to the layer now on top, else
 * to the open room's frame. A lower layer that closes first moves no focus and leaves the top layer modal.
 * Returns the keydown handler that keeps Tab inside the layer.
 */
export function useModalLayer(layer: RefObject<HTMLElement | null>, onClose: () => void, focusFirst: () => HTMLElement | null | undefined) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const focusRef = useRef(focusFirst);
  focusRef.current = focusFirst;

  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    const active = document.activeElement;
    const entry: Layer = { el, opener: active instanceof HTMLElement && active !== document.body ? active : null, close: onCloseRef, focusFirst: focusRef };
    push(entry);
    return () => remove(entry);
  }, [layer]);

  return (e: { key: string; shiftKey: boolean; preventDefault(): void }) => {
    if (layer.current) trapTab(layer.current, e);
  };
}
