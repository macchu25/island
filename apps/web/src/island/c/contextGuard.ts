/**
 * After a lost WebGL context is restored, objects made before the loss (textures, buffers, programs, ...) belong to
 * the lost context: deleting one is a no-op that logs "INVALID_OPERATION: delete: object does not belong to this
 * context". three.js deletes them anyway when an old texture, material or render target is disposed after the
 * restore (its dispose listeners from before the loss still hold the old GL objects), and so do our own disposals.
 *
 * The guard tags every GL object with the context generation it was made in (the generation goes up at each
 * `webglcontextlost`, so objects three.js makes while it restores belong to the new one) and skips a delete of an
 * object from an older generation. Objects made before the guard was installed count as generation 0.
 */
const GEN = '__chemimonGen';

const PAIRS = [
  ['createTexture', 'deleteTexture'],
  ['createBuffer', 'deleteBuffer'],
  ['createFramebuffer', 'deleteFramebuffer'],
  ['createRenderbuffer', 'deleteRenderbuffer'],
  ['createProgram', 'deleteProgram'],
  ['createShader', 'deleteShader'],
  ['createVertexArray', 'deleteVertexArray'],
  ['createQuery', 'deleteQuery'],
  ['createSampler', 'deleteSampler'],
  ['createTransformFeedback', 'deleteTransformFeedback'],
  ['fenceSync', 'deleteSync'],
] as const;

type Fn = (...args: unknown[]) => unknown;
type Tagged = { [GEN]?: number };

export interface ContextGuard {
  /** Deletes skipped because the object belonged to a lost context. */
  readonly skipped: number;
  readonly generation: number;
  remove(): void;
}

const installed = new WeakMap<object, ContextGuard>();

export function guardStaleDeletes(ctx: WebGLRenderingContext | WebGL2RenderingContext, canvas: EventTarget): ContextGuard {
  const existing = installed.get(ctx);
  if (existing) return existing;
  const target = ctx as unknown as Record<string, Fn | undefined>;
  let generation = 0;
  let skipped = 0;
  const restore: (() => void)[] = [];
  for (const [create, del] of PAIRS) {
    const make = target[create];
    const drop = target[del];
    if (typeof make !== 'function' || typeof drop !== 'function') continue;
    const hadOwnMake = Object.prototype.hasOwnProperty.call(target, create);
    const hadOwnDrop = Object.prototype.hasOwnProperty.call(target, del);
    target[create] = function (this: unknown, ...args: unknown[]) {
      const o = make.apply(ctx, args);
      if (o && typeof o === 'object') (o as Tagged)[GEN] = generation;
      return o;
    };
    target[del] = function (this: unknown, ...args: unknown[]) {
      const o = args[0];
      if (o && typeof o === 'object' && ((o as Tagged)[GEN] ?? 0) !== generation) {
        skipped += 1;
        return undefined;
      }
      return drop.apply(ctx, args);
    };
    restore.push(() => {
      if (hadOwnMake) target[create] = make;
      else delete target[create];
      if (hadOwnDrop) target[del] = drop;
      else delete target[del];
    });
  }
  const onLost = () => {
    generation += 1;
  };
  canvas.addEventListener('webglcontextlost', onLost, false);
  const guard: ContextGuard = {
    get skipped() {
      return skipped;
    },
    get generation() {
      return generation;
    },
    remove() {
      canvas.removeEventListener('webglcontextlost', onLost, false);
      for (const r of restore) r();
      installed.delete(ctx);
    },
  };
  installed.set(ctx, guard);
  return guard;
}
