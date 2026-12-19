import { loadCatalog } from '@chemimon/content';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { useThree } from '@react-three/fiber';
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, type ReactNode } from 'react';
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Texture,
  TextureLoader,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../src/monsters/MonsterModel', () => ({ MonsterModel: () => null }));
vi.mock('../src/island/IslandControls', () => ({ IslandControls: () => null }));
vi.mock('../src/three/LocalEnvironment', () => ({ LocalEnvironment: () => null }));
// LabScreen's Canvas needs a real WebGL context; the overlay gate lives outside it.
vi.mock('@react-three/fiber', async (orig) => ({ ...(await orig<typeof import('@react-three/fiber')>()), Canvas: () => null }));

const gltfUrls: string[] = [];
const scenes = new Map<string, Group>();
vi.mock('@react-three/drei', async (orig) => ({
  ...(await orig<typeof import('@react-three/drei')>()),
  useGLTF: (url: string) => {
    gltfUrls.push(url);
    let s = scenes.get(url);
    if (!s) {
      s = makers[url.split('/').pop()!.replace('.glb', '')]?.() ?? new Group();
      scenes.set(url, s);
    }
    return { scene: s };
  },
}));

import { IslandView } from '../src/island/IslandView';
import { IslandCWorld } from '../src/island/c/IslandCScene';
import { parseIslandCManifest } from '../src/island/c/manifest';
import { standinPlan } from '../src/island/c/Standins';
import { PLATE_TOP, StatsOverlay, statsText } from '../src/island/c/StatsOverlay';
import { drawnCounts, frameClock, markFrame, publishStats, resetFrameClock, summarize } from '../src/island/c/stats';
import { LAYOUT } from '../src/island/layout';
import { LabScreen } from '../src/lab/LabScreen';
import { enterRoom } from '../src/ui/roomPresence';
import { dropLibraryNow } from '../src/island/c/sharedLibrary';

// The material library outlives a scene for 10 s (shared with the mining island): each test starts without the last one's.
afterEach(() => dropLibraryNow());

// A version 2 manifest of the contract's shape (the shipped one is written by the terrain recipe).
const MANIFEST_TEXT = readFileSync(join(__dirname, 'fixtures/island-c-manifest-v2.json'), 'utf8');
const MANIFEST = parseIslandCManifest(JSON.parse(MANIFEST_TEXT))!;
const catalog = loadCatalog();

function tri(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  return g;
}
function mesh(name: string, material: string): Mesh {
  const m = new Mesh(tri(), new MeshStandardMaterial({ name: material }));
  m.name = name;
  return m;
}
function group(...children: Object3D[]): Group {
  const g = new Group();
  g.add(...children);
  return g;
}
const makers: Record<string, () => Group> = {
  terrain: () => group(mesh('ground', 'look:terrain'), mesh('river', 'water')),
  breeding: () => group(mesh('breeding', 'slot:sandstone')),
  metal: () => group(mesh('metal', 'slot:stone-slabs')),
  scatter: () => {
    const im = new InstancedMesh(tri(), new MeshStandardMaterial({ name: 'slot:grass' }), 500);
    im.name = 'tuft-a';
    return group(im);
  },
};

type Instance = ReturnType<Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>['scene']['findAll']>[number];
type Root = { findAll: (f: (n: Instance) => boolean) => Instance[] };
const named = (root: Root, name: string) => root.findAll((n) => (n.instance as Object3D).name === name).map((n) => n.instance as Object3D);
const prefixed = (root: Root, prefix: string) => root.findAll((n) => (n.instance as Object3D).name.startsWith(prefix));

const me = { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory: [{ chemicalId: 'fe', count: 1 }], products: [], sessions: [], extractor: { nextClaimAt: null } };
function client() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['me'], me);
  qc.setQueryData(['catalog'], catalog);
  return (children: ReactNode) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

let grabbed: WebGLRenderer | null = null;
function GrabGl() {
  grabbed = useThree((s) => s.gl);
  return null;
}

const setUrl = (search: string) => window.history.replaceState(null, '', `/${search}`);
let manifestStatus = 200;
const swallow = (e: ErrorEvent) => e.preventDefault();
beforeEach(() => {
  manifestStatus = 200;
  gltfUrls.length = 0;
  scenes.clear();
  grabbed = null;
  delete window.__islandStats;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/assets/island-c/manifest.json')) return manifestStatus === 200 ? new Response(MANIFEST_TEXT) : new Response('nope', { status: 404 });
      return new Response(JSON.stringify({ available: [] }));
    }),
  );
  vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new Texture());
  vi.spyOn(console, 'error').mockImplementation(() => {});
  window.addEventListener('error', swallow);
});
afterEach(() => {
  setUrl('');
  delete window.__islandStats;
  window.removeEventListener('error', swallow);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('stand-in pure logic', () => {
  it('standinPlan puts breeding on every unbuilt building plot and metal on every unbuilt habitat plot but Cloud Hill, at the plot height', () => {
    const plan = standinPlan(MANIFEST, LAYOUT);
    // Breeding, metal and the cloud gate have their own scenery.
    expect(plan.places).toHaveLength(10);
    expect(plan.places.find(p => p.id === 'gas')).toBeUndefined();
    expect(plan.places.filter((p) => p.file === 'breeding')).toHaveLength(5);
    expect(plan.places.filter((p) => p.file === 'metal')).toHaveLength(5);
    expect(plan.places.find((p) => p.id === 'breeding'), 'a built plot gets no stand-in').toBeUndefined();
    expect(plan.places.find((p) => p.id === 'metal'), 'a built plot gets no stand-in').toBeUndefined();
    for (const [id, plot] of Object.entries(LAYOUT.buildings)) {
      if (id === 'breeding') continue;
      expect(plan.places.find((p) => p.id === id), id).toEqual({ id, file: 'breeding', x: plot.x, y: plot.y, z: plot.z, scale: plot.r / LAYOUT.buildings.breeding.r });
    }
    for (const [id, plot] of Object.entries(LAYOUT.habitats)) {
      if (id === 'metal' || id === 'gas') continue;
      expect(plan.places.find((p) => p.id === id), id).toEqual({ id, file: 'metal', x: plot.x, y: plot.y, z: plot.z, scale: plot.r / LAYOUT.habitats.metal.r });
    }
    // A plot whose own file ships later loses its stand-in.
    const withMarket = { ...MANIFEST, files: { ...MANIFEST.files, market: MANIFEST.files.breeding! } };
    expect(standinPlan(withMarket, LAYOUT).places.find((p) => p.id === 'market')).toBeUndefined();
    // A copy is scaled by its plot's radius over its source plot's (breeding for buildings, metal for habitats).
    expect(plan.places.find((p) => p.id === 'extractor')!.scale).toBeCloseTo(LAYOUT.buildings.extractor.r / LAYOUT.buildings.breeding.r, 10);
    expect(plan.places.find((p) => p.id === 'quarry')!.scale).toBeCloseTo(LAYOUT.habitats.quarry.r / LAYOUT.habitats.metal.r, 10);
    expect(plan.places.find((p) => p.id === 'noble')!.y).toBe(LAYOUT.habitats.noble.y);
    // Only place files are copied: the plan has no ground or scatter copies (one terrain file covers the island).
    expect(Object.keys(plan)).toEqual(['places']);
  });

  it('summarize is the mean of the last 120 frames', () => {
    expect(summarize(Array(120).fill(20))).toEqual({ fps: 50, frameMs: 20 });
    // Only the last 120 samples count.
    expect(summarize([...Array(80).fill(100), ...Array(120).fill(20)])).toEqual({ fps: 50, frameMs: 20 });
    expect(summarize([])).toEqual({ fps: 0, frameMs: 0 });
  });

  it('drawnCounts counts what the renderer would draw', () => {
    const scene = new Scene();
    const camera = new PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 5);
    const seen = mesh('seen', 'm');
    const hidden = mesh('hidden', 'm');
    hidden.visible = false;
    const behind = mesh('behind', 'm');
    behind.position.set(0, 0, 20);
    const ghost = mesh('ghost', 'm');
    (ghost.material as MeshStandardMaterial).visible = false;
    const underHidden = group(mesh('under-hidden', 'm'));
    underHidden.visible = false;
    const inst = new InstancedMesh(tri(), new MeshStandardMaterial(), 3);
    inst.count = 2;
    // Transparent and double-sided: three.js draws it twice (back faces, then front faces).
    const twoPass = new Mesh(tri(), new MeshStandardMaterial({ transparent: true, side: DoubleSide }));
    const onePass = new Mesh(tri(), new MeshStandardMaterial({ transparent: true, side: DoubleSide, forceSinglePass: true }));
    scene.add(seen, hidden, behind, ghost, underHidden, inst, twoPass, onePass);
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    expect(drawnCounts(scene, camera)).toEqual({ triangles: 1 + 2 + 2 + 1, calls: 5 });
  });
});

describe('readout text', () => {
  const GPU = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU (0x00002560) Direct3D11 vs_5_0 ps_5_0, D3D11)';
  const reading = {
    fps: 50, frameMs: 20, tris: 1000, drawCalls: 10, programs: 24, changing: false, stalls: 0, maxFrameMs: 21, level: 4 as const, ceiling: 4 as const, source: null, dpr: 1.75,
    monsters: 3, monsterTris: 100, islandTris: 900, islandDrawCalls: 7, filesLoaded: 3, filesTotal: 4, filesFailed: 1, texturesFailed: 0,
    gpu: GPU, canvasWidth: 2240, canvasHeight: 1260, contextLost: 0, contextRestored: 0,
  };
  const clock = { now: 10_000, lastFrameAt: 9_900, longestGapMs: 450 };
  it('lines in order: fps, tris, island, calls, progs, level, px, gpu, mons, files, ctx, last frame, stall', () => {
    const lines = statsText(reading, false, clock).split('\n');
    expect(lines.map((l) => l.split(' ')[0])).toEqual(['fps', 'tris', 'island', 'calls', 'progs', 'level', 'px', 'gpu', 'mons', 'files', 'ctx', 'last', 'stall']);
    expect(lines[4]).toBe('progs  24');
    lines.splice(4, 1);
    expect(lines[4]).toBe('level  4');
    expect(lines[5]).toBe('px     2240x1260  2.8 MP  ratio 1.75');
    expect(lines[6]!.length).toBeLessThanOrEqual(48);
    expect(lines[6]!.startsWith('gpu    ANGLE (NVIDIA, NVIDIA GeForce')).toBe(true);
    expect(lines[6]!.endsWith('…')).toBe(true);
    expect(lines[8]).toBe('files  3/4  failed 1');
    expect(lines[9]).toBe('ctx    lost 0  restored 0');
    expect(lines[10]).toBe('last frame 0.1 s  longest gap 0.5 s');
    expect(lines.join('\n')).not.toContain('tier');
    // A missing or timed-out texture makes the reading invalid too: it is named on the same line.
    expect(statsText({ ...reading, filesLoaded: 4, filesFailed: 0, texturesFailed: 2 }, false, clock).split('\n')[9]).toBe('files  4/4  failed 0  tex failed 2');
    // The ceiling lock and where the level came from; a change still landing shows its target and `changing`.
    expect(statsText({ ...reading, level: 2, ceiling: 3, source: 'stored' }, false, clock).split('\n')[5]).toBe('level  2  max 3  stored');
    expect(statsText({ ...reading, level: 0, ceiling: 0, source: 'forced' }, false, clock).split('\n')[5]).toBe('level  0  max 0  forced');
    expect(statsText({ ...reading, level: 3, changing: true }, false, clock).split('\n')[5]).toBe('level  3  changing');
    // The copied text keeps the whole renderer string.
    expect(statsText(reading, false, { ...clock, full: true })).toContain(`gpu    ${GPU}`);
    // A frame that is in progress for longer than every finished gap is the longest gap.
    expect(statsText(reading, false, { now: 20_000, lastFrameAt: 9_900, longestGapMs: 450 }).split('\n')[11]).toBe('last frame 10.1 s  longest gap 10.1 s');
  });
  it('says so when island C did not load and the classic island is shown', () => {
    expect(statsText(null, true)).toBe('island c: not loaded (classic shown)');
    expect(statsText(reading, true)).toBe('island c: not loaded (classic shown)');
    expect(statsText(null)).toBe('stats: waiting');
  });
});

describe('stats plate', () => {
  afterEach(() => {
    vi.useRealTimers();
    resetFrameClock();
    publishStats(null);
  });
  const reading = {
    fps: 50, frameMs: 20, tris: 1000, drawCalls: 10, programs: 24, changing: false, stalls: 0, maxFrameMs: 21, level: 1 as const, ceiling: 4 as const, source: null, dpr: 1,
    monsters: 3, monsterTris: 100, islandTris: 900, islandDrawCalls: 7, filesLoaded: 4, filesTotal: 4, filesFailed: 0, texturesFailed: 0,
    gpu: 'SwiftShader Device (Subzero)', canvasWidth: 1280, canvasHeight: 720, contextLost: 0, contextRestored: 0,
  };

  it('the last frame line grows from a 500 ms timer when no frame arrives', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance'] });
    const view = render(client()(<StatsOverlay />));
    act(() => {
      markFrame(performance.now());
      publishStats(reading);
    });
    const line = () => screen.getByTestId('island-stats').textContent!.split('\n').find((l) => l.startsWith('last frame'));
    expect(line()).toBe('last frame 0.0 s  longest gap 0.0 s');
    act(() => void vi.advanceTimersByTime(2000));
    expect(line()).toBe('last frame 2.0 s  longest gap 2.0 s');
    act(() => void vi.advanceTimersByTime(3000));
    expect(line()).toBe('last frame 5.0 s  longest gap 5.0 s');
    act(() => markFrame(performance.now()));
    act(() => void vi.advanceTimersByTime(500));
    expect(line()).toBe('last frame 0.5 s  longest gap 5.0 s');
    view.unmount();
  });

  it('the copy button puts the whole readout on the clipboard', async () => {
    const writeText = vi.fn(async (_t: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const view = render(client()(<StatsOverlay />));
    act(() => {
      markFrame(performance.now());
      publishStats(reading);
    });
    const button = screen.getByRole('button', { name: 'copy' });
    expect(button.style.pointerEvents).toBe('auto');
    expect(screen.getByTestId('island-stats').style.pointerEvents).toBe('none');
    await act(async () => void button.click());
    expect(writeText).toHaveBeenCalledTimes(1);
    const text = writeText.mock.calls[0]![0];
    expect(text.split('\n')[0]).toMatch(/^fps/);
    expect(text).toContain('gpu    SwiftShader Device (Subzero)');
    expect(text).toContain('level  1');
    view.unmount();
  });
});

describe('stand-ins and the readout on the page', () => {
  it('the plate says island C is not loaded when its manifest fails', async () => {
    manifestStatus = 404;
    setUrl('?stats=1');
    const view = render(client()(<LabScreen />));
    expect(await screen.findByText('island c: not loaded (classic shown)')).toBeInTheDocument();
    view.unmount();
  });

  it('the stats overlay needs stats=1 (alias rehearsal=1); it sits at the left edge below the player plate', async () => {
    const cases = [['', false], ['?island=c', false], ['?stats=1', true], ['?rehearsal=1', true], ['?island=c&stats=1', true], ['?island=classic&stats=1', false], ['?stats=0', false]] as const;
    for (const [search, present] of cases) {
      setUrl(search);
      const view = render(client()(<LabScreen />));
      // The HUD is on the page (its player plate is the banner).
      expect(screen.getByRole('banner')).toBeInTheDocument();
      if (present) {
        const plate = screen.getByTestId('island-stats');
        expect(plate.style.position).toBe('fixed');
        expect(plate.style.top).toBe(`${PLATE_TOP}px`);
        expect(plate.style.bottom).toBe('');
        expect(plate.style.left).toBe('0px');
        expect(plate.style.padding).toBe('12px');
        expect(plate.style.fontSize).toBe('14px');
        expect(plate.style.fontFamily).toBe('monospace');
        expect(plate.style.pointerEvents).toBe('none');
        // Not a HUD rect: the start view must not move with the readout on.
        expect(plate.hasAttribute('data-hud')).toBe(false);
      } else {
        expect(screen.queryByTestId('island-stats'), search).toBeNull();
      }
      view.unmount();
    }
  });

  it('window.__islandStats reports the forced level and the renderer counters', async () => {
    const search = '?stats=1&tier=low';
    setUrl(search);
    const r = await ReactThreeTestRenderer.create(client()(<><GrabGl /><IslandView search={search} /></>));
    await vi.waitFor(() => expect(named(r.scene, 'standin:metal')).toHaveLength(5));
    const gl = grabbed!;
    // As LabScreen's Canvas: shadows on, static shadow map (rendered only on request).
    gl.shadowMap.enabled = true;
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = false;
    gl.info.render.triangles = 1000;
    gl.info.render.calls = 10;
    await act(async () => { await r.advanceFrames(8, 0.1); });
    const s = window.__islandStats!;
    expect(s).toBeDefined();
    expect([s.level, s.source]).toEqual([1, 'forced']); // tier=low is an alias of quality=1
    expect(s.monsters).toBe(1);
    expect(s.tris).toBe(1000);
    expect(s.drawCalls).toBe(10);
    expect(s.islandTris).toBe(1000 - s.monsterTris);
    expect(s.frameMs).toBeCloseTo(100, 5);
    expect(s.fps).toBeCloseTo(10, 5);
    expect(s.dpr).toBe(gl.getPixelRatio());
    expect(typeof s.gpu).toBe('string');
    expect(s.gpu.length).toBeGreaterThan(0);
    expect([s.canvasWidth, s.canvasHeight]).toEqual([gl.domElement.width, gl.domElement.height]);
    expect([s.contextLost, s.contextRestored]).toEqual([0, 0]);
    // renderer.info.programs at the last reading (the ready gate's compile may add programs after it).
    expect(Number.isInteger(s.programs) && s.programs <= gl.info.programs!.length).toBe(true);
    expect(s.changing, 'the forced level has landed').toBe(false);
    // A frame that renders the shadow map is not a reading: its counters include the shadow pass.
    gl.shadowMap.needsUpdate = true;
    await act(async () => { await r.advanceFrames(1, 0.1); });
    gl.shadowMap.needsUpdate = false;
    gl.info.render.triangles = 9000; // the shadow frame's totals
    await act(async () => { await r.advanceFrames(1, 0.1); });
    // This frame published (0.5 s since the last reading) and kept the steady value.
    expect(window.__islandStats!.tris).toBe(1000);
    gl.info.render.triangles = 1200; // next steady frame
    await act(async () => { await r.advanceFrames(6, 0.1); });
    expect(window.__islandStats!.tris).toBe(1200);
    // Every island file of the queue loaded: terrain, breeding, metal, scatter. (Read after several commits: the
    // last file's count reaches the probe one React commit after its scene appears.)
    const f = window.__islandStats!;
    expect([f.filesLoaded, f.filesTotal, f.filesFailed, f.texturesFailed]).toEqual([4, 4, 0, 0]);
    await act(async () => { await r.unmount(); });
    expect(window.__islandStats).toBeUndefined();
  });

  async function mountStandins(autoUpdate: boolean) {
    const search = '?stats=1&tier=high';
    setUrl(search);
    const r = await ReactThreeTestRenderer.create(client()(<><GrabGl /><IslandView search={search} /></>));
    await vi.waitFor(() => expect(named(r.scene, 'standin:metal')).toHaveLength(5));
    const gl = grabbed!;
    gl.shadowMap.enabled = true;
    gl.shadowMap.autoUpdate = autoUpdate;
    gl.shadowMap.needsUpdate = false;
    gl.info.render.triangles = 1000;
    gl.info.render.calls = 10;
    return r;
  }

  it('while the WebGL context is lost (forced level too) the frame clock and the samples stop; ctx counts move', async () => {
    const r = await mountStandins(false);
    await act(async () => { await r.advanceFrames(10, 0.1); });
    const before = window.__islandStats!;
    const stamp = frameClock().lastFrameAt;
    await act(async () => void grabbed!.domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
    await act(async () => { await r.advanceFrames(40, 0.016); });
    const lost = window.__islandStats!;
    expect([lost.contextLost, lost.contextRestored]).toEqual([1, 0]);
    expect(lost.level, 'a forced level stays').toBe(4);
    expect(lost.fps, 'no samples while lost').toBe(before.fps);
    expect(frameClock().lastFrameAt).toBe(stamp);
    await act(async () => void grabbed!.domElement.dispatchEvent(new Event('webglcontextrestored')));
    await act(async () => { await r.advanceFrames(10, 0.1); });
    expect(window.__islandStats!.contextRestored).toBe(1);
    expect(frameClock().lastFrameAt).toBeGreaterThan(stamp);
    await act(async () => { await r.unmount(); });
  });

  it('a room over island C pauses the readout like a hidden tab: no stamp, no sample, the pause is not a gap', async () => {
    let t = 1_000;
    vi.spyOn(performance, 'now').mockImplementation(() => t);
    const r = await mountStandins(false);
    const step = async (n: number, dt: number) => {
      for (let i = 0; i < n; i++) {
        t += dt * 1000;
        await act(async () => { await r.advanceFrames(1, dt); });
      }
    };
    await step(10, 0.1);
    const before = window.__islandStats!;
    const stamp = frameClock().lastFrameAt;
    let leave = () => {};
    await act(async () => { leave = enterRoom(); });
    // 60 s behind the room. The test renderer still draws (r3f's loop is stopped in a real canvas): no stamp, no sample.
    await step(30, 2);
    expect(frameClock().lastFrameAt).toBe(stamp);
    expect(window.__islandStats!.stalls, 'the 2 s frames behind the room are not stalls').toBe(before.stalls);
    await act(async () => leave());
    await step(10, 0.1);
    expect(frameClock().lastFrameAt).toBeGreaterThan(stamp);
    expect(frameClock().longestGapMs, 'the pause is not a gap').toBeLessThan(200);
    expect(window.__islandStats!.stalls).toBe(before.stalls);
    await act(async () => { await r.unmount(); });
  });

  it('frames over the sample cap are counted as stalls and kept out of the mean', async () => {
    const r = await mountStandins(false);
    const ms16 = Array(10).fill(0.016);
    // Two 1500 ms frames among 16 ms frames; the last one ends on a published reading.
    await act(async () => { await r.advanceFrames(32, [...ms16, 1.5, ...ms16, ...ms16, 1.5]); });
    const s = window.__islandStats!;
    expect(s.stalls).toBe(2);
    expect(s.maxFrameMs).toBe(1500);
    expect(s.frameMs).toBeCloseTo(16, 5);
    expect(s.tris).toBe(1000);
    expect(statsText(s).split('\n').at(-1)).toBe('stall  2  (max 1500 ms)');
    await act(async () => { await r.unmount(); });
  });

  it('with shadowMap.autoUpdate every frame is a shadow frame: tris and calls are n/a, not 0', async () => {
    const r = await mountStandins(true);
    await act(async () => { await r.advanceFrames(30, 0.1); });
    const s = window.__islandStats!;
    expect(s.tris).toBe(-1);
    expect(s.drawCalls).toBe(-1);
    const text = statsText(s);
    expect(text).toContain('tris   n/a (shadow auto)');
    expect(text).not.toMatch(/tris {3}0\b/);
    await act(async () => { await r.unmount(); });
  });

  it('the default page draws the stand-ins and no readout; standins=0 draws only the built files', async () => {
    setUrl('');
    const r = await ReactThreeTestRenderer.create(client()(<IslandView search="" />));
    await vi.waitFor(() => expect(named(r.scene, 'standin:metal')).toHaveLength(5));
    await act(async () => { await r.advanceFrames(10, 0.1); });
    expect(named(r.scene, 'standin:breeding')).toHaveLength(5);
    expect(named(r.scene, 'standin:metal')).toHaveLength(5);
    // No ground or scatter copies: the terrain and the plants are drawn once.
    expect(prefixed(r.scene, 'standin:ground')).toHaveLength(0);
    expect(prefixed(r.scene, 'standin:tuft-a')).toHaveLength(0);
    expect(window.__islandStats).toBeUndefined();
    await act(async () => { await r.unmount(); });
    setUrl('?standins=0');
    const only = await ReactThreeTestRenderer.create(client()(<IslandView search="?standins=0" />));
    await vi.waitFor(() => expect(named(only.scene, 'tuft-a')).toHaveLength(1));
    await act(async () => { await only.advanceFrames(10, 0.1); });
    expect(prefixed(only.scene, 'standin')).toHaveLength(0);
    expect(window.__islandStats).toBeUndefined();
  });

  it('every plot keeps its click volume and sign with the stand-ins on', async () => {
    const r = await ReactThreeTestRenderer.create(client()(<IslandCWorld manifest={MANIFEST} level={1} standins onReady={() => {}} />));
    await vi.waitFor(() => expect(named(r.scene, 'standin:metal')).toHaveLength(5));
    for (const id of Object.keys(LAYOUT.buildings)) {
      expect(named(r.scene, `hit-${id}`), id).toHaveLength(1);
      expect(named(r.scene, `sign-${id}`), id).toHaveLength(1);
    }
    for (const id of Object.keys(LAYOUT.habitats)) expect(named(r.scene, `sign-${id}`), id).toHaveLength(1);
    // The built plots draw their own file and no copy over it.
    expect(named(r.scene, 'standin-place-breeding')).toHaveLength(0);
    expect(named(r.scene, 'standin-place-metal')).toHaveLength(0);
  });

  it('stand-in copies share geometry, materials and instance buffers, and stand at their plot heights', async () => {
    const wrap = client();
    const onReady = vi.fn();
    const r = await ReactThreeTestRenderer.create(wrap(<IslandCWorld manifest={MANIFEST} level={1} standins onReady={onReady} />));
    await vi.waitFor(() => expect(named(r.scene, 'standin:metal')).toHaveLength(5));
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    // The originals once each, plus copies: 5 breeding, 5 metal (Cloud Hill has its own gate). The terrain, its river and the scatter are not copied.
    expect(named(r.scene, 'breeding')).toHaveLength(1);
    expect(named(r.scene, 'metal')).toHaveLength(1);
    expect(named(r.scene, 'ground')).toHaveLength(1);
    expect(named(r.scene, 'river')).toHaveLength(1);
    expect(named(r.scene, 'tuft-a')).toHaveLength(1);
    expect(named(r.scene, 'standin:breeding')).toHaveLength(5);
    expect(named(r.scene, 'standin:metal')).toHaveLength(5);
    expect(prefixed(r.scene, 'standin:ground')).toHaveLength(0);
    expect(prefixed(r.scene, 'standin:river')).toHaveLength(0);
    expect(prefixed(r.scene, 'standin:tuft-a')).toHaveLength(0);
    expect(prefixed(r.scene, 'standin-base')).toHaveLength(0);
    expect(prefixed(r.scene, 'standin-scatter')).toHaveLength(0);
    // No second download: one cached scene per file.
    expect(scenes.size).toBe(6);
    expect(new Set(gltfUrls).size).toBe(6);
    const src = (n: string) => named(r.scene, n)[0] as Mesh;
    for (const n of ['breeding', 'metal']) {
      for (const c of named(r.scene, `standin:${n}`) as Mesh[]) {
        expect(c.geometry, n).toBe(src(n).geometry);
        expect(c.material, n).toBe(src(n).material);
      }
    }
    // Places at their plot and its ground height, scaled by plot radius.
    const extractor = named(r.scene, 'standin-place-extractor')[0]!;
    expect(extractor.position.toArray()).toEqual([LAYOUT.buildings.extractor.x, LAYOUT.buildings.extractor.y, LAYOUT.buildings.extractor.z]);
    expect(extractor.scale.x).toBeCloseTo(2.2 / 3.0, 10);
    // A copy starts at its placement: the source scene's own plot position is not carried along.
    for (const id of ['quarry', 'halogen'] as const) {
      const copy = named(r.scene, `standin-place-${id}`)[0]!.children[0]!;
      expect(copy.position.toArray(), id).toEqual([0, 0, 0]);
    }
    const noble = named(r.scene, 'standin-place-noble')[0]!;
    expect(noble.position.toArray()).toEqual([LAYOUT.habitats.noble.x, LAYOUT.habitats.noble.y, LAYOUT.habitats.noble.z]);
    expect(named(r.scene, 'standin-place-workshop')[0]!.position.y).toBe(LAYOUT.buildings.workshop.y);
    expect(named(r.scene, 'standin-place-breeding')).toHaveLength(0);
    expect(named(r.scene, 'standin-place-metal')).toHaveLength(0);
    // The real scatter follows the level; the copies do not change.
    expect((src('tuft-a') as InstancedMesh).count).toBe(200);
    await act(async () => { await r.update(wrap(<IslandCWorld manifest={MANIFEST} level={4} standins onReady={onReady} />)); });
    expect((src('tuft-a') as InstancedMesh).count).toBe(500);
    expect(named(r.scene, 'standin:metal')).toHaveLength(5);
    expect(scenes.size).toBe(6);
  });
});
