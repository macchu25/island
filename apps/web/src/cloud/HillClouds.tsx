import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import { InstancedBufferAttribute, InstancedMesh, MathUtils, Matrix4, PlaneGeometry, ShaderMaterial, SRGBColorSpace, TextureLoader, type Texture } from 'three';
import { ISLAND_C_DIR } from '../island/c/manifest';
import { prefersReducedMotion } from '../mining/motion';
import { useRoomOpen } from '../ui/roomPresence';
import { cloudsFor, type HillCloud } from './hill';

/** Eight pictures of real cloud volumes (art/blender/home/clouds.py), 2 columns and 4 rows. */
export const CLOUDS_FILE = 'clouds.webp';

const MAX_LAND_SLOPE = 0.4;

const VERTEX = /* glsl */ `
uniform float uTime;
attribute vec4 aLook;   // width, atlas cell, flip (1 or -1), opacity
attribute vec4 aGround; // the land's height under the cloud and its slope along x and z; the start of its drift
varying vec2 vUv;
varying float vAlpha;
varying float vAbove;
void main() {
  vec3 p = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float w = aLook.x;
  p.x += sin(uTime * 0.13 + aGround.w) * 0.11 * w;
  p.y += sin(uTime * 0.31 + aGround.w * 1.7) * 0.02 * w;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 off = right * position.x * w + up * position.y * 0.5 * w;
  // Thins out where it meets the land (a height plane under the cloud), so no straight line shows where it cuts in.
  vAbove = p.y + off.y - (aGround.x + dot(aGround.yz, off.xz));
  vec4 view = viewMatrix * vec4(p + off, 1.0);
  vAlpha = aLook.w * smoothstep(2.0, 7.0, -view.z);
  view.z += 0.16 * w;
  gl_Position = projectionMatrix * view;
  float cell = aLook.y;
  vec2 q = vec2(uv.x * aLook.z + 0.5 * (1.0 - aLook.z), uv.y);
  vUv = vec2((mod(cell, 2.0) + q.x) * 0.5, 1.0 - (floor(cell / 2.0) + 1.0 - q.y) * 0.25);
}`;

// Golden hour: the side to the sun (left) and the tops are warm, the underside keeps the pictures' cool shade.
const FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying float vAlpha;
varying float vAbove;
void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vAlpha * smoothstep(-0.1, 1.1, vAbove);
  if (a < 0.004) discard;
  float lit = smoothstep(0.45, 0.85, t.r);
  vec3 col = t.rgb * mix(vec3(1.05, 1.0, 1.16), vec3(1.96, 1.67, 1.42), lit);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function build(clouds: readonly HillCloud[], ground: (x: number, z: number) => number, map: Texture) {
  const geometry = new PlaneGeometry(1, 1);
  const look = new Float32Array(clouds.length * 4);
  const land = new Float32Array(clouds.length * 4);
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uTime: { value: 0 }, uMap: { value: map } },
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const mesh = new InstancedMesh(geometry, material, clouds.length);
  const m = new Matrix4();
  clouds.forEach((c, i) => {
    mesh.setMatrixAt(i, m.makeTranslation(c.x, c.y, c.z));
    look.set([c.w, c.cell, c.flip ? -1 : 1, c.opacity ?? 1], i * 4);
    const e = 0.2 * c.w;
    // Over a cliff the plane would stand too steep and cut the cloud in half.
    const slope = (d: number) => MathUtils.clamp(d / (2 * e), -MAX_LAND_SLOPE, MAX_LAND_SLOPE);
    const gx = slope(ground(c.x + e, c.z) - ground(c.x - e, c.z));
    const gz = slope(ground(c.x, c.z + e) - ground(c.x, c.z - e));
    land.set([ground(c.x, c.z), gx, gz, (i * 2.399963) % (2 * Math.PI)], i * 4);
  });
  geometry.setAttribute('aLook', new InstancedBufferAttribute(look, 4));
  geometry.setAttribute('aGround', new InstancedBufferAttribute(land, 4));
  mesh.name = 'hill-clouds';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // Turned and moved in the shader, away from the instance points.
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, material, dispose: () => [geometry, material, mesh].forEach((d) => d.dispose()) };
}

/**
 * The clouds round Cloud Hill: camera-facing pictures of cloud volumes in one instanced mesh (one draw call, one
 * texture), drifting slowly. `ground`: the land's height at (x, z). They stand still behind a room and with reduced
 * motion. The picture loads on its own: the island never waits for it, and without it there are no clouds.
 */
export function HillClouds({ level, ground }: { level: number; ground: (x: number, z: number) => number }) {
  const [map, setMap] = useState<Texture | null>(null);
  useEffect(() => {
    let gone = false;
    const texture = new TextureLoader().load(`${ISLAND_C_DIR}/${CLOUDS_FILE}`, (t) => {
      if (!gone) setMap(t);
    }, undefined, () => {});
    texture.colorSpace = SRGBColorSpace;
    return () => {
      gone = true;
      texture.dispose();
      setMap(null);
    };
  }, []);
  const parts = useMemo(() => (map ? build(cloudsFor(level), ground, map) : null), [map, level, ground]);
  useEffect(() => () => parts?.dispose(), [parts]);
  const [reduced] = useState(prefersReducedMotion);
  const still = useRoomOpen() || reduced;
  useFrame((_, dt) => {
    if (parts && !still) parts.material.uniforms.uTime!.value += Math.min(dt, 0.1);
  });
  return parts && <primitive object={parts.mesh} />;
}
