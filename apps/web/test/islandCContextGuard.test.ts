import { describe, expect, it, vi } from 'vitest';
import { guardStaleDeletes } from '../src/island/c/contextGuard';

describe('delete guard after a restored WebGL context', () => {
  it('skips deleting objects made before the loss; objects made after it (also while three.js restores) are deleted', () => {
    const deleteTexture = vi.fn();
    const deleteProgram = vi.fn();
    const ctx = {
      createTexture: () => ({}),
      deleteTexture,
      createProgram: () => ({}),
      deleteProgram,
    } as unknown as WebGL2RenderingContext;
    const canvas = new EventTarget();
    const early = {}; // made before the guard: generation 0
    const guard = guardStaleDeletes(ctx, canvas);
    expect(guardStaleDeletes(ctx, canvas), 'once per context').toBe(guard);
    const before = ctx.createTexture()!;
    const prog = ctx.createProgram()!;
    ctx.deleteTexture(before);
    expect(deleteTexture).toHaveBeenCalledTimes(1);
    const old = ctx.createTexture()!;
    canvas.dispatchEvent(new Event('webglcontextlost'));
    const fresh = ctx.createTexture()!; // made by three.js's restore handler, or after it
    ctx.deleteTexture(old);
    ctx.deleteProgram(prog);
    ctx.deleteTexture(early as WebGLTexture);
    expect(deleteTexture, 'old objects are not deleted').toHaveBeenCalledTimes(1);
    expect(deleteProgram).not.toHaveBeenCalled();
    expect(guard.skipped).toBe(3);
    ctx.deleteTexture(fresh);
    expect(deleteTexture).toHaveBeenCalledTimes(2);
    ctx.deleteTexture(null);
    expect(deleteTexture, 'null passes through as before').toHaveBeenCalledTimes(3);
    guard.remove();
    ctx.deleteTexture(old);
    expect(deleteTexture, 'removed: the original method again').toHaveBeenCalledTimes(4);
    expect(ctx.deleteTexture).toBe(deleteTexture);
  });
});
