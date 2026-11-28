import { POINTER_QUIET_MS } from './quality';

/** A pointer that is "down" but sent no pointer event for this long is taken as released (a lost pointerup). */
export const POINTER_STALE_MS = 5000;

/**
 * Knows whether a pointer is down on the canvas, only by listening (passive, never preventDefault), so the camera
 * controls behave exactly as before. Down: `pointerdown` on the canvas. Up: `pointerup`, `pointercancel` or
 * `lostpointercapture` anywhere in the window. A lost release can never hold "down" for ever: a `pointermove` with
 * no button pressed (`buttons === 0`), a window blur, a hidden tab, or POINTER_STALE_MS without any pointer event
 * clears every pointer. `quiet()` is true when no pointer is down and the last release was POINTER_QUIET_MS ago or more.
 */
export class PointerGate {
  private down = new Set<number>();
  private lastUp = -Infinity;
  private lastEvent = -Infinity;
  private off: () => void = () => {};

  constructor(private now: () => number = () => performance.now()) {}

  attach(target: EventTarget, win: Window & typeof globalThis = window): () => void {
    this.off();
    const onDown = (e: Event) => this.press((e as PointerEvent).pointerId ?? 0);
    const onUp = (e: Event) => this.release((e as PointerEvent).pointerId ?? 0);
    const onMove = (e: Event) => this.move((e as PointerEvent).buttons ?? 0);
    const clear = () => this.clear();
    const onVisibility = () => {
      if (win.document.hidden) this.clear();
    };
    const opts = { passive: true, capture: true } as const;
    target.addEventListener('pointerdown', onDown, opts);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) win.addEventListener(t, onUp, opts);
    win.addEventListener('pointermove', onMove, opts);
    win.addEventListener('blur', clear);
    win.document.addEventListener('visibilitychange', onVisibility);
    this.off = () => {
      target.removeEventListener('pointerdown', onDown, opts);
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) win.removeEventListener(t, onUp, opts);
      win.removeEventListener('pointermove', onMove, opts);
      win.removeEventListener('blur', clear);
      win.document.removeEventListener('visibilitychange', onVisibility);
      this.off = () => {};
    };
    return this.off;
  }

  press(id: number): void {
    this.lastEvent = this.now();
    this.down.add(id);
  }

  release(id: number): void {
    this.lastEvent = this.now();
    if (this.down.delete(id)) this.lastUp = this.now();
  }

  /** A move with no button pressed: whatever was down was released without a pointerup reaching us. */
  move(buttons: number): void {
    this.lastEvent = this.now();
    if (buttons === 0) this.clear();
  }

  clear(): void {
    if (this.down.size > 0) this.lastUp = this.now();
    this.down.clear();
  }

  private expire(): void {
    if (this.down.size > 0 && this.now() - this.lastEvent >= POINTER_STALE_MS) this.clear();
  }

  get isDown(): boolean {
    this.expire();
    return this.down.size > 0;
  }

  quiet(): boolean {
    this.expire();
    return this.down.size === 0 && this.now() - this.lastUp >= POINTER_QUIET_MS;
  }
}
