import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { InstancedBufferAttribute, InstancedMesh, Matrix4, NormalBlending, PlaneGeometry, ShaderMaterial } from 'three';
import { lin, type Rgb } from '../island/c/look';
import type { MineVapour } from './manifest';

/** Puffs per vapour point, and how long one puff lives (seconds) from its start to where it fades out. */
export const PUFFS = 6;
const LIFE_S = 3.2;
/** Linear RGB. Cold: pale blue-white mist that sinks; hot: warm grey steam that rises. */
const COLOR: Record<MineVapour['kind'], Rgb> = { cold: [0.82, 0.9, 1.0], hot: [0.6, 0.56, 0.52] };
/** Peak opacity of a puff halfway through its life. */
const OPACITY: Record<MineVapour['kind'], number> = { cold: 0.42, hot: 0.36 };

const VERTEX = /* glsl */ `
uniform float uTime;
// x: start offset (fraction of a life), y: +1 rises / -1 falls, z: distance travelled over a life, w: puff size
attribute vec4 aPuff;
attribute float aOpacity;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vUv = uv;
  vColor = vec3(1.0);
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #endif
  float k = fract(uTime / ${LIFE_S.toFixed(1)} + aPuff.x);
  vec3 p = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  p.y += aPuff.y * aPuff.z * k;
  // a slow drift sideways, different per puff, growing with the distance travelled
  p.x += sin(aPuff.x * 37.0 + k * 2.5) * aPuff.w * 0.35 * k;
  p.z += cos(aPuff.x * 23.0 + k * 2.1) * aPuff.w * 0.35 * k;
  // camera-facing quad that grows as it travels
  vec4 c = modelViewMatrix * vec4(p, 1.0);
  c.xy += position.xy * aPuff.w * (0.6 + 0.9 * k);
  gl_Position = projectionMatrix * c;
  // fades in, then out
  vAlpha = aOpacity * sin(3.14159265 * k);
}`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.2, 1.0, d)) * vAlpha;
  gl_FragColor = vec4(vColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Deterministic 0..1 from an integer: the puffs of a file look the same on every load. */
const hash = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Cold mist and hot steam of a mine: one instanced mesh of camera-facing soft puffs, PUFFS per point, moved in the
 * vertex shader from one time uniform (no work per puff in JavaScript). Alpha-blended, never writes depth, casts no
 * shadow. `still` (reduced motion): the time is set once and the puffs stay where they are.
 */
export function Vapour({ points, still }: { points: readonly MineVapour[]; still: boolean }) {
  const parts = useMemo(() => {
    const geometry = new PlaneGeometry(1, 1);
    const n = Math.max(points.length * PUFFS, 1);
    const puff = new Float32Array(n * 4);
    const opacity = new Float32Array(n);
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      blending: NormalBlending,
      depthWrite: false,
      fog: false,
    });
    const mesh = new InstancedMesh(geometry, material, n);
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    const m = new Matrix4();
    points.forEach((p, i) => {
      const color = lin(COLOR[p.kind]);
      for (let j = 0; j < PUFFS; j++) {
        const k = i * PUFFS + j;
        const jx = (hash(k * 3 + 1) - 0.5) * p.r * 0.6;
        const jz = (hash(k * 3 + 2) - 0.5) * p.r * 0.6;
        mesh.setMatrixAt(k, m.makeTranslation(p.x + jx, p.y, p.z + jz));
        mesh.setColorAt(k, color);
        // The start offsets spread each column's puffs over a life, so a still frame shows a whole column.
        puff.set([(j + hash(k * 3)) / PUFFS, p.kind === 'hot' ? 1 : -1, p.h, p.r], k * 4);
        opacity[k] = OPACITY[p.kind];
      }
    });
    geometry.setAttribute('aPuff', new InstancedBufferAttribute(puff, 4));
    geometry.setAttribute('aOpacity', new InstancedBufferAttribute(opacity, 1));
    mesh.count = points.length * PUFFS;
    mesh.name = 'vapour';
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    // Puffs move in the shader, away from the instance points: the bounds three.js would test are not theirs.
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    return { mesh, material, dispose: () => [geometry, material, mesh].forEach((d) => d.dispose()) };
  }, [points]);
  useEffect(() => parts.dispose, [parts]);
  useFrame((_, dt) => {
    if (still) return;
    parts.material.uniforms.uTime!.value += dt;
  });
  return <primitive object={parts.mesh} />;
}
