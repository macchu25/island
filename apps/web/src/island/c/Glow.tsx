import { useEffect, useMemo } from 'react';
import {
  AdditiveBlending,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { GLOW_SPRITE, LANTERN_POOL, lin } from './look';
import type { GlowKind } from './manifest';

export interface GlowPoint {
  /** Ground height in the same coordinate system as the light. */
  groundY?: number;
  kind: GlowKind;
  x: number;
  y: number;
  z: number;
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vUv = uv;
  vColor = vec3(1.0);
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #endif
  #ifdef BILLBOARD
    // Camera-facing quad: the instance gives the centre and the size (x scale), the view gives the axes.
    vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float s = length(instanceMatrix[0].xyz);
    c.xy += position.xy * s;
    // Pull the quad half its size towards the camera so the lamp or oven it sits in does not cut it.
    c.z += 0.5 * s;
    gl_Position = projectionMatrix * c;
  #else
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  #endif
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

/** Radial falloff, added to what is behind it: never writes depth, never fogged, never casts a shadow. */
function glowMaterial(billboard: boolean): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    defines: billboard ? { BILLBOARD: '' } : {},
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
}

function batch(name: string, geometry: PlaneGeometry, material: ShaderMaterial, items: { x: number; y: number; z: number; size: number; color: Color }[]): InstancedMesh {
  // Buffers have room for at least one instance so the shader always has the colour attribute.
  const mesh = new InstancedMesh(geometry, material, Math.max(items.length, 1));
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(Math.max(items.length, 1) * 3), 3);
  const m = new Matrix4();
  items.forEach((it, i) => {
    mesh.setMatrixAt(i, m.makeScale(it.size, it.size, it.size).setPosition(it.x, it.y, it.z));
    mesh.setColorAt(i, it.color);
  });
  mesh.count = items.length;
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // Points spread over the island; the batch is two draw calls whatever is in view.
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

/**
 * Cheap light without post-processing: one instanced additive sprite batch for every glow point and one
 * instanced additive ground decal batch (light pools) under the lanterns. Two draw calls in total; one when
 * `pools` is false (quality level 0 hides the pools without rebuilding anything).
 */
export function Glow({ points, pools = true }: { points: readonly GlowPoint[]; pools?: boolean }) {
  const parts = useMemo(() => {
    const spriteGeo = new PlaneGeometry(1, 1);
    const poolGeo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const spriteMat = glowMaterial(true);
    const poolMat = glowMaterial(false);
    const sprites = batch(
      'glow-sprites',
      spriteGeo,
      spriteMat,
      points.map((p) => ({ ...p, size: GLOW_SPRITE[p.kind].size, color: lin(GLOW_SPRITE[p.kind].color) })),
    );
    const pools = batch(
      'glow-pools',
      poolGeo,
      poolMat,
      points.filter((p) => p.kind === 'lantern').map((p) => ({ x: p.x, y: (p.groundY ?? 0) + LANTERN_POOL.y, z: p.z, size: LANTERN_POOL.size, color: lin(LANTERN_POOL.color) })),
    );
    return { sprites, pools, dispose: () => [spriteGeo, poolGeo, spriteMat, poolMat, sprites, pools].forEach((d) => d.dispose()) };
  }, [points]);
  useEffect(() => parts.dispose, [parts]);
  return (
    <group name="glow">
      <primitive object={parts.pools} visible={pools} />
      <primitive object={parts.sprites} />
    </group>
  );
}
