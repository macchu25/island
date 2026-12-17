import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { CanvasTexture, Color, DoubleSide, SRGBColorSpace, type Group, type Mesh } from 'three';
import { Batch, randomSequence } from './geometry';

const weather = [
  ['#408edc', '#fff7dc', '#bce9ff', '#517eac'],
  ['#37315e', '#fdb375', '#ababe3', '#514f83'],
  ['#13214d', '#5dadbf', '#76dfdc', '#455295'],
] as const;

/** Paint soft cloud banks once. Each billboard sits in world space, below the islands or out on the horizon. */
function cloudTexture(layer: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  // Accumulate rounded lobes into a single height field. The gradient lights the whole silhouette,
  // so the underside stays cool without outlining each individual sphere.
  const random = randomSequence(2713);
  const w = canvas.width, h = canvas.height;
  const heights = new Float32Array(w * h);
  for (let i = 0; i < 91; i++) {
    const x = 70 + random() * 370;
    const broad = Math.sin((x - 44) * Math.PI / 420);
    const y = 162 - broad * (i < 9 ? 50 : random() * 80) + random() * 14;
    const r = (i < 9 ? 52 + 27 * broad : 12 + random() * 32) * (0.65 + broad * 0.35);
    for (let j = Math.max(0, Math.floor(y - r)); j < Math.min(h, y + r); j++) {
      for (let k = Math.max(0, Math.floor(x - r)); k < Math.min(w, x + r); k++) {
        const z = Math.sqrt(Math.max(0, r * r - (k - x) ** 2 - (j - y) ** 2));
        const p = j * w + k, prev = heights[p]!;
        const blend = Math.max(0, 1 - Math.abs(prev - z) / 14);
        heights[p] = Math.max(prev, z) + (z > 0 && prev > 0 ? 3.5 * blend ** 2 : 0);
      }
    }
  }
  const image = ctx.createImageData(w, h);
  const low = [[137, 184, 227], [52, 54, 106], [34, 56, 119]][layer]!;
  const high = [[255, 253, 249], [253, 203, 180], [116, 213, 227]][layer]!;
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const p = y * w + x;
    const z = heights[p]!;
    if (!z) continue;
    const dx = (heights[p + 2]! - heights[p - 2]!) / 4;
    const dy = (heights[p + 2 * w]! - heights[p - 2 * w]!) / 4;
    const sun = (0.48 * dx + 0.81 * dy + 0.29) / Math.sqrt(1 + dx * dx + dy * dy);
    const t = Math.min(1, Math.max(0, (188 - y) / 152 + 0.35 * sun + 0.09));
    for (let c = 0; c < 3; c++) image.data[4 * p + c] = low[c]! * (1 - t) + high[c]! * t;
    image.data[4 * p + 3] = 255 * Math.min(1, z / 23) * Math.min(1, (h - y) / 74);
  }
  ctx.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const vert = `
varying vec2 screen;
void main() {
  screen = uv;
  gl_Position = vec4(position.xy, 1., 1.);
}`;
const frag = `
varying vec2 screen;
uniform vec3 sky, light;
uniform float time, layer;
void main() {
  float x = screen.x;
  float y = screen.y;
  vec3 col = mix(sky, light, .43 * smoothstep(.0, .76, y) * (1. - .83 * smoothstep(.66, 1., y)));
  float sun = length((screen - vec2(.25, .94)) * vec2(1.55,1.));
  if (layer < 1.5) col += vec3(1.,.77,.4)*1.7*exp(-7.*sun);
  else {
    vec2 grid = screen * vec2(155., 100.);
    float hash = fract(sin(dot(floor(grid), vec2(43.2, 79.7)))*4567.);
    if (hash > .963) col += vec3((1.-smoothstep(.01,.19,length(fract(grid)-.5)))*(.7+.3*sin(time+hash*500.)));
  }
  if (layer > 1.5) {
    float curtain = y - .78 - .14 * sin(7.*x+time*.14) - .07 * sin(x*11.-time*.2);
    float threads = .76 + .18 * sin(157.*x+time*.2) + .08 * sin(357.*x);
    col += mix(vec3(.055,.94,.51),vec3(.47,.23,.96), x) * exp(-abs(curtain)*9.) * threads;
  }
  gl_FragColor = vec4(col,1.);
  #include <colorspace_fragment>
}`;

export function Sky({ layer, still }: { layer: number; still: boolean }) {
  const banks = useRef<Group>(null);
  const [sky, light, mid] = weather[layer]!;
  const uniforms = useMemo(() => ({
    sky: { value: new Color(sky) }, light: { value: new Color(light) }, time: { value: 0 }, layer: { value: layer },
  }), [layer, sky, light]);
  const texture = useMemo(() => cloudTexture(layer), [layer]);
  useEffect(() => () => texture.dispose(), [texture]);
  const clouds = useMemo(() => {
    const rnd = randomSequence(1212);
    return Array.from({ length: 54 }, (_, i) => {
      const a = i * 2.4;
      const d = i < 15 ? 8 + rnd() * 11 : 19 + rnd() * 40;
      return { x: Math.cos(a) * d, y: i < 15 ? -8 - rnd() * 3 : -10 + rnd() * 7, z: Math.sin(a) * d, w: 9 + rnd() * 18 };
    });
  }, []);
  useFrame((_, dt) => {
    if (still) return;
    uniforms.time.value += dt;
    if (banks.current) banks.current.position.x = Math.sin(uniforms.time.value * 0.092) * 3;
  });
  return <>
    <mesh frustumCulled={false} renderOrder={-10}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial vertexShader={vert} fragmentShader={frag} uniforms={uniforms} depthWrite={false} />
    </mesh>
    {layer === 1 && <Drizzle still={still} />}
    <fog attach="fog" args={[mid, 29, 65]} />
    <group ref={banks}>
      {clouds.map(({ x, y, z, w }, i) => (
        <sprite key={i} position={[x, y, z]} scale={[w, w / 2, 1]}>
          <spriteMaterial transparent map={texture} depthWrite={false} toneMapped={false} fog={false} opacity={i < 15 ? 0.85 : 0.69} />
        </sprite>
      ))}
    </group>
  </>;
}

export function Falls({ still }: { still: boolean }) {
  const streaks = useRef<Group>(null);
  const foam = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (still) return;
    const t = clock.elapsedTime;
    streaks.current?.children.forEach((s, i) => {
      s.position.y = -0.42 - ((t * (2.6 + i % 3) + 7.3 * i) % 7.8);
      s.scale.y = 0.12 + Math.abs(s.position.y) * 0.18;
    });
    if (foam.current) foam.current.scale.y = 0.17 + Math.sin(t * 5) * 0.04;
  });
  return <group position={[0, 0.04, 5.87]}>
    <mesh position={[0, -4.1, 0]}><boxGeometry args={[1.47, 8.2, 0.32]} /><meshBasicMaterial color="#30bddd" /></mesh>
    <mesh ref={foam} scale={[0.77, 0.16, 0.24]}><icosahedronGeometry args={[1, 1]} /><meshBasicMaterial color="#efffff" /></mesh>
    {Array.from({length: 13}, (_, i) => (
      <mesh key={i} position={[(i - 6) * 0.112, 0.035 * Math.cos(2 * i), 0.1]} scale={[0.135, i % 2 ? 0.097 : 0.152, 0.186]}>
        <icosahedronGeometry args={[1, 1]} /><meshBasicMaterial color={i % 2 ? '#e7ffff' : '#a5eeef'} />
      </mesh>
    ))}
    <group ref={streaks}>
      {Array.from({ length: 18 }, (_, i) => (
        <mesh key={i} position={[(i % 9 - 4) * 0.164, -(i * 0.44), 0.19]}>
          <boxGeometry args={[0.025 + (i % 4) * 0.021, 0.88, 0.02]} /><meshBasicMaterial color={i % 2 ? '#e4ffff' : '#87f8ff'} />
        </mesh>
      ))}
    </group>
  </group>;
}

/** One batch of streaks over the storm pass. Its return path is hidden above the view. */
function Drizzle({ still }: { still: boolean }) {
  const line = useRef<Group>(null);
  const rain = useMemo(() => {
    const b = new Batch();
    const rnd = randomSequence(6349);
    for (let i = 0; i < 380; i++) {
      const x = rnd() * 37 - 18.5, z = rnd() * 23 - 10, y = rnd() * 19 - 8;
      for (let j = 0; j < 2; j++) {
        const h = y + 19 * j;
        b.tri([x, h, z], [x + 0.017, h, z], [x + 0.145, h + 0.5, z], '#e7f0ff');
      }
    }
    return b.finish();
  }, []);
  useEffect(() => () => rain.dispose(), [rain]);
  useFrame(({ clock }) => {
    if (line.current && !still) line.current.position.y = -(clock.elapsedTime * 9 % 19);
  });
  return <group ref={line}><mesh geometry={rain}><meshBasicMaterial vertexColors transparent opacity={0.54} depthWrite={false} side={DoubleSide} /></mesh></group>;
}
