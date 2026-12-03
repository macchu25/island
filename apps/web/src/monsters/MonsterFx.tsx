import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { AdditiveBlending, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial } from 'three';
import { ATOM_COLORS, ATOM_FALLBACK, DROPS, fxSlots, MOTES, PUFFS, type FxSpec } from './fx';
import { GLTF_FLOAT, GLTF_STANDING, modelSize } from './modelSize';
import { monsterPose, newPose } from './motion';

/** One monster's effects: where it stands, how big it is drawn, and what it is made of. */
export interface FxItem {
  /** Stable id (the chemical id): seeds the particle layout, so it never reshuffles. */
  key: string;
  assetKey: string;
  spec: FxSpec;
  x: number;
  y: number;
  z: number;
  /** Scale the model is drawn at. */
  scale: number;
  /** Same clock offset as the body (MonsterRig `phase`), so the effects follow its bob. */
  phase: number;
}

// Tuned on the island (sunlit ground, neighbours a slot away), not on a dark preview page.
export const FX = {
  /** Aura diameter as a multiple of the model's larger side, and its brightness for floaters / standers. */
  auraSize: 1.9,
  auraFloat: 0.22,
  auraStand: 0.1,
  /** Atom dot diameter and brightness; the orbit sits this far outside the body. Slots are 2.1 apart and the widest
   *  neighbours leave a 0.35 gap between bodies, so with these values no two orbits cross (measured on all 46). */
  atomSize: 0.16,
  atom: 1.6,
  atomGap: 0.04,
  mote: 0.9,
  puff: 0.35,
  drop: 0.8,
} as const;

const VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vUv = uv;
  vColor = vec3(1.0);
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #endif
  // Camera-facing quad: the instance gives the centre and the size, the view gives the axes. Unlike the island's
  // lamp glow it is NOT pulled towards the camera: the body must hide the middle of its own aura.
  vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  c.xy += position.xy * length(instanceMatrix[0].xyz);
  gl_Position = projectionMatrix * c;
}`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = 1.0 - smoothstep(0.0, 1.0, d);
  gl_FragColor = vec4(vColor * a * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** FNV-1a seeded stream of numbers in [0, 1): the same key always lays its particles out the same way. */
function stream(key: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h >>> 0) / 0x100000000;
  };
}

interface Prepared {
  item: FxItem;
  first: number;
  aura: Color;
  pale: Color;
  atoms: Color[];
  /** Per particle: [phase 0..1, speed, angle, radius share, size]. */
  motes: number[][];
  drops: number[][];
}

function prepare(items: readonly FxItem[]): { list: Prepared[]; total: number } {
  let total = 0;
  const list = items.map((item) => {
    const rnd = stream(item.key);
    const aura = new Color(item.spec.color).lerp(new Color('#ffffff'), 0.35);
    const p: Prepared = {
      item,
      first: total,
      aura,
      pale: aura.clone().lerp(new Color('#ffffff'), 0.4),
      atoms: item.spec.atoms.map((el) => new Color(ATOM_COLORS[el] ?? ATOM_FALLBACK)),
      motes: Array.from({ length: MOTES }, () => [rnd(), 0.16 + rnd() * 0.12, rnd() * Math.PI * 2, 0.9 + rnd() * 0.5, 0.07 + rnd() * 0.07]),
      drops: Array.from({ length: DROPS }, (_, i) => [i / DROPS + rnd() * 0.1, 0, rnd() * Math.PI * 2, 0.5 + rnd() * 0.4, 0.07]),
    };
    total += fxSlots(item.spec);
    return p;
  });
  return { list, total };
}

/**
 * The effects around every monster, as ONE instanced additive sprite batch (one draw call whatever the count) with one
 * frame loop: a soft aura in the monster's colour, one orbiting dot per atom of its formula, and for the phase:
 * rising motes and a falling smoke trail (a floating gas) or falling drops (a liquid). The cost is the same at every
 * quality level, so the quality ladder never sees it change. A monster whose .glb has not loaded draws nothing.
 */
export function MonsterFx({ items }: { items: readonly FxItem[] }) {
  const parts = useMemo(() => {
    const { list, total } = prepare(items);
    const geometry = new PlaneGeometry(1, 1);
    const material = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
    const mesh = new InstancedMesh(geometry, material, Math.max(total, 1));
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(Math.max(total, 1) * 3), 3);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.instanceColor.setUsage(DynamicDrawUsage);
    mesh.count = total;
    mesh.name = 'monster-fx';
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    return { list, mesh, dispose: () => [geometry, material, mesh].forEach((d) => d.dispose()) };
  }, [items]);
  useEffect(() => parts.dispose, [parts]);

  const scratch = useMemo(() => ({ m: new Matrix4(), c: new Color(), pose: newPose() }), []);
  useFrame((state) => {
    const { list, mesh } = parts;
    const { m, c, pose } = scratch;
    const put = (i: number, x: number, y: number, z: number, size: number, color: Color, gain: number) => {
      mesh.setMatrixAt(i, m.makeScale(size, size, size).setPosition(x, y, z));
      mesh.setColorAt(i, c.copy(color).multiplyScalar(gain));
    };
    const hide = (from: number, n: number) => {
      for (let k = 0; k < n; k++) mesh.setMatrixAt(from + k, m.makeScale(0, 0, 0));
    };
    for (const p of list) {
      const { item } = p;
      const size = modelSize(item.assetKey);
      const slots = fxSlots(item.spec);
      if (!size) {
        hide(p.first, slots);
        continue;
      }
      const t = state.clock.elapsedTime + item.phase;
      const k = item.scale;
      monsterPose('idle', t, size.hovering ? GLTF_FLOAT : GLTF_STANDING, pose);
      const base = item.y + pose.y * k;
      const w = size.width * k;
      const h = (size.top - size.bottom) * k;
      const lo = base + size.bottom * k;
      const cy = lo + h / 2;
      let i = p.first;

      // aura: breathes slowly
      const pulse = Math.sin(t * 1.3);
      put(i++, item.x, cy, item.z, Math.max(w, h) * (FX.auraSize + pulse * 0.1), p.aura, (size.hovering ? FX.auraFloat : FX.auraStand) * (1 + pulse * 0.2));

      // atoms: up to 4 on one tilted ring, the rest on a second ring tilted the other way and turning back
      const n = p.atoms.length;
      const split = n <= 4 ? n : Math.ceil(n / 2);
      const r = w / 2 + FX.atomGap * k;
      for (let a = 0; a < n; a++) {
        const second = a >= split;
        const ang = t * (second ? -0.9 : 1.1) + ((second ? a - split : a) / (second ? n - split : split)) * Math.PI * 2;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        // ring 1 tilts about Z; ring 2 tilts the other way about Z and then about X
        const tz = second ? -0.45 : 0.32;
        let y = x * Math.sin(tz);
        let zz = z;
        if (second) {
          const y2 = y * Math.cos(0.5) - z * Math.sin(0.5);
          zz = y * Math.sin(0.5) + z * Math.cos(0.5);
          y = y2;
        }
        put(i++, item.x + x * Math.cos(tz), cy + y, item.z + zz, FX.atomSize * k, p.atoms[a]!, FX.atom);
      }

      if (item.spec.phase === 'gas') {
        // motes drift up around a floater and fade
        for (const [ph, speed, a0, rad, s] of p.motes as [number, number, number, number, number][]) {
          if (!size.hovering) {
            hide(i++, 1);
            continue;
          }
          const life = (t * speed + ph) % 1;
          const a = a0 + Math.sin(t * 0.8 + ph * 9) * 0.35;
          put(i++, item.x + Math.cos(a) * rad * w * 0.5, lo + 0.1 * k + life * (h + 0.4 * k), item.z + Math.sin(a) * rad * w * 0.5, s * k * (0.6 + life * 0.8), p.pale, Math.sin(life * Math.PI) * FX.mote);
        }
        // smoke trail under a single floating body (a model wider than tall is two bodies: the middle is a gap)
        const trail = size.hovering && size.width <= (size.top - size.bottom) * 1.25;
        for (let q = 0; q < PUFFS; q++) {
          if (!trail) {
            hide(i++, 1);
            continue;
          }
          const life = (t * 0.45 + q / PUFFS) % 1;
          put(i++, item.x + Math.sin(life * 5 + q * 2) * 0.05 * k, lo - life * 0.2 * k, item.z, (0.12 + life * 0.16) * k, p.pale, (1 - life) * FX.puff);
        }
      } else if (item.spec.phase === 'liquid') {
        for (const [ph, , a, rad, s] of p.drops as [number, number, number, number, number][]) {
          const life = (t * 0.55 + ph) % 1;
          const fall = life * life;
          put(i++, item.x + Math.cos(a) * rad * w * 0.5, lo + h * 0.45 * (1 - fall) + 0.03 * k, item.z + Math.sin(a) * rad * w * 0.5, s * k, p.pale, (life < 0.9 ? 1 : (1 - life) * 10) * FX.drop);
        }
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return <primitive object={parts.mesh} />;
}
