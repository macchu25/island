import { loadCatalog } from '@chemimon/content';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { useThree } from '@react-three/fiber';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, type ReactNode } from 'react';
import {
  AgXToneMapping,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  DoubleSide,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PMREMGenerator,
  Texture,
  TextureLoader,
  type Camera,
  type DirectionalLight,
  type Scene,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../src/monsters/MonsterModel', () => ({ MonsterModel: () => null }));
// MapControls and the PMREM studio need real DOM events and a real GL context; the scene contract does not.
// The frame each render hands to the controls (the camera's island and ground heights).
const controls = vi.hoisted(() => ({ frames: [] as { groundY?: (x: number, z: number) => number; landY?: (x: number, z: number) => number }[] }));
vi.mock('../src/island/IslandControls', () => ({
  IslandControls: (p: { frame?: { groundY?: (x: number, z: number) => number } }) => {
    if (p.frame) controls.frames.push(p.frame);
    return null;
  },
}));
vi.mock('../src/three/LocalEnvironment', () => ({ LocalEnvironment: () => null }));

const gltfUrls: string[] = [];
const failing = new Set<string>();
/** URLs whose load never ends (suspends for ever). */
const hanging = new Set<string>();
const never = new Promise<never>(() => {});
const scenes = new Map<string, Group>();
let makers: Record<string, () => Group> = {};
vi.mock('@react-three/drei', async (orig) => ({
  ...(await orig<typeof import('@react-three/drei')>()),
  // Same object per URL, like the real loader cache.
  useGLTF: (url: string) => {
    gltfUrls.push(url);
    if (failing.has(url)) throw new Error(`404 ${url}`);
    if (hanging.has(url)) throw never;
    let s = scenes.get(url);
    if (!s) {
      s = makers[url.split('/').pop()!.replace('.glb', '')]?.() ?? new Group();
      scenes.set(url, s);
    }
    return { scene: s };
  },
}));

import { terrainMaterial } from '../src/mining/terrainMaterial';
import { smoothGround } from '../src/island/ground';
import { IslandView } from '../src/island/IslandView';
import { glowPoints, homeFrame, IslandCWorld } from '../src/island/c/IslandCScene';
import { FLAT_NORMAL, MaterialLibrary, WHITE_MAP } from '../src/island/c/materials';
import type { FileCounts } from '../src/island/c/Modules';
import { LOAD_TIMEOUT_MS } from '../src/island/c/tier';
import { Glow, type GlowPoint } from '../src/island/c/Glow';
import { parseIslandCManifest, type IslandCManifest } from '../src/island/c/manifest';
import { LAYOUT } from '../src/island/layout';
import { FLAT_SEA, HOME_FOG, HOME_SHADOW_BOX, homeFog, ISLAND_CENTRE } from '../src/island/c/look';
import type { Level } from '../src/island/c/quality';
import { acquireLibrary, dropLibraryNow, releaseLibrary } from '../src/island/c/sharedLibrary';

// The material library outlives a scene for 10 s (shared with the mining island): each test starts without the last one's.
afterEach(() => dropLibraryNow());

// A version 2 manifest of the contract's shape (the shipped one is written by the terrain recipe).
const MANIFEST_TEXT = readFileSync(join(__dirname, 'fixtures/island-c-manifest-v2.json'), 'utf8');
const MANIFEST = parseIslandCManifest(JSON.parse(MANIFEST_TEXT))!;
const catalog = loadCatalog();

function tri(height = 1, color = true): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, height, 0], 3));
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  if (color) g.setAttribute('color', new Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
  return g;
}
function mesh(name: string, material: string, height = 1): Mesh {
  const m = new Mesh(tri(height), new MeshStandardMaterial({ name: material }));
  m.name = name;
  return m;
}
function group(...children: Object3D[]): Group {
  const g = new Group();
  g.add(...children);
  return g;
}
const defaultMakers = (scatterCount = 500): Record<string, () => Group> => ({
  terrain: () => group(mesh('ground', 'look:terrain'), mesh('river', 'water'), mesh('terrain-lamps', 'glow:lantern')),
  breeding: () => group(mesh('breeding', 'slot:sandstone', 6.47), mesh('breeding-glass', 'glass', 2)),
  metal: () => group(mesh('metal', 'slot:stone-slabs')),
  scatter: () => {
    const im = new InstancedMesh(tri(), new MeshStandardMaterial({ name: 'slot:grass' }), scatterCount);
    im.name = 'tuft-a';
    return group(im);
  },
});

type Instance = ReturnType<Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>['scene']['findAll']>[number];
type Root = { findAll: (f: (n: Instance) => boolean) => Instance[] };
const named = (root: Root, name: string) => root.findAll((n) => (n.instance as Object3D).name === name).map((n) => n.instance as Object3D);

let fetched: string[] = [];
let manifestStatus = 200;
let textureUrls: string[] = [];

function client() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory: [{ chemicalId: 'fe', count: 1 }], products: [], sessions: [], extractor: { nextClaimAt: null } });
  qc.setQueryData(['catalog'], catalog);
  return (children: ReactNode) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

let grabbed: WebGLRenderer | null = null;
let grabbedScene: Scene | null = null;
function GrabGl() {
  grabbed = useThree((s) => s.gl);
  grabbedScene = useThree((s) => s.scene);
  return null;
}

const swallow = (e: ErrorEvent) => e.preventDefault();
beforeEach(() => {
  gltfUrls.length = 0;
  failing.clear();
  hanging.clear();
  scenes.clear();
  makers = defaultMakers();
  fetched = [];
  textureUrls = [];
  manifestStatus = 200;
  grabbed = null;
  controls.frames.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      fetched.push(url);
      if (url.includes('/assets/island-c/manifest.json')) return manifestStatus === 200 ? new Response(MANIFEST_TEXT) : new Response('not found', { status: 404 });
      return new Response(JSON.stringify({ available: [] }));
    }),
  );
  vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(async (url: string) => {
    textureUrls.push(url);
    return new Texture();
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  window.addEventListener('error', swallow);
});
afterEach(() => {
  vi.useRealTimers();
  window.removeEventListener('error', swallow);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const directionalColors = (root: Root) =>
  root.findAll((n) => (n.instance as DirectionalLight).isDirectionalLight === true).map((n) => (n.instance as DirectionalLight).color.getHexString());

describe('island C scene', () => {
  it('classic variant (island=classic) fetches no island-c file', async () => {
    const r = await ReactThreeTestRenderer.create(client()(<><GrabGl /><IslandView search="?island=classic" /></>));
    await vi.waitFor(() => expect(named(r.scene, 'island-fallback')).toHaveLength(1));
    await act(async () => { await r.advanceFrames(3, 0.016); });
    const all = [...fetched, ...gltfUrls, ...textureUrls];
    expect(all.filter((u) => u.includes('/assets/island-c/'))).toEqual([]);
    expect(directionalColors(r.scene)).toEqual(['fff4e0']);
    expect(grabbed!.toneMapping).not.toBe(AgXToneMapping);
    expect(named(r.scene, 'sea')).toHaveLength(1);
  });

  it('missing manifest falls back to classic', async () => {
    manifestStatus = 404;
    const r = await ReactThreeTestRenderer.create(client()(<IslandView search="?island=c" />));
    await vi.waitFor(() => expect(named(r.scene, 'island-fallback')).toHaveLength(1));
    expect(directionalColors(r.scene)).toEqual(['fff4e0']);
    expect(gltfUrls.filter((u) => u.includes('/assets/island-c/'))).toEqual([]);
    // A malformed manifest is a failure too, and so is a version 1 manifest (the corner base.glb): classic again.
    expect(parseIslandCManifest({ version: 2, files: { base: { file: 'base.glb' } } })).toBeNull();
    expect(parseIslandCManifest({ version: 1, files: { base: { file: 'base.glb' }, breeding: { file: 'breeding.glb' } } })).toBeNull();
    expect(parseIslandCManifest({ version: 1, files: {}, terrain: { file: 'terrain.glb' } })).toBeNull();
    expect(parseIslandCManifest('nope')).toBeNull();
  });

  it('variant c renders the contract nodes', async () => {
    const r = await ReactThreeTestRenderer.create(client()(<><GrabGl /><IslandView search="?island=c" /></>));
    await vi.waitFor(() => {
      for (const n of ['terrain', 'home-terrain', 'ground', 'river', 'sea', 'building-breeding', 'hit-breeding', 'sign-metal', 'breeding', 'metal', 'home-scatter', 'tuft-a']) expect(named(r.scene, n), n).toHaveLength(1);
    });
    // The ground is drawn with the mining terrain material (three slot textures mixed by the file's weights).
    expect(((named(r.scene, 'ground')[0] as Mesh).material as MeshStandardMaterial).name).toBe('look:terrain');
    expect(((named(r.scene, 'ground')[0] as Mesh).material as MeshStandardMaterial).customProgramCacheKey()).toBe(terrainMaterial({ meadow: true }).customProgramCacheKey());
    // The classic sea and classic models are not rendered: the only `sea` is island C's flat sea.
    expect(((named(r.scene, 'sea')[0] as Mesh).material as MeshBasicMaterial).name).toBe('flat-sea');
    expect(named(r.scene, 'island-fallback')).toHaveLength(0);
    expect(named(r.scene, 'breeding-machine')).toHaveLength(0);
    expect(fetched.some((u) => u.includes('/assets/island/manifest.json'))).toBe(false);
    // The breeding click volume is sized from the model top (6.47).
    expect(named(r.scene, 'hit-breeding')[0]!.scale.y).toBeCloseTo(6.47, 5);
    // The habitat place file stands on its plot at the plot's height; the building one inside its building group,
    // which stands at the building plot's height with its click volume and sign.
    const metal = named(r.scene, 'metal')[0]!;
    expect(metal.parent!.position.toArray()).toEqual([LAYOUT.habitats.metal.x, LAYOUT.habitats.metal.y, LAYOUT.habitats.metal.z]);
    // A raised plot, so the check above is not passed by a file left at height 0.
    expect(LAYOUT.habitats.metal.y).toBeGreaterThan(0);
    const breeding = named(r.scene, 'building-breeding')[0]!;
    expect(breeding.getObjectByName('breeding')).toBeTruthy();
    expect(breeding.position.toArray()).toEqual([LAYOUT.buildings.breeding.x, LAYOUT.buildings.breeding.y, LAYOUT.buildings.breeding.z]);
    expect(named(r.scene, 'building-workshop')[0]!.position.y).toBe(LAYOUT.buildings.workshop.y);
    // A habitat's sign (0.1 up) and hover volume (0.4 up, its centre) stand at its plot's height: noble, one of the highest (Cloud Hill has its own gate).
    const noble = LAYOUT.habitats.noble;
    expect(named(r.scene, 'sign-noble')[0]!.position.y).toBeCloseTo(noble.y + 0.1, 10);
    expect(named(r.scene, 'hover-noble')[0]!.position.y).toBeCloseTo(noble.y + 0.4, 10);
    // The camera's frame: the exact land is the terrain's height grid (the fixture's grid holds each plot's height);
    // the target rests on its smoothed copy.
    const frame = controls.frames.at(-1)!;
    expect(frame.landY!(noble.x, noble.z)).toBeCloseTo(noble.y, 5);
    expect(frame.landY!(LAYOUT.buildings.breeding.x, LAYOUT.buildings.breeding.z)).toBeCloseTo(LAYOUT.buildings.breeding.y, 5);
    const smooth = smoothGround(MANIFEST.terrain.heights);
    expect(frame.groundY!(noble.x, noble.z)).toBeCloseTo(smooth(noble.x, noble.z), 9);
    // Island C lighting and tone mapping while mounted, restored on unmount.
    expect(directionalColors(r.scene)).not.toContain('fff4e0');
    expect(grabbed!.toneMapping).toBe(AgXToneMapping);
    expect(grabbed!.toneMappingExposure).toBe(1);
    // No file is loaded from another origin.
    expect([...gltfUrls, ...textureUrls].every((u) => u.startsWith('/assets/'))).toBe(true);
    const gl = grabbed!;
    gl.toneMapping = AgXToneMapping;
    await act(async () => { await r.update(client()(<IslandView search="?island=classic" />)); });
    expect(gl.toneMapping).not.toBe(AgXToneMapping);
  });

  it('a failed module leaves the rest loaded', async () => {
    failing.add('/assets/island-c/metal.glb');
    const onReady = vi.fn();
    const r = await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={MANIFEST} level={4} onReady={onReady} />));
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(named(r.scene, 'breeding')).toHaveLength(1);
    expect(named(r.scene, 'metal')).toHaveLength(0);
    expect(named(r.scene, 'tuft-a')).toHaveLength(1);
    for (const id of ['breeding', 'extractor', 'codex', 'market', 'dock', 'workshop']) expect(named(r.scene, `hit-${id}`), id).toHaveLength(1);
    await act(async () => { await r.advanceFrames(2, 0.016); });
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('a file that never loads is failed after LOAD_TIMEOUT_MS and the queue moves on', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    hanging.add('/assets/island-c/breeding.glb'); // first place file in the queue
    const onReady = vi.fn();
    const counts: FileCounts[] = [];
    const r = await ReactThreeTestRenderer.create(
      client()(<IslandCWorld manifest={MANIFEST} level={4} onReady={onReady} onFiles={(c) => counts.push(c)} />),
    );
    await vi.waitFor(() => expect(named(r.scene, 'ground')).toHaveLength(1));
    await act(async () => { await r.advanceFrames(2, 0.016); });
    expect(named(r.scene, 'metal')).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(LOAD_TIMEOUT_MS - 1500); });
    expect(named(r.scene, 'metal'), 'still waiting before the timeout').toHaveLength(0);
    expect(onReady).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(2000); });
    await vi.waitFor(() => expect(named(r.scene, 'tuft-a')).toHaveLength(1));
    expect(named(r.scene, 'metal')).toHaveLength(1);
    expect(named(r.scene, 'breeding')).toHaveLength(0);
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(counts.at(-1)).toEqual({ loaded: 3, failed: 1, total: 4, texturesFailed: 0 });
    // The click volume of the failed building still works (fallback height).
    expect(named(r.scene, 'hit-breeding')).toHaveLength(1);
  });

  it('a texture that never loads is dropped after LOAD_TIMEOUT_MS; the others apply', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const lib = new MaterialLibrary((url) => (url.endsWith('/rock.webp') ? never : Promise.resolve(new Texture())));
    const root = group(mesh('rock', 'slot:rock'), mesh('grass', 'slot:grass'));
    lib.apply(root);
    let done = false;
    void lib.setTier('high').then(() => (done = true));
    await act(async () => { vi.advanceTimersByTime(LOAD_TIMEOUT_MS - 1); });
    expect(done).toBe(false);
    await act(async () => { vi.advanceTimersByTime(2); });
    await vi.waitFor(() => expect(done).toBe(true));
    expect(lib.material('rock').map, 'the shared white placeholder: flat colour, same shader').toBe(WHITE_MAP);
    expect(lib.material('rock').normalMap).toBeInstanceOf(Texture);
    expect(lib.material('rock').normalMap).not.toBe(FLAT_NORMAL);
    expect(lib.material('grass').map).toBeInstanceOf(Texture);
    expect(lib.failedTextures).toBe(1);
  });

  it('texture failures reach the file counts', async () => {
    vi.mocked(TextureLoader.prototype.loadAsync).mockImplementation(async (url: string) => {
      textureUrls.push(url);
      if (url.endsWith('/brick.webp') || url.endsWith('/grass_n.webp')) throw new Error('404');
      return new Texture();
    });
    const counts: FileCounts[] = [];
    const onReady = vi.fn();
    await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={MANIFEST} level={4} onReady={onReady} onFiles={(c) => counts.push(c)} />));
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(counts.at(-1)).toEqual({ loaded: 4, failed: 0, total: 4, texturesFailed: 2 });
  });

  it('when terrain.glb fails the classic primitive island, with a plinth up to every plot, renders under the island C files; no plants', async () => {
    failing.add('/assets/island-c/terrain.glb');
    const onReady = vi.fn();
    const counts: FileCounts[] = [];
    const r = await ReactThreeTestRenderer.create(
      client()(<IslandCWorld manifest={MANIFEST} level={4} onReady={onReady} onFiles={(c) => counts.push(c)} />),
    );
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(named(r.scene, 'island-fallback')).toHaveLength(1);
    expect(named(r.scene, 'plot-metal')).toHaveLength(1);
    // The gas plinth's top is at the plot's height + 0.03, so its monsters (at + 0.025) stand on it, not in the air.
    const gas = named(r.scene, 'plot-gas')[0] as Mesh;
    gas.geometry.computeBoundingBox();
    expect(gas.position.y + gas.geometry.boundingBox!.max.y).toBeCloseTo(LAYOUT.habitats.gas.y + 0.03, 5);
    expect(named(r.scene, 'plinth-workshop')).toHaveLength(1);
    expect(named(r.scene, 'sea')).toHaveLength(1);
    expect(named(r.scene, 'ground')).toHaveLength(0);
    expect(named(r.scene, 'metal')).toHaveLength(1);
    // The plants stand on the terrain's heights: without it they are not drawn (they would float), and count as failed.
    expect(named(r.scene, 'tuft-a')).toHaveLength(0);
    expect(gltfUrls.some((u) => u.endsWith('scatter.glb'))).toBe(false);
    expect(counts.at(-1)).toEqual({ loaded: 2, failed: 2, total: 4, texturesFailed: 0 });
  });

  it('the home island takes the library the two islands share, and leaving the island does not dispose it', async () => {
    // What the mining island left behind (or will take over): the one library of the page.
    const lib = acquireLibrary(() => new MaterialLibrary(async () => new Texture()));
    const setTier = vi.spyOn(lib, 'setTier');
    const dispose = vi.spyOn(lib, 'dispose');
    const r = await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={MANIFEST} level={4} onReady={() => {}} />));
    await vi.waitFor(() => expect(setTier).toHaveBeenCalled());
    releaseLibrary(); // this test's own hold: the island is the only user now
    await act(async () => { await r.unmount(); });
    expect(dispose).not.toHaveBeenCalled();
  });

  it('loads the terrain and textures first, then places by distance from the start view, then scatter', async () => {
    const r = await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={MANIFEST} level={4} onReady={() => {}} />));
    await vi.waitFor(() => expect(named(r.scene, 'tuft-a')).toHaveLength(1));
    const order = [...new Set(gltfUrls.map((u) => u.split('/').pop()))];
    expect(order[0]).toBe('terrain.glb');
    expect(order[order.length - 1]).toBe('scatter.glb');
    // The floating islands of Cloud Hill come with the places, outside the queue.
    expect(order.slice(1, -1).sort()).toEqual(['breeding.glb', 'cat-pilot.glb', 'islets.glb', 'metal.glb']);
    expect(textureUrls.length).toBeGreaterThan(0);
  });

  it('scatter count follows the tier', async () => {
    const onReady = vi.fn();
    const wrap = client();
    const r = await ReactThreeTestRenderer.create(wrap(<IslandCWorld manifest={MANIFEST} level={1} onReady={onReady} />));
    await vi.waitFor(() => expect(named(r.scene, 'tuft-a')).toHaveLength(1));
    const tuft = () => named(r.scene, 'tuft-a')[0] as InstancedMesh;
    expect(tuft().count).toBe(200);
    await act(async () => { await r.update(wrap(<IslandCWorld manifest={MANIFEST} level={4} onReady={onReady} />)); });
    expect(tuft().count).toBe(500);
    await act(async () => { await r.update(wrap(<IslandCWorld manifest={MANIFEST} level={1} onReady={onReady} />)); });
    expect(tuft().count).toBe(200);
    // Geometry is not reloaded by a tier change.
    expect(gltfUrls.filter((u) => u.endsWith('scatter.glb')).length).toBeGreaterThan(0);
    expect(scenes.size).toBe(6);
  });

  it('scatter is thinned as on the mining island: a kind of two or more copies keeps two at level 0', async () => {
    makers = defaultMakers(3);
    const r = await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={MANIFEST} level={0} onReady={() => {}} />));
    await vi.waitFor(() => expect(named(r.scene, 'tuft-a')).toHaveLength(1));
    // ceil(3 x 0.15) is 1; scatterCount keeps 2.
    expect((named(r.scene, 'tuft-a')[0] as InstancedMesh).count).toBe(2);
  });

  it('tier change re-renders the shadow once; the map is twice the level size (the island is larger)', async () => {
    const onReady = vi.fn();
    const wrap = client();
    const r = await ReactThreeTestRenderer.create(wrap(<><GrabGl /><IslandCWorld manifest={MANIFEST} level={4} onReady={onReady} /></>));
    await vi.waitFor(() => expect(onReady).toHaveBeenCalled());
    await act(async () => { await r.advanceFrames(2, 0.016); });
    const sun = r.scene.findAll((n) => (n.instance as DirectionalLight).castShadow === true && (n.instance as DirectionalLight).isDirectionalLight === true);
    expect(sun).toHaveLength(1);
    const light = sun[0]!.instance as DirectionalLight;
    expect(light.shadow.mapSize.x).toBe(4096);
    // The shadow box is the one fitted to the home island, with the sun at its distance from the centre.
    const c = light.shadow.camera;
    expect([c.left, c.right, c.bottom, c.top, c.near, c.far]).toEqual([HOME_SHADOW_BOX.left, HOME_SHADOW_BOX.right, HOME_SHADOW_BOX.bottom, HOME_SHADOW_BOX.top, HOME_SHADOW_BOX.near, HOME_SHADOW_BOX.far]);
    expect(light.position.distanceTo(ISLAND_CENTRE)).toBeCloseTo(HOME_SHADOW_BOX.distance, 5);
    let sets = 0;
    let value = false;
    Object.defineProperty(grabbed!.shadowMap, 'needsUpdate', {
      configurable: true,
      get: () => value,
      set: (v: boolean) => {
        if (v) sets += 1;
        value = v;
      },
    });
    // A rendered map of the old size: disposed and cleared, so three.js allocates the new size.
    const depth = { dispose: vi.fn() };
    const oldMap = { dispose: vi.fn(), depthTexture: depth as { dispose: () => void } | null };
    light.shadow.map = oldMap as unknown as typeof light.shadow.map;
    await act(async () => { await r.update(wrap(<><GrabGl /><IslandCWorld manifest={MANIFEST} level={1} onReady={onReady} /></>)); });
    expect(sets).toBe(1);
    expect(light.shadow.mapSize.x).toBe(2048);
    expect(light.shadow.mapSize.y).toBe(2048);
    expect(oldMap.dispose).toHaveBeenCalledTimes(1);
    expect(depth.dispose).toHaveBeenCalledTimes(1);
    expect(light.shadow.map).toBeNull();
    // 1 -> 2 keeps the 2048 map but changes the scatter share: still one re-render, and the map is kept.
    const kept = { dispose: vi.fn(), depthTexture: null };
    light.shadow.map = kept as unknown as typeof light.shadow.map;
    await act(async () => { await r.update(wrap(<><GrabGl /><IslandCWorld manifest={MANIFEST} level={2} onReady={onReady} /></>)); });
    expect(sets).toBe(2);
    expect(kept.dispose).not.toHaveBeenCalled();
    expect(light.shadow.map).toBe(kept);
  });

  it('level 0: the sun casts a 1024 shadow map, the glow pools are hidden, 15 % of the scatter; level 2: 60 %', async () => {
    const onReady = vi.fn();
    const wrap = client();
    const r = await ReactThreeTestRenderer.create(wrap(<IslandCWorld manifest={MANIFEST} level={0} onReady={onReady} />));
    await vi.waitFor(() => expect(named(r.scene, 'tuft-a')).toHaveLength(1));
    const sun = () => named(r.scene, 'sun')[0] as DirectionalLight;
    const tuft = () => named(r.scene, 'tuft-a')[0] as InstancedMesh;
    const pools = () => named(r.scene, 'glow-pools')[0]!;
    expect(sun().castShadow, 'the sun casts at every level: no shader change').toBe(true);
    expect(sun().shadow.mapSize.x).toBe(1024);
    expect(pools().visible).toBe(false);
    expect(named(r.scene, 'glow-sprites')[0]!.visible).toBe(true);
    expect(tuft().count).toBe(Math.ceil(500 * 0.15));
    await act(async () => { await r.update(wrap(<IslandCWorld manifest={MANIFEST} level={2} onReady={onReady} />)); });
    expect(sun().castShadow).toBe(true);
    expect(sun().shadow.mapSize.x).toBe(2048);
    expect(pools().visible).toBe(true);
    expect(tuft().count).toBe(300);
    expect(scenes.size, 'no reload').toBe(6);
  });

  it('glow uses two instanced batches', async () => {
    const pts = (n: number): GlowPoint[] => Array.from({ length: n }, (_, i) => ({ kind: (['lantern', 'fire', 'lab'] as const)[i % 3]!, x: i, y: 1.7, z: -i }));
    for (const n of [0, 1, 9]) {
      const r = await ReactThreeTestRenderer.create(<Glow points={pts(n)} />);
      const glow = named(r.scene, 'glow')[0]!;
      const batches: InstancedMesh[] = [];
      glow.traverse((o) => {
        if ((o as InstancedMesh).isInstancedMesh) batches.push(o as InstancedMesh);
      });
      expect(batches, `${n} points`).toHaveLength(2);
      const lanterns = pts(n).filter((p) => p.kind === 'lantern').length;
      expect(batches.map((b) => b.count).sort((a, b) => a - b)).toEqual([lanterns, n].sort((a, b) => a - b));
      for (const b of batches) {
        expect(b.castShadow).toBe(false);
        expect((b.material as MeshStandardMaterial).depthWrite).toBe(false);
      }
      await r.unmount();
    }
  });
});

describe('island C looks', () => {
  it("the terrain's water uses the scene environment as its own envMap, so its envMapIntensity applies", async () => {
    const wrap = client();
    const r = await ReactThreeTestRenderer.create(wrap(<><GrabGl /><IslandCWorld manifest={MANIFEST} level={4} onReady={() => {}} /></>));
    await vi.waitFor(() => expect(named(r.scene, 'ground')).toHaveLength(1));
    const water = () => (named(r.scene, 'river')[0] as Mesh).material as MeshStandardMaterial;
    expect(water().envMapIntensity).toBe(1.1);
    // three.js uses scene.environmentIntensity, not envMapIntensity, for a material without its own envMap.
    const env = new Texture();
    grabbedScene!.environment = env;
    await act(async () => { await r.advanceFrames(1, 0.016); });
    expect(water().envMap).toBe(env);
    const version = water().version;
    await act(async () => { await r.advanceFrames(2, 0.016); });
    expect(water().version, 'no recompile while the environment stays the same').toBe(version);
    grabbedScene!.environment = null;
    await act(async () => { await r.advanceFrames(1, 0.016); });
    expect(water().envMap).toBeNull();
  });

  it('derived looks keep the side of the exported material', async () => {
    makers = {
      ...defaultMakers(),
      terrain: () => {
        const lamp = mesh('terrain-lamps', 'glow:lantern');
        (lamp.material as MeshStandardMaterial).side = DoubleSide;
        return group(mesh('ground', 'look:terrain'), mesh('river', 'water'), lamp);
      },
    };
    const r = await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={MANIFEST} level={4} onReady={() => {}} />));
    await vi.waitFor(() => expect(named(r.scene, 'terrain-lamps')).toHaveLength(1));
    const m = (named(r.scene, 'terrain-lamps')[0] as Mesh).material as MeshBasicMaterial;
    expect(m.isMeshBasicMaterial).toBe(true);
    expect(m.side).toBe(DoubleSide);
  });
});

describe("island C water: one flat sea, and the terrain's river and pond", () => {
  const waters = (root: Object3D) => {
    const out: Mesh[] = [];
    root.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh && !Array.isArray(m.material) && m.material.name === 'water') out.push(m);
    });
    return out;
  };

  it("one flat unlit sea named sea, sized for the larger island; the terrain's own water is kept", async () => {
    const r = await ReactThreeTestRenderer.create(client()(<><GrabGl /><IslandView search="?island=c" /></>));
    await vi.waitFor(() => expect(named(r.scene, 'tuft-a')).toHaveLength(1));
    await act(async () => { await r.advanceFrames(2, 0.016); });
    const seas = named(r.scene, 'sea') as Mesh[];
    expect(seas).toHaveLength(1);
    const m = seas[0]!.material as MeshBasicMaterial;
    expect(m.isMeshBasicMaterial).toBe(true);
    expect(m.name).toBe('flat-sea');
    expect(m.fog).toBe(true);
    expect(m.envMap).toBeNull();
    expect(m.vertexColors).toBe(false);
    expect([seas[0]!.castShadow, seas[0]!.receiveShadow]).toEqual([false, false]);
    expect(seas[0]!.position.y).toBe(-1.25);
    // Fixed at 556 (it no longer follows the island's size); camera.test checks that its edge is in the fog.
    expect((seas[0]!.geometry as unknown as { parameters: { radius: number } }).parameters.radius).toBe(FLAT_SEA.radius);
    expect(FLAT_SEA.radius).toBe(556);
    // The only water is the terrain file's river (the corner base.glb and its detailed sea are gone).
    expect(waters(grabbedScene!).map((w) => w.name)).toEqual(['river']);
    // The home fog is fixed (157 to 574); camera.test checks the far shore and the peak at the zoom-out limit.
    const fog = grabbedScene!.fog as { near: number; far: number };
    expect([fog.near, fog.far]).toEqual([HOME_FOG.near, HOME_FOG.far]);
    expect([HOME_FOG.near, HOME_FOG.far]).toEqual([homeFog().near, 574]);
  });

  it('the retired water=1 parameter changes nothing: the same flat sea and river', async () => {
    const r = await ReactThreeTestRenderer.create(client()(<><GrabGl /><IslandView search="?island=c&water=1" /></>));
    await vi.waitFor(() => expect(named(r.scene, 'tuft-a')).toHaveLength(1));
    const seas = named(r.scene, 'sea') as Mesh[];
    expect(seas).toHaveLength(1);
    expect((seas[0]!.material as MeshBasicMaterial).name).toBe('flat-sea');
    expect(waters(grabbedScene!).map((w) => w.name)).toEqual(['river']);
  });

  it('with terrain.glb failed the flat sea is the only sea and no water is drawn', async () => {
    failing.add('/assets/island-c/terrain.glb');
    const onReady = vi.fn();
    const r = await ReactThreeTestRenderer.create(client()(<><GrabGl /><IslandCWorld manifest={MANIFEST} level={4} onReady={onReady} /></>));
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(named(r.scene, 'sea')).toHaveLength(1);
    expect(named(r.scene, 'island-fallback')).toHaveLength(1);
    expect(waters(grabbedScene!)).toEqual([]);
  });
});

describe('island C WebGL context recovery', () => {
  it('a lost context is prevented; a restore rebuilds the sky environment and the static shadow map once', async () => {
    const targets: { texture: Texture; dispose: ReturnType<typeof vi.fn> }[] = [];
    const fromScene = vi.spyOn(PMREMGenerator.prototype, 'fromScene').mockImplementation(() => {
      const rt = { texture: new Texture(), dispose: vi.fn() };
      targets.push(rt);
      return rt as unknown as ReturnType<PMREMGenerator['fromScene']>;
    });
    const r = await ReactThreeTestRenderer.create(client()(<><GrabGl /><IslandView search="?island=c" /></>));
    await vi.waitFor(() => expect(named(r.scene, 'tuft-a')).toHaveLength(1));
    await act(async () => { await r.advanceFrames(3, 0.016); });
    expect(fromScene).toHaveBeenCalledTimes(1);
    const first = targets[0]!;
    expect(grabbedScene!.environment).toBe(first.texture);
    const canvas = grabbed!.domElement;
    const lost = new Event('webglcontextlost', { cancelable: true });
    await act(async () => void canvas.dispatchEvent(lost));
    expect(lost.defaultPrevented).toBe(true);
    expect(fromScene, 'nothing is rebuilt while the context is lost').toHaveBeenCalledTimes(1);
    grabbed!.shadowMap.needsUpdate = false;
    await act(async () => void canvas.dispatchEvent(new Event('webglcontextrestored')));
    await act(async () => { await r.advanceFrames(2, 0.016); });
    expect(fromScene).toHaveBeenCalledTimes(2);
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(grabbedScene!.environment).toBe(targets[1]!.texture);
    // The restore handler of three.js replaces the shadow map object; the rebuild asks the current one.
    expect(grabbed!.shadowMap.needsUpdate).toBe(true);
    // The terrain's water follows the new environment.
    expect(((named(r.scene, 'river')[0] as Mesh).material as MeshStandardMaterial).envMap).toBe(targets[1]!.texture);
    await act(async () => { await r.advanceFrames(5, 0.016); });
    expect(fromScene, 'once per restore').toHaveBeenCalledTimes(2);
  });
});

describe('island C manifest (version 2)', () => {
  const raw = () => JSON.parse(MANIFEST_TEXT) as Record<string, unknown> & { terrain: Record<string, unknown>; files: Record<string, unknown> };

  it('parses a version 2 manifest: the two place files, the terrain with plots, heights and walk, the scatter', () => {
    const m: IslandCManifest = MANIFEST;
    expect(m.version).toBe(2);
    expect(Object.keys(m.files).sort()).toEqual(['breeding', 'metal']);
    expect(m.terrain.file).toBe('terrain.glb');
    // The fixture's grid (2 units) covers the island outline with 2 to spare on every side.
    const g = m.terrain.heights!;
    const { cx, cz, rx, rz } = LAYOUT.island;
    expect(g.step).toBe(2);
    expect(g.x0).toBeLessThanOrEqual(cx - rx - 2);
    expect(g.z0).toBeLessThanOrEqual(cz - rz - 2);
    expect(g.x0 + (g.nx - 1) * g.step).toBeGreaterThanOrEqual(cx + rx + 2);
    expect(g.z0 + (g.nz - 1) * g.step).toBeGreaterThanOrEqual(cz + rz + 2);
    expect(g.y).toHaveLength(g.nx * g.nz);
    expect(m.terrain.walk).toHaveLength(3);
    expect(Object.keys(m.terrain.plots)).toHaveLength(13);
    for (const [id, p] of [...Object.entries(LAYOUT.buildings), ...Object.entries(LAYOUT.habitats)]) expect(m.terrain.plots[id], id).toEqual([p.x, p.y, p.z]);
    expect(m.scatter?.file).toBe('scatter.glb');
    expect(m.scatter!.kinds.length).toBeGreaterThan(0);
  });

  it('rejects a manifest without a terrain .glb; keeps the rest lenient', () => {
    const noTerrain = raw();
    delete (noTerrain as Record<string, unknown>).terrain;
    expect(parseIslandCManifest(noTerrain)).toBeNull();
    expect(parseIslandCManifest({ ...raw(), terrain: { ...raw().terrain, file: 'terrain.obj' } })).toBeNull();
    expect(parseIslandCManifest({ ...raw(), version: 1 })).toBeNull();
    // A leftover base entry is dropped; a broken place entry too.
    const extra = parseIslandCManifest({ ...raw(), files: { ...raw().files, base: { file: 'base.glb' }, codex: { file: 'nope' } } })!;
    expect(Object.keys(extra.files).sort()).toEqual(['breeding', 'metal']);
    // A broken height grid is no grid (the camera then rests at 0); a broken walk is no walk; broken plots are dropped.
    const loose = parseIslandCManifest({
      ...raw(),
      terrain: { ...raw().terrain, heights: { x0: 0, z0: 0, step: 2, nx: 3, nz: 3, y: [1, 2] }, walk: [[1, 2]], plots: { breeding: [0, 0.5, 3], metal: 'x' } },
    })!;
    expect(loose.terrain.heights).toBeNull();
    expect(loose.terrain.walk).toEqual([]);
    expect(loose.terrain.plots).toEqual({ breeding: [0, 0.5, 3] });
    expect(homeFrame(loose).groundY!(0, 3)).toBe(0);
    // The mining manifest's walk form ({ points }) is read too.
    expect(parseIslandCManifest({ ...raw(), terrain: { ...raw().terrain, walk: { points: [[0, 1, 2], [3, 4, 5]] } } })!.terrain.walk).toEqual([[0, 1, 2], [3, 4, 5]]);
    // No scatter, or a broken one: no plants, the rest stands.
    expect(parseIslandCManifest({ ...raw(), scatter: undefined })!.scatter).toBeNull();
    expect(parseIslandCManifest({ ...raw(), scatter: { file: 'scatter.glb' } })!.scatter).toBeNull();
  });

  it('glow points: the terrain\'s in island space with pools on the height grid, a place file\'s at its plot height', () => {
    const m = { ...MANIFEST, files: { ...MANIFEST.files, metal: { ...MANIFEST.files.metal!, glows: [{ kind: 'fire' as const, x: 1, y: 0.8, z: -1 }] } } };
    const pts = glowPoints(m, new Set(['terrain', 'metal']));
    const metal = LAYOUT.habitats.metal;
    expect(pts).toContainEqual({ kind: 'fire', x: metal.x + 1, y: metal.y + 0.8, z: metal.z - 1, groundY: metal.y });
    const lamp = MANIFEST.terrain.glows[0]!;
    // Glows keep the exact land height (the frame's landY), never the camera's smoothed ground.
    expect(pts).toContainEqual({ ...lamp, groundY: homeFrame(MANIFEST).landY!(lamp.x, lamp.z) });
    // Nothing of a file that has not loaded.
    expect(glowPoints(m, new Set(['metal'])).every((p) => p.groundY === metal.y)).toBe(true);
  });
});

describe('island C: one shader program set for every quality level', () => {
  it('switching through every level (1, 0 to 4 and back to 0) adds no program and changes no program cache key', async () => {
    let camera: Camera | null = null;
    function GrabAll() {
      grabbed = useThree((s) => s.gl);
      grabbedScene = useThree((s) => s.scene);
      camera = useThree((s) => s.camera);
      return null;
    }
    const wrap = client();
    const world = (level: Level) => wrap(<><GrabAll /><IslandCWorld manifest={MANIFEST} level={level} standins onReady={() => {}} /></>);
    const r = await ReactThreeTestRenderer.create(world(1), { shadows: true });
    await vi.waitFor(() => expect(named(r.scene, 'tuft-a')).toHaveLength(1));
    // Enough frames for every texture of a set to be uploaded (one per frame) and for every stage to land.
    const frames = () => act(async () => { await r.advanceFrames(60, 0.016); });
    await frames();
    const gl = grabbed!;
    expect(gl.shadowMap.enabled).toBe(true);
    // gl.compile builds (or finds) the program of every material in the scene with the scene's lights and shadows,
    // through the same getParameters and getProgramCacheKey calls as a render.
    const keys = () => {
      gl.compile(grabbedScene!, camera!);
      return [...new Set(gl.info.programs!.map((p) => p.cacheKey))].sort();
    };
    const first = keys();
    const count = gl.info.programs!.length;
    expect(count).toBeGreaterThan(0);
    // No swap sets needsUpdate (it would make three.js recompute every slot material's program key).
    const slotMaterials = () => {
      const out = new Set<MeshStandardMaterial>();
      grabbedScene!.traverse((o) => {
        const m = (o as Mesh).material as MeshStandardMaterial | undefined;
        if ((o as Mesh).isMesh && m && !Array.isArray(m) && m.normalMap) out.add(m);
      });
      return [...out];
    };
    const versions = new Map(slotMaterials().map((m) => [m, m.version]));
    expect(versions.size).toBeGreaterThan(0);
    for (const level of [0, 1, 2, 3, 4, 3, 2, 1, 0] as Level[]) {
      await act(async () => { await r.update(world(level)); });
      await frames();
      expect(keys(), `level ${level}`).toEqual(first);
      expect(gl.info.programs!.length, `level ${level}: no new program`).toBe(count);
      for (const m of slotMaterials()) {
        expect([m.map, m.normalMap, m.roughnessMap, m.metalnessMap].every((t) => t !== null), `level ${level}: every map set`).toBe(true);
        expect(m.version, `level ${level}: no needsUpdate`).toBe(versions.get(m));
      }
      expect(slotMaterials().some((m) => m.normalMap === FLAT_NORMAL), `level ${level}: flat normal`).toBe(level <= 2);
    }
  });
});

describe('island C texture steps without frames', () => {
  it('a timer steps the texture uploads only while the frame loop is stopped (behind a room), never between running frames', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let get: (() => { setFrameloop: (f: 'always' | 'demand' | 'never') => void }) | null = null;
    function GrabStore() {
      grabbed = useThree((s) => s.gl);
      get = useThree((s) => s.get) as unknown as typeof get;
      return null;
    }
    const wrap = client();
    const world = (level: Level) => wrap(<><GrabStore /><IslandCWorld manifest={MANIFEST} level={level} onReady={() => {}} /></>);
    const r = await ReactThreeTestRenderer.create(world(1));
    await vi.waitFor(() => expect(named(r.scene, 'tuft-a')).toHaveLength(1));
    await act(async () => { await r.advanceFrames(2, 0.016); });
    const init = vi.spyOn(grabbed!, 'initTexture');
    // The test renderer keeps its loop at 'never' and draws frames on request; 'demand' stands for a running loop here.
    act(() => get!().setFrameloop('demand'));
    await act(async () => { await r.update(world(4)); });
    await vi.waitFor(() => expect(textureUrls.some((u) => u.endsWith('_n.webp'))).toBe(true));
    await act(async () => { await Promise.resolve(); });
    // Switching to 'demand' may draw one frame (r3f invalidates); after that only frames step it, however slow.
    await act(async () => void vi.advanceTimersByTime(2000));
    const c0 = init.mock.calls.length;
    expect(c0).toBeLessThanOrEqual(1);
    await act(async () => void vi.advanceTimersByTime(2000));
    expect(init, 'no timer step while the loop runs').toHaveBeenCalledTimes(c0);
    await act(async () => { await r.advanceFrames(3, 1.2); });
    expect(init).toHaveBeenCalledTimes(c0 + 3);
    // Behind a room the loop is stopped: the timer steps it, one upload per tick.
    act(() => get!().setFrameloop('never'));
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(init).toHaveBeenCalledTimes(c0 + 3 + 4);
    act(() => get!().setFrameloop('never'));
  });
});
