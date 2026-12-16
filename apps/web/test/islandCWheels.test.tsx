import { loadCatalog } from '@chemimon/content';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, type ReactNode } from 'react';
import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Texture,
  TextureLoader,
  Vector3,
  type Object3D,
  type ShaderMaterial,
} from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../src/monsters/MonsterModel', () => ({ MonsterModel: () => null }));
vi.mock('../src/three/LocalEnvironment', () => ({ LocalEnvironment: () => null }));

const gltfUrls: string[] = [];
const failing = new Set<string>();
const scenes = new Map<string, Group>();
function tri(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  g.setAttribute('color', new Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
  return g;
}
const mesh = (name: string, material: string) => {
  const m = new Mesh(tri(), new MeshStandardMaterial({ name: material }));
  m.name = name;
  return m;
};
const group = (...c: Object3D[]) => {
  const g = new Group();
  g.add(...c);
  return g;
};
const makers: Record<string, () => Group> = {
  terrain: () => group(mesh('ground', 'look:terrain')),
  breeding: () => group(mesh('breeding', 'slot:sandstone')),
  metal: () => group(mesh('metal', 'slot:stone-slabs')),
  scatter: () => group(),
  // The wheel file: one mesh per material, as the recipe exports it.
  wheel: () => group(mesh('wheel', 'slot:timber'), mesh('wheel_1', 'slot:rock'), mesh('wheel_2', 'slot:brass')),
};
vi.mock('@react-three/drei', async (orig) => ({
  ...(await orig<typeof import('@react-three/drei')>()),
  useGLTF: (url: string) => {
    gltfUrls.push(url);
    if (failing.has(url)) throw new Error(`404 ${url}`);
    let s = scenes.get(url);
    if (!s) {
      s = makers[url.split('/').pop()!.replace('.glb', '')]?.() ?? new Group();
      scenes.set(url, s);
    }
    return { scene: s };
  },
}));

import { IslandCWorld } from '../src/island/c/IslandCScene';
import { parseIslandCManifest, type IslandCManifest } from '../src/island/c/manifest';
import { dropLibraryNow } from '../src/island/c/sharedLibrary';
import { WheelInstances, WheelSplash, type WheelPart } from '../src/island/c/Wheels';
import {
  MAX_WHEELS,
  parseWheels,
  SPLASH_PUFFS,
  splashPoint,
  WATER_BELOW,
  wheelAngle,
  wheelMatrix,
  wheelSeconds,
  type Wheel,
} from '../src/island/c/wheels';
import { enterRoom } from '../src/ui/roomPresence';

const MANIFEST_TEXT = readFileSync(join(__dirname, 'fixtures/island-c-manifest-v2.json'), 'utf8');
const WHEELS_IN = [
  { x: 10, y: 1.2, z: 4, yaw: 0.4, r: 1.6, speed: 0.5 },
  { x: -6, y: 0.9, z: 12, yaw: 2.2, r: 1.2, speed: 0.7, water: 0.2 },
];
function manifestWith(wheels: unknown): IslandCManifest {
  const body = JSON.parse(MANIFEST_TEXT);
  if (wheels !== undefined) body.terrain.wheels = wheels;
  return parseIslandCManifest(body)!;
}
const W = (over: Partial<Wheel> = {}): Wheel => ({ x: 0, y: 1, z: 0, yaw: 0, r: 1.5, speed: 0.5, water: 1 - 0.8 * 1.5, ...over });

const catalog = loadCatalog();
function client() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory: [], products: [], sessions: [], extractor: { nextClaimAt: null } });
  qc.setQueryData(['catalog'], catalog);
  return (children: ReactNode) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}
type Root = Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>['scene'];
const named = (root: Root, prefix: string) =>
  root.findAll((n) => (n.instance as Object3D).name?.startsWith(prefix)).map((n) => n.instance as Object3D);

const swallow = (e: ErrorEvent) => e.preventDefault();
const reduced = (on: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
beforeEach(() => {
  gltfUrls.length = 0;
  failing.clear();
  scenes.clear();
  reduced(false);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ available: [] }))));
  vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new Texture());
  vi.spyOn(console, 'error').mockImplementation(() => {});
  window.addEventListener('error', swallow);
});
afterEach(() => {
  dropLibraryNow();
  window.removeEventListener('error', swallow);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('wheels in the manifest', () => {
  it('a valid list is read, with the water at 0.8 r under the axle when the entry has none', () => {
    const w = manifestWith(WHEELS_IN).terrain.wheels;
    expect(w).toHaveLength(2);
    expect(w[0]).toEqual({ ...WHEELS_IN[0], water: 1.2 - WATER_BELOW * 1.6 });
    expect(w[1]!.water).toBe(0.2);
  });

  it('no list (or not a list) is no wheels', () => {
    expect(manifestWith(undefined).terrain.wheels).toEqual([]);
    expect(manifestWith({ x: 1 }).terrain.wheels).toEqual([]);
  });

  it('bad entries are dropped, good ones kept', () => {
    const good = WHEELS_IN[0]!;
    const list = parseWheels([
      good,
      null,
      { ...good, x: 'a' },
      { ...good, r: 0 },
      { ...good, r: 9 },
      { ...good, speed: 0 },
      { ...good, speed: -0.5 },
      { ...good, yaw: Number.NaN },
      { x: 1, y: 1, z: 1 },
      { ...good, x: 3 },
    ]);
    expect(list.map((w) => w.x)).toEqual([10, 3]);
    // A water height above the axle or under the rim is not a water at the wheel: the default replaces it.
    expect(parseWheels([{ ...good, water: 5 }])[0]!.water).toBeCloseTo(1.2 - WATER_BELOW * 1.6, 9);
    expect(parseWheels(Array.from({ length: 30 }, () => good))).toHaveLength(MAX_WHEELS);
  });
});

describe('turning', () => {
  const at = (w: Wheel, angle: number, local: Vector3) => local.clone().applyMatrix4(wheelMatrix(new Matrix4(), w, angle));

  it('the lowest paddles move with the flow, the axle lies across it, the radius is r', () => {
    for (const yaw of [0, 0.4, 1.3, 2.2, Math.PI, -2.6]) {
      const w = W({ yaw, x: 5, z: -3 });
      const flow = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      // the model's lowest point at the moment it is lowest, then a small turn later
      const a0 = at(w, 0, new Vector3(0, -1, 0));
      const a1 = at(w, 0.01, new Vector3(0, -1, 0));
      expect(a0.y).toBeCloseTo(w.y - w.r, 9);
      expect(a1.clone().sub(a0).dot(flow), `yaw ${yaw}`).toBeGreaterThan(0);
      const axle = at(w, 0.7, new Vector3(0, 0, 1)).sub(at(w, 0.7, new Vector3()));
      expect(Math.abs(axle.dot(flow))).toBeLessThan(1e-9);
      expect(axle.y).toBeCloseTo(0, 9);
      expect(axle.length()).toBeCloseTo(w.r, 9);
    }
  });

  it('the angle grows with time at the wheel speed, each wheel from its own phase', () => {
    const w = W({ speed: 0.5 });
    expect(wheelAngle(w, 0, 2) - wheelAngle(w, 0, 0)).toBeCloseTo(1, 9);
    expect(wheelAngle(w, 0, 0)).not.toBeCloseTo(wheelAngle(w, 1, 0), 3);
  });

  it('the seconds stand still while paused or with reduced motion', () => {
    expect(wheelSeconds(3, 0.5, false)).toBe(3.5);
    expect(wheelSeconds(3, 0.5, true)).toBe(3);
  });

  it('the splash is on the downstream side, at the water, where the paddle circle meets it', () => {
    const w = W({ yaw: 0.9, x: 2, z: 1 });
    const s = splashPoint(w);
    const flow = new Vector3(Math.cos(0.9), 0, -Math.sin(0.9));
    const d = new Vector3(s.x - w.x, 0, s.z - w.z);
    expect(d.dot(flow)).toBeGreaterThan(0);
    expect(s.y).toBe(w.water);
    expect(Math.hypot(d.length(), w.y - w.water)).toBeCloseTo(w.r, 9);
  });
});

const PARTS: WheelPart[] = [
  { name: 'slot:timber', geometry: new BoxGeometry(), material: new MeshStandardMaterial() },
  { name: 'slot:rock', geometry: new BoxGeometry(), material: new MeshStandardMaterial() },
];
const matrixOf = (im: InstancedMesh, i: number) => {
  const m = new Matrix4();
  im.getMatrixAt(i, m);
  return m.elements.slice();
};

describe('wheel instances', () => {
  const wheels = [W(), W({ x: 4, yaw: 1 })];
  async function draw(still: boolean) {
    const r = await ReactThreeTestRenderer.create(<WheelInstances wheels={wheels} parts={PARTS} still={still} />);
    const meshes = named(r.scene, 'wheel-slot:') as InstancedMesh[];
    expect(named(r.scene, 'wheel-axle-').map((o) => o.position.x)).toEqual([0, 4]);
    return { r, meshes };
  }

  it('one instanced mesh per part for all wheels; every frame turns them', async () => {
    const { r, meshes } = await draw(false);
    expect(meshes).toHaveLength(2);
    expect(meshes.every((m) => m.count === 2)).toBe(true);
    const before = matrixOf(meshes[0]!, 1);
    await act(async () => { await r.advanceFrames(3, 0.5); });
    const after = matrixOf(meshes[0]!, 1);
    expect(after).not.toEqual(before);
    const want = wheelMatrix(new Matrix4(), wheels[1]!, wheelAngle(wheels[1]!, 1, 1.5)).elements;
    after.forEach((v, k) => expect(v).toBeCloseTo(want[k]!, 5));
    // the parts of one wheel turn together
    expect(matrixOf(meshes[1]!, 1)).toEqual(after);
  });

  it('still: the wheels keep their angle', async () => {
    const { r, meshes } = await draw(true);
    const before = matrixOf(meshes[0]!, 0);
    await act(async () => { await r.advanceFrames(5, 0.5); });
    expect(matrixOf(meshes[0]!, 0)).toEqual(before);
  });

  it('the splash: one instanced mesh of SPLASH_PUFFS puffs a wheel, blended, no shadow; its time stands still when still', async () => {
    const r = await ReactThreeTestRenderer.create(<WheelSplash wheels={wheels} still={false} />);
    const [splash] = named(r.scene, 'wheel-splash') as InstancedMesh[];
    expect(splash!.count).toBe(2 * SPLASH_PUFFS);
    expect(splash!.castShadow).toBe(false);
    const mat = splash!.material as ShaderMaterial;
    expect(mat.depthWrite).toBe(false);
    await act(async () => { await r.advanceFrames(2, 0.5); });
    expect(mat.uniforms.uTime!.value).toBeCloseTo(1, 9);
    const s = await ReactThreeTestRenderer.create(<WheelSplash wheels={wheels} still />);
    const still = (named(s.scene, 'wheel-splash')[0] as InstancedMesh).material as ShaderMaterial;
    await act(async () => { await s.advanceFrames(2, 0.5); });
    expect(still.uniforms.uTime!.value).toBe(0);
  });
});

describe('wheels on the island', () => {
  const WHEEL_URL = '/assets/island-c/wheel.glb';
  const wheelMeshes = (root: Root) => named(root, 'wheel-slot:') as InstancedMesh[];

  it('the wheel file loads after the terrain and draws every wheel with one mesh per material, and the splash', async () => {
    const onReady = vi.fn();
    const r = await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={manifestWith(WHEELS_IN)} level={4} onReady={onReady} />));
    await vi.waitFor(() => expect(wheelMeshes(r.scene)).toHaveLength(3));
    expect(gltfUrls.indexOf(WHEEL_URL)).toBeGreaterThan(gltfUrls.indexOf('/assets/island-c/terrain.glb'));
    expect(wheelMeshes(r.scene).every((m) => m.count === 2)).toBe(true);
    expect(named(r.scene, 'wheel-splash')).toHaveLength(1);
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
  });

  it('no list: the wheel file is never asked for', async () => {
    const onReady = vi.fn();
    const r = await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={manifestWith(undefined)} level={4} onReady={onReady} />));
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    await act(async () => { await r.advanceFrames(2, 0.016); });
    expect(gltfUrls).not.toContain(WHEEL_URL);
    expect(wheelMeshes(r.scene)).toHaveLength(0);
  });

  it('no file: no wheels and no splash; the island still settles and draws its files', async () => {
    failing.add(WHEEL_URL);
    const onReady = vi.fn();
    const r = await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={manifestWith(WHEELS_IN)} level={4} onReady={onReady} />));
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(gltfUrls).toContain(WHEEL_URL));
    await act(async () => { await r.advanceFrames(2, 0.016); });
    expect(wheelMeshes(r.scene)).toHaveLength(0);
    expect(named(r.scene, 'wheel-splash')).toHaveLength(0);
    expect(named(r.scene, 'breeding')).toHaveLength(1);
  });

  it('the terrain failed: no wheel file is asked for', async () => {
    failing.add('/assets/island-c/terrain.glb');
    const onReady = vi.fn();
    await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={manifestWith(WHEELS_IN)} level={4} onReady={onReady} />));
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(gltfUrls).not.toContain(WHEEL_URL);
  });

  it('quality level 0: wheels without the splash', async () => {
    const r = await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={manifestWith(WHEELS_IN)} level={0} onReady={() => {}} />));
    await vi.waitFor(() => expect(wheelMeshes(r.scene)).toHaveLength(3));
    expect(named(r.scene, 'wheel-splash')).toHaveLength(0);
  });

  it('they stand still behind a room and with reduced motion', async () => {
    for (const mode of ['room', 'reduced'] as const) {
      scenes.clear();
      reduced(mode === 'reduced');
      const leave = mode === 'room' ? enterRoom() : () => {};
      const r = await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={manifestWith(WHEELS_IN)} level={4} onReady={() => {}} />));
      await vi.waitFor(() => expect(wheelMeshes(r.scene)).toHaveLength(3));
      const m = wheelMeshes(r.scene)[0]!;
      const before = matrixOf(m, 0);
      await act(async () => { await r.advanceFrames(4, 0.5); });
      expect(matrixOf(m, 0), mode).toEqual(before);
      leave();
      await r.unmount();
    }
  });
});
