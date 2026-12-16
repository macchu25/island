import { loadCatalog } from '@chemimon/content';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, type ReactNode } from 'react';
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Texture,
  TextureLoader,
  type Object3D,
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
  // The terrain: ground, the river and falls materials (round 5's names), the pond's exported water.
  terrain: () => group(mesh('ground', 'look:terrain'), mesh('river', 'water_river'), mesh('falls', 'water_falls'), mesh('pond', 'water')),
  breeding: () => group(mesh('breeding', 'slot:sandstone')),
  metal: () => group(mesh('metal', 'slot:stone-slabs')),
  scatter: () => group(),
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

import { ShaderLib } from 'three';
import { IslandCWorld } from '../src/island/c/IslandCScene';
import {
  FLOW_LOOK,
  FLOW_MAX_DT,
  FLOW_PERIOD,
  FLOW_SPEED,
  flowKind,
  flowSeconds,
  flowShift,
  makeFlowMaterial,
  parseWater,
  patchFlowShader,
} from '../src/island/c/flow';
import { parseIslandCManifest, type IslandCManifest } from '../src/island/c/manifest';
import { Looks, prepare } from '../src/island/c/Modules';
import type { MaterialLibrary } from '../src/island/c/materials';
import { dropLibraryNow } from '../src/island/c/sharedLibrary';
import { WATER } from '../src/island/c/look';
import { enterRoom } from '../src/ui/roomPresence';

const MANIFEST_TEXT = readFileSync(join(__dirname, 'fixtures/island-c-manifest-v2.json'), 'utf8');
const NAMES = { river: 'water_river', falls: 'water_falls' };
function manifestWith(water: unknown): IslandCManifest {
  const body = JSON.parse(MANIFEST_TEXT);
  if (water !== undefined) body.terrain.water = water;
  return parseIslandCManifest(body)!;
}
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
const shaderOf = () => ({ uniforms: {} as Record<string, { value: unknown }>, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader });
const noLibrary = { apply() {} } as unknown as MaterialLibrary;

describe('terrain.water in the manifest', () => {
  it('reads both names; anything else is null', () => {
    expect(manifestWith(NAMES).terrain.water).toEqual(NAMES);
    expect(manifestWith(undefined).terrain.water).toBeNull();
    for (const bad of [null, 'water', [], { river: 'a' }, { river: 'a', falls: '' }, { river: 3, falls: 'b' }]) expect(parseWater(bad), JSON.stringify(bad)).toBeNull();
  });

  it('a material is river or falls by name; the river wins when the two names are the same', () => {
    expect(flowKind(NAMES, 'water_river')).toBe('river');
    expect(flowKind(NAMES, 'water_falls')).toBe('falls');
    expect(flowKind(NAMES, 'water')).toBeNull();
    expect(flowKind(null, 'water_river')).toBeNull();
    expect(flowKind({ river: 'w', falls: 'w' }, 'w')).toBe('river');
  });
});

describe('the flow over time', () => {
  it('moves 0.6 a second on the river and 3 down the falls, the second layer at 0.7 of that', () => {
    expect(FLOW_SPEED).toEqual({ river: 0.6, falls: 3 });
    expect(flowShift('river', 10)).toEqual([6, expect.closeTo(4.2, 9)]);
    expect(flowShift('falls', 2)[0]).toBeCloseTo(6, 9);
  });

  it('wraps every FLOW_PERIOD units, so the shift stays small however long the scene runs', () => {
    const [a] = flowShift('falls', 1e6);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(FLOW_PERIOD);
    expect(flowShift('river', FLOW_PERIOD / 0.6)[0]).toBeCloseTo(0, 6);
  });

  it('stands still while still, and a long frame moves it by FLOW_MAX_DT at most', () => {
    expect(flowSeconds(5, 0.5, true)).toBe(5);
    expect(flowSeconds(5, 0.016, false)).toBeCloseTo(5.016, 9);
    expect(flowSeconds(5, 3, false)).toBeCloseTo(5 + FLOW_MAX_DT, 9);
    expect(flowSeconds(5, -1, false)).toBe(5);
  });
});

describe('the moving water material', () => {
  it('patches three standard shader: its own uv varying, the shift uniform, the pattern after the vertex colours', () => {
    for (const kind of ['river', 'falls'] as const) {
      const s = shaderOf();
      const shift = { value: [1, 2] as [number, number] };
      patchFlowShader(s, kind, shift);
      expect(s.uniforms.uFlowShift).toBe(shift);
      expect(s.vertexShader).toContain('vFlowUv = uv;');
      expect(s.vertexShader.indexOf('vFlowUv = uv;')).toBeGreaterThan(s.vertexShader.indexOf('#include <uv_vertex>'));
      expect(s.fragmentShader.indexOf('uniform vec2 uFlowShift;')).toBeLessThan(s.fragmentShader.indexOf('void main'));
      const at = s.fragmentShader.indexOf('flowNoise(vec2(vFlowUv.x');
      expect(at).toBeGreaterThan(s.fragmentShader.indexOf('#include <color_fragment>'));
      // Only the colour moves: no normal or roughness changes (matte, no glints).
      expect(s.fragmentShader.slice(at)).not.toMatch(/normal\s*[+*-]?=|roughnessFactor\s*[+*-]?=/);
    }
  });

  it('water with u outside 0..1 keeps its exported colour: the tint and the foam are both gated', () => {
    for (const kind of ['river', 'falls'] as const) {
      const s = shaderOf();
      patchFlowShader(s, kind, { value: [0, 0] });
      const block = s.fragmentShader.slice(s.fragmentShader.indexOf('float flowOn'));
      expect(block).toMatch(/float foam = flowOn \*/);
      if (kind === 'river') expect(block).toContain('diffuseColor.rgb *= 1.0 + flowOn *');
    }
  });

  it('throws when three no longer has an anchor', () => {
    const s = shaderOf();
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '');
    expect(() => patchFlowShader(s, 'river', { value: [0, 0] })).toThrow(/color_fragment/);
  });

  it('is a matte copy with its own program key; the exported material is untouched', () => {
    const orig = new MeshStandardMaterial({ name: 'water_river', roughness: 0.1, metalness: 0.3 });
    const m = makeFlowMaterial(orig, 'river', { value: [0, 0] });
    expect(m).not.toBe(orig);
    expect(m.roughness).toBe(FLOW_LOOK.minRoughness);
    expect(m.metalness).toBe(0);
    expect(m.envMapIntensity).toBe(FLOW_LOOK.envMapIntensity);
    expect(m.userData.flow).toBe('river');
    expect(m.customProgramCacheKey()).not.toBe(makeFlowMaterial(orig, 'falls', { value: [0, 0] }).customProgramCacheKey());
    expect(orig.roughness).toBe(0.1);
    expect(orig.onBeforeCompile.toString()).not.toContain('patchFlowShader');
  });
});

describe('Looks with and without terrain.water', () => {
  it('with the names: river and falls move, cast no shadow and share one uniform per kind; the pond keeps its look', () => {
    const looks = new Looks(NAMES);
    const riverB = mesh('river_b', 'water_river');      // a second exported material of the same name
    const riverA = mesh('river', 'water_river');
    const root = prepare(group(riverA, riverB, new Mesh(tri(), riverA.material).copy(riverA), mesh('falls', 'water_falls'), mesh('pond', 'water')), noLibrary, looks, true);
    root.children[2]!.name = 'river_same';
    const by = (n: string) => root.getObjectByName(n) as Mesh;
    const river = by('river').material as MeshStandardMaterial;
    expect(river.userData.flow).toBe('river');
    expect(by('river_same').material).toBe(river);      // one moving copy per exported material
    const uniformOf = (m: MeshStandardMaterial) => {
      const sh = shaderOf();
      m.onBeforeCompile(sh as never, undefined as never);
      return sh.uniforms.uFlowShift;
    };
    expect(uniformOf(by('river_b').material as MeshStandardMaterial)).toBe(uniformOf(river));
    expect((by('falls').material as MeshStandardMaterial).userData.flow).toBe('falls');
    for (const n of ['river', 'falls', 'pond']) expect(by(n).castShadow, n).toBe(false);
    const pond = by('pond').material as MeshStandardMaterial;
    expect(pond.userData.flow).toBeUndefined();
    expect(pond.envMapIntensity).toBe(WATER.envMapIntensity);
    looks.advance(0.05, false);
    looks.advance(0.05, false);
    expect(looks.shiftOf('river')[0]).toBeCloseTo(0.06, 9);
    expect(looks.shiftOf('falls')[0]).toBeCloseTo(0.3, 9);
    looks.advance(0.05, true);
    expect(looks.shiftOf('river')[0]).toBeCloseTo(0.06, 9);
  });

  it('one shared material (river and falls both "water"): the river and the pond (u = 2) are one matte material', () => {
    const looks = new Looks({ river: 'water', falls: 'water' });
    const exported = new MeshStandardMaterial({ name: 'water', roughness: 0.1 });
    const river = new Mesh(tri(), exported);
    river.name = 'river';
    const pond = new Mesh(tri(), exported);
    pond.name = 'pond';
    prepare(group(river, pond), noLibrary, looks, true);
    const m = river.material as MeshStandardMaterial;
    expect(pond.material).toBe(m);
    expect(m.userData.flow).toBe('river');
    expect(m.roughness).toBe(FLOW_LOOK.minRoughness);
    expect(m.envMapIntensity).toBe(FLOW_LOOK.envMapIntensity);
    expect(river.castShadow || pond.castShadow).toBe(false);
  });

  it('without the names: every material as before (the same exported material, no shader patch)', () => {
    const looks = new Looks();
    const orig = new MeshStandardMaterial({ name: 'water_river' });
    expect(looks.get(orig)).toBe(orig);
    const water = looks.get(new MeshStandardMaterial({ name: 'water' })) as MeshStandardMaterial;
    expect(water.userData.flow).toBeUndefined();
    expect(water.customProgramCacheKey()).toBe(new MeshStandardMaterial().customProgramCacheKey());
    looks.advance(1, false);
    expect(looks.shiftOf('river')).toEqual([0, 0]);
  });
});

describe('on the island', () => {
  type Root = Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>['scene'];
  const riverOf = (root: Root) =>
    (root.findAll((n) => (n.instance as Object3D).name === 'river')[0]?.instance as Mesh | undefined)?.material as MeshStandardMaterial | undefined;
  const shift = (m: MeshStandardMaterial) => {
    const s = shaderOf();
    m.onBeforeCompile(s as never, undefined as never);
    return (s.uniforms.uFlowShift as { value: [number, number] }).value[0];
  };

  it('the river moves frame by frame', async () => {
    const r = await ReactThreeTestRenderer.create(<IslandCWorld manifest={manifestWith(NAMES)} level={4} onReady={() => {}} />);
    await vi.waitFor(() => expect(riverOf(r.scene)?.userData.flow).toBe('river'));
    const m = riverOf(r.scene)!;
    const before = shift(m);
    await act(async () => { await r.advanceFrames(3, 0.05); });
    expect(shift(m)).toBeGreaterThan(before);
    await r.unmount();
  });

  it('without terrain.water the river material is the exported one', async () => {
    const r = await ReactThreeTestRenderer.create(<IslandCWorld manifest={manifestWith(undefined)} level={4} onReady={() => {}} />);
    await vi.waitFor(() => expect(riverOf(r.scene)).toBeDefined());
    expect(riverOf(r.scene)!.userData.flow).toBeUndefined();
    await r.unmount();
  });

  it('it stands still behind a room and with reduced motion', async () => {
    for (const mode of ['room', 'reduced'] as const) {
      scenes.clear();
      reduced(mode === 'reduced');
      const leave = mode === 'room' ? enterRoom() : () => {};
      const r = await ReactThreeTestRenderer.create(<IslandCWorld manifest={manifestWith(NAMES)} level={4} onReady={() => {}} />);
      await vi.waitFor(() => expect(riverOf(r.scene)?.userData.flow).toBe('river'));
      const m = riverOf(r.scene)!;
      const before = shift(m);
      await act(async () => { await r.advanceFrames(4, 0.05); });
      expect(shift(m), mode).toBe(before);
      leave();
      await r.unmount();
    }
  });
});
