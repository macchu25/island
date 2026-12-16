import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  NormalBlending,
  PlaneGeometry,
  ShaderMaterial,
  type BufferGeometry,
  type Material,
  type Mesh,
} from 'three';
import { prefersReducedMotion } from '../../mining/motion';
import { useRoomOpen } from '../../ui/roomPresence';
import { ISLAND_C_DIR } from './manifest';
import { FileBoundary, prepare, useLoaderContext } from './Modules';
import type { Level } from './quality';
import { SPLASH_PUFFS, splashPoint, WHEEL_FILE, wheelAngle, wheelMatrix, wheelSeconds, type Wheel } from './wheels';

/**
 * The wheels cast into the static sun shadow. The map is drawn once (and again on a level change or a file load), so
 * their shadow stands still while they turn: the rims, the paddle ring and the hub look the same at every angle and
 * only the spokes' shadow lags, which reads as right at the game's distance.
 */
export const WHEEL_SHADOW = true;

/** One part of the wheel file: its geometry in the file's space (its node transform baked in) and its material. */
export interface WheelPart {
  name: string;
  geometry: BufferGeometry;
  material: Material | Material[];
}

/**
 * Every wheel of the manifest as instances: one instanced mesh per part of the file (one draw call per material for
 * all wheels together), turned every frame by the elapsed time, each wheel from its own phase. A frame writes one
 * matrix a wheel into each part (no allocation). `still`: the wheels keep their angle (paused behind a room,
 * reduced motion).
 */
export function WheelInstances({ wheels, parts, still }: { wheels: readonly Wheel[]; parts: readonly WheelPart[]; still: boolean }) {
  const gl = useThree((s) => s.gl);
  const meshes = useMemo(
    () =>
      parts.map((p) => {
        const im = new InstancedMesh(p.geometry, p.material, wheels.length);
        im.name = `wheel-${p.name}`;
        im.castShadow = WHEEL_SHADOW;
        im.receiveShadow = true;
        return im;
      }),
    [parts, wheels.length],
  );
  const state = useMemo(() => ({ seconds: 0, m: new Matrix4() }), []);
  const write = useCallback(() => {
    for (let i = 0; i < wheels.length; i++) {
      wheelMatrix(state.m, wheels[i]!, wheelAngle(wheels[i]!, i, state.seconds));
      for (const im of meshes) im.setMatrixAt(i, state.m);
    }
    for (const im of meshes) im.instanceMatrix.needsUpdate = true;
  }, [wheels, meshes, state]);
  useLayoutEffect(() => {
    write();
    // A turn about the axle keeps every wheel inside the same sphere: the bounds are computed once.
    for (const im of meshes) im.computeBoundingSphere();
    if (WHEEL_SHADOW) gl.shadowMap.needsUpdate = true;
  }, [write, meshes, gl]);
  useEffect(() => () => meshes.forEach((im) => im.dispose()), [meshes]);
  useFrame((_, dt) => {
    if (still) return;
    state.seconds = wheelSeconds(state.seconds, dt, still);
    write();
  });
  return (
    <group name="wheels">
      {meshes.map((im) => (
        <primitive key={im.uuid} object={im} />
      ))}
      {/* An empty node at every axle, for the scene probe (screenOf, worldOf): no draw call. */}
      {wheels.map((w, i) => (
        <object3D key={i} name={`wheel-axle-${i}`} position={[w.x, w.y, w.z]} />
      ))}
    </group>
  );
}

const SPLASH_LIFE_S = 1.4;
const SPLASH_COLOR = [0.92, 0.96, 1.0] as const;
const SPLASH_OPACITY = 0.5;

const SPLASH_VERTEX = /* glsl */ `
uniform float uTime;
// x: start offset (fraction of a life), y: rise over a life, z: drift downstream over a life, w: puff size
attribute vec4 aPuff;
// the flow's direction in (x, z)
attribute vec2 aFlow;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = uv;
  float k = fract(uTime / ${SPLASH_LIFE_S.toFixed(2)} + aPuff.x);
  vec3 p = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  // thrown up off the rising paddles, slowing as it climbs, carried downstream
  p.y += aPuff.y * (1.0 - (1.0 - k) * (1.0 - k));
  p.x += aFlow.x * aPuff.z * k;
  p.z += aFlow.y * aPuff.z * k;
  vec4 c = modelViewMatrix * vec4(p, 1.0);
  c.xy += position.xy * aPuff.w * (0.5 + 1.1 * k);
  gl_Position = projectionMatrix * c;
  vAlpha = ${SPLASH_OPACITY.toFixed(2)} * sin(3.14159265 * k);
}`;

const SPLASH_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.15, 1.0, d)) * vAlpha;
  gl_FragColor = vec4(${SPLASH_COLOR.map((c) => c.toFixed(2)).join(', ')}, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const hash = (i: number) => {
  const x = Math.sin(i * 78.233 + 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * White water where the paddles leave the river: SPLASH_PUFFS soft puffs a wheel that rise, grow and fade in a loop,
 * all wheels in one instanced mesh moved by one time uniform (as the mining island's vapour). Alpha-blended, never
 * writes depth, casts no shadow. `still`: the time stays.
 */
export function WheelSplash({ wheels, still }: { wheels: readonly Wheel[]; still: boolean }) {
  const parts = useMemo(() => {
    const geometry = new PlaneGeometry(1, 1);
    const n = Math.max(wheels.length * SPLASH_PUFFS, 1);
    const puff = new Float32Array(n * 4);
    const flow = new Float32Array(n * 2);
    const material = new ShaderMaterial({
      vertexShader: SPLASH_VERTEX,
      fragmentShader: SPLASH_FRAGMENT,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      blending: NormalBlending,
      depthWrite: false,
      fog: false,
    });
    const mesh = new InstancedMesh(geometry, material, n);
    const m = new Matrix4();
    wheels.forEach((w, i) => {
      const s = splashPoint(w);
      const half = 0.45 * w.r * 0.5;
      for (let j = 0; j < SPLASH_PUFFS; j++) {
        const k = i * SPLASH_PUFFS + j;
        // spread across the paddles' width (along the axle), a little along the flow
        const across = ((j + 0.5) / SPLASH_PUFFS - 0.5) * 2 * half + (hash(k * 3) - 0.5) * 0.1 * w.r;
        const along = (hash(k * 3 + 1) - 0.5) * 0.15 * w.r;
        mesh.setMatrixAt(k, m.makeTranslation(s.x + s.ax * across + s.fx * along, s.y + 0.03, s.z + s.az * across + s.fz * along));
        puff.set([(j * 0.37 + hash(k * 3 + 2)) % 1, 0.3 * w.r, 0.35 * w.r, 0.26 * w.r], k * 4);
        flow.set([s.fx, s.fz], k * 2);
      }
    });
    geometry.setAttribute('aPuff', new InstancedBufferAttribute(puff, 4));
    geometry.setAttribute('aFlow', new InstancedBufferAttribute(flow, 2));
    mesh.count = wheels.length * SPLASH_PUFFS;
    mesh.name = 'wheel-splash';
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    // Puffs move in the shader, away from the instance points.
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    return { mesh, material, dispose: () => [geometry, material, mesh].forEach((d) => d.dispose()) };
  }, [wheels]);
  useEffect(() => parts.dispose, [parts]);
  useFrame((_, dt) => {
    if (still) return;
    parts.material.uniforms.uTime!.value += dt;
  });
  return <primitive object={parts.mesh} />;
}

/** The wheel file's meshes, prepared like every island file (slot materials, shadow flags), node transforms baked. */
function WheelFile({ wheels, sceneLevel }: { wheels: readonly Wheel[]; sceneLevel: Level }) {
  const { library, looks } = useLoaderContext();
  const gltf = useGLTF(`${ISLAND_C_DIR}/${WHEEL_FILE}`, false, true);
  const parts = useMemo(() => {
    const copy = gltf.scene.clone(true);
    // The file's material names (`slot:timber`, ...) name the parts; the library replaces the materials.
    const names = new Map<Mesh, string>();
    copy.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh) names.set(mesh, (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name || mesh.name);
    });
    const root = prepare(copy, library, looks, false);
    root.updateMatrixWorld(true);
    const out: WheelPart[] = [];
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      out.push({ name: names.get(mesh) ?? mesh.name, geometry: mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), material: mesh.material });
    });
    return out;
  }, [gltf.scene, library, looks]);
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts]);
  const [reduced] = useState(prefersReducedMotion);
  const still = useRoomOpen() || reduced;
  return (
    <>
      <WheelInstances wheels={wheels} parts={parts} still={still} />
      {sceneLevel > 0 && <WheelSplash wheels={wheels} still={still} />}
    </>
  );
}

/**
 * The manifest's water wheels (`terrain.wheels`). The file loads once the terrain has loaded, outside the load queue:
 * the queue and the scene's readiness never wait for it. No wheels when the list is empty, the terrain failed, or the
 * file fails; the island is then as before. The splash is left out at quality level 0.
 */
export function Wheels({ wheels, sceneLevel }: { wheels: readonly Wheel[]; sceneLevel: Level }) {
  const ctx = useLoaderContext();
  const [failed, setFailed] = useState(false);
  const onError = useCallback(() => setFailed(true), []);
  const terrainOk = ctx.settled('terrain') && !ctx.failed('terrain');
  if (wheels.length === 0 || !terrainOk || failed) return null;
  return (
    <FileBoundary onError={onError}>
      <Suspense fallback={null}>
        <WheelFile wheels={wheels} sceneLevel={sceneLevel} />
      </Suspense>
    </FileBoundary>
  );
}
