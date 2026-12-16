import type { Material, MeshStandardMaterial, WebGLProgramParametersWithUniforms } from 'three';

/**
 * Moving water on the home island: the terrain's river and falls materials (named in the manifest's
 * `terrain.water`) get a drifting pattern in the fragment shader. No texture and no extra draw call: the exported
 * material is cloned once (Looks in Modules.tsx) and its shader patched.
 *
 * The UVs come from the terrain recipe: u runs across the water from 0 to 1, v is the distance along the flow in
 * world units (down the face on a fall), growing downstream. Water with u outside 0..1 keeps its exported look.
 */

/** The manifest's `terrain.water`: the material names of the river and of the falls. */
export interface WaterNames {
  river: string;
  falls: string;
}
export type FlowKind = keyof WaterNames;

/** World units a second along the flow: slow on the river, fast down the falls. */
export const FLOW_SPEED: Record<FlowKind, number> = { river: 0.6, falls: 3 };
/** The second ripple layer drifts at this share of the speed, so the ripples change shape as they go. */
export const FLOW_LAG = 0.7;
/**
 * The pattern repeats every FLOW_PERIOD units along v (every noise layer has a whole number of cells in it), so the
 * shift is kept modulo this: exact in single precision however long the scene runs, and without a jump.
 */
export const FLOW_PERIOD = 40;
/** The longest frame step the water moves by (a stalled tab does not make it leap). */
export const FLOW_MAX_DT = 0.1;
/** Matte, the island's painted look: no mirror shine on moving water. */
export const FLOW_LOOK = { minRoughness: 0.6, envMapIntensity: 0.3 } as const;

const isName = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** `terrain.water`; null unless both names are non-empty strings. */
export function parseWater(v: unknown): WaterNames | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const { river, falls } = v as Record<string, unknown>;
  return isName(river) && isName(falls) ? { river, falls } : null;
}

/** The kind of a material name; the river wins when both names are the same. */
export function flowKind(names: WaterNames | null, name: string): FlowKind | null {
  if (!names) return null;
  if (name === names.river) return 'river';
  if (name === names.falls) return 'falls';
  return null;
}

/** The scene seconds after a frame of dt: unchanged while still (paused, reduced motion). */
export function flowSeconds(s: number, dt: number, still: boolean): number {
  return still ? s : s + Math.min(Math.max(dt, 0), FLOW_MAX_DT);
}

/** The two layers' shifts along v after `seconds`, modulo FLOW_PERIOD. */
export function flowShift(kind: FlowKind, seconds: number): [number, number] {
  const d = FLOW_SPEED[kind] * seconds;
  const wrap = (x: number) => ((x % FLOW_PERIOD) + FLOW_PERIOD) % FLOW_PERIOD;
  return [wrap(d), wrap(d * FLOW_LAG)];
}

const DECLS = /* glsl */ `
uniform vec2 uFlowShift;
varying vec2 vFlowUv;
float flowHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
// Value noise; along y the lattice repeats every 'period' cells (period = FLOW_PERIOD x the layer's scale).
float flowNoise(vec2 p, float period) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 s = f * f * (3.0 - 2.0 * f);
  float y0 = mod(i.y, period);
  float y1 = mod(i.y + 1.0, period);
  float a = flowHash(vec2(i.x, y0));
  float b = flowHash(vec2(i.x + 1.0, y0));
  float c = flowHash(vec2(i.x, y1));
  float d = flowHash(vec2(i.x + 1.0, y1));
  return mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
}
`;

// Every layer's v scale times FLOW_PERIOD (40) is a whole number: 0.8 -> 32, 1.75 -> 70, 0.375 -> 15, 0.625 -> 25, 1.25 -> 50.
const RIVER = /* glsl */ `
{
  float flowOn = step(0.0, vFlowUv.x) * step(vFlowUv.x, 1.0);
  float v1 = vFlowUv.y - uFlowShift.x * flowOn;
  float v2 = vFlowUv.y - uFlowShift.y * flowOn;
  float rip = 0.6 * flowNoise(vec2(vFlowUv.x * 3.0, v1 * 0.8), 32.0) + 0.4 * flowNoise(vec2(vFlowUv.x * 7.0 + 3.1, v2 * 1.75), 70.0);
  diffuseColor.rgb *= 1.0 + flowOn * (0.12 * rip - 0.06);
  float edge = 1.0 - smoothstep(0.0, 0.22, min(vFlowUv.x, 1.0 - vFlowUv.x));
  float streak = flowNoise(vec2(vFlowUv.x * 16.0, v1 * 0.375), 15.0);
  float foam = flowOn * smoothstep(0.8 - 0.16 * edge, 0.96, streak) * (0.3 + 0.35 * edge);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.84, 0.84), foam);
}
`;

const FALLS = /* glsl */ `
{
  float flowOn = step(0.0, vFlowUv.x) * step(vFlowUv.x, 1.0);
  float v1 = vFlowUv.y - uFlowShift.x * flowOn;
  float v2 = vFlowUv.y - uFlowShift.y * flowOn;
  float s = 0.6 * flowNoise(vec2(vFlowUv.x * 10.0, v1 * 0.625), 25.0) + 0.4 * flowNoise(vec2(vFlowUv.x * 23.0 + 5.0, v2 * 1.25), 50.0);
  float foam = flowOn * (0.22 + 0.5 * smoothstep(0.45, 0.9, s));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.87, 0.87), foam);
}
`;

const ANCHOR = { common: '#include <common>', uv: '#include <uv_vertex>', color: '#include <color_fragment>' } as const;

function insertAfter(src: string, anchor: string, code: string, where: string): string {
  if (!src.includes(anchor)) throw new Error(`flow: no ${anchor} in the ${where} shader`);
  return src.replace(anchor, `${anchor}\n${code}`);
}

/** Patches a standard material's shader source (the text onBeforeCompile receives). Throws when an anchor is missing. */
export function patchFlowShader(shader: Pick<WebGLProgramParametersWithUniforms, 'uniforms' | 'vertexShader' | 'fragmentShader'>, kind: FlowKind, shift: { value: [number, number] }): void {
  shader.uniforms.uFlowShift = shift;
  let vs = insertAfter(shader.vertexShader, ANCHOR.common, 'varying vec2 vFlowUv;', 'vertex');
  vs = insertAfter(vs, ANCHOR.uv, 'vFlowUv = uv;', 'vertex');
  let fs = insertAfter(shader.fragmentShader, ANCHOR.common, DECLS, 'fragment');
  fs = insertAfter(fs, ANCHOR.color, kind === 'river' ? RIVER : FALLS, 'fragment');
  shader.vertexShader = vs;
  shader.fragmentShader = fs;
}

/** A moving copy of `orig`'s look: matte, its shader patched; `shift` is the uniform the frame loop writes. */
export function makeFlowMaterial(orig: Material, kind: FlowKind, shift: { value: [number, number] }): MeshStandardMaterial {
  const m = (orig as MeshStandardMaterial).clone();
  m.roughness = Math.max(m.roughness ?? 1, FLOW_LOOK.minRoughness);
  m.metalness = 0;
  m.envMapIntensity = FLOW_LOOK.envMapIntensity;
  m.userData = { ...m.userData, flow: kind };
  m.onBeforeCompile = (shader) => patchFlowShader(shader, kind, shift);
  m.customProgramCacheKey = () => `flow-${kind}`;
  return m;
}
