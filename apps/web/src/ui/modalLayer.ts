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

/** Keep Tab and Shift+Tab inside `layer`: from the last control to the first, and back. Use it as a keydown handler. */
export function trapTab(layer: HTMLElement, e: { key: string; shiftKey: boolean; preventDefault(): void }) {
  if (e.key !== 'Tab') return;
  const items = Array.from(layer.querySelectorAll<HTMLElement>(FOCUSABLE));
  e.preventDefault();
  if (items.length === 0) return;
  const at = items.indexOf(document.activeElement as HTMLElement);
  const next = e.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at === -1 || at === items.length - 1 ? 0 : at + 1);
  items[next]!.focus();
}
