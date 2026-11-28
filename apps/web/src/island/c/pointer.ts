import { POINTER_QUIET_MS } from './quality';

/**
 * Knows whether a pointer is down on the canvas, only by listening (passive, never preventDefault), so the camera
 * controls behave exactly as before. Down: `pointerdown` on the canvas. Up: `pointerup`, `pointercancel` or
 * `lostpointercapture` anywhere in the window. A window blur or a hidden tab clears every pointer, so a lost
 * release can never hold the level for ever. `quiet()` is true when no pointer is down and the last release
 * was POINTER_QUIET_MS ago or more.
 */
export class PointerGate {
  private down = new Set<number>();
  private lastUp = -Infinity;
  private off: () => void = () => {};

  constructor(private now: () => number = () => performance.now()) {}

  attach(target: EventTarget, win: Window & typeof globalThis = window): () => void {
    this.off();
    const onDown = (e: Event) => this.press((e as PointerEvent).pointerId ?? 0);
    const onUp = (e: Event) => this.release((e as PointerEvent).pointerId ?? 0);
    const clear = () => this.clear();
    const onVisibility = () => {
      if (win.document.hidden) this.clear();
    };
    const opts = { passive: true, capture: true } as const;
    target.addEventListener('pointerdown', onDown, opts);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) win.addEventListener(t, onUp, opts);
    win.addEventListener('blur', clear);
    win.document.addEventListener('visibilitychange', onVisibility);
    this.off = () => {
      target.removeEventListener('pointerdown', onDown, opts);
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) win.removeEventListener(t, onUp, opts);
      win.removeEventListener('blur', clear);
      win.document.removeEventListener('visibilitychange', onVisibility);
      this.off = () => {};
    };
    return this.off;
  }

  press(id: number): void {
    this.down.add(id);
  }

  release(id: number): void {
    if (this.down.delete(id)) this.lastUp = this.now();
  }

  clear(): void {
    if (this.down.size > 0) this.lastUp = this.now();
    this.down.clear();
  }

  get isDown(): boolean {
    return this.down.size > 0;
  }

  quiet(): boolean {
    return this.down.size === 0 && this.now() - this.lastUp >= POINTER_QUIET_MS;
  }

  /** Resolves on the first quiet moment (checked every 50 ms). */
  whenQuiet(): Promise<void> {
    if (this.quiet()) return Promise.resolve();
    return new Promise((resolve) => {
      const check = () => (this.quiet() ? resolve() : setTimeout(check, 50));
      setTimeout(check, 50);
    });
  }
}
