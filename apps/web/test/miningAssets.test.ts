import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CAT_LANE } from '../src/mining/cat';
import { CAT_BONES, CAT_EXTRA } from '../src/mining/catRig';
import { CAT_SCALE } from '../src/mining/MiningCats';
import { MINING_LAYOUT } from '../src/mining/layout';
import { groundHeight } from '../src/mining/manifest';

/**
 * The shipped mining files (apps/web/public/assets/mining), written by art/blender/mining/build.py and pack.mjs:
 * the manifest's numbers, the budget of design 6.5, and the contract the game reads from a mine's file.
 */
const DIR = `${join(__dirname, '../public/assets/mining')}/`;

interface Entry {
  file: string; tris: number; bytes: number; drawCalls: number; yardTop: number; glows: { kind: string; x: number; y: number; z: number; when?: string }[]; crates?: { x: number; z: number };
  motions?: { node: string; kind: string; a: number[]; b: number[]; period: number }[]; states?: { node: string; when: string }[]; vapours?: { kind: string }[]; top?: number;
}
interface ScatterEntry { file: string; bytes: number; kinds: { name: string; count: number; tris: number }[]; clear: number; lowest: number }
interface TerrainEntry { file: string; tris: number; bytes: number; drawCalls: number; sites: Record<string, [number, number, number]>; river: { top: number; mouth: number }; heights: { x0: number; z0: number; step: number; nx: number; nz: number; y: number[] } }
const manifest = (): { version: number; files: Record<string, Entry>; terrain?: TerrainEntry; scatter?: ScatterEntry } => JSON.parse(readFileSync(`${DIR}manifest.json`, 'utf8'));

interface GltfNode { name?: string; translation?: [number, number, number] }
/** The JSON chunk of a .glb. */
function gltf(file: string): { nodes: GltfNode[]; materials: { name: string }[]; images?: unknown[]; extensionsUsed?: string[]; meshes: { primitives: { attributes: Record<string, number>; material: number }[] }[] } {
  const data = readFileSync(`${DIR}${file}`);
  return JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8'));
}

describe('shipped mining files', () => {
  it('the manifest lists Mỏ sắt, and every listed mine is a site of the layout with its file on disk', () => {
    const m = manifest();
    expect(m.version).toBe(1);
    expect(Object.keys(m.files).sort()).toEqual(Object.keys(MINING_LAYOUT.sites).sort());
    for (const [id, f] of Object.entries(m.files)) {
      expect(MINING_LAYOUT.sites[id], id).toBeDefined();
      expect(f.file).toBe(`${id}.glb`);
      expect(existsSync(`${DIR}${f.file}`), f.file).toBe(true);
      expect(statSync(`${DIR}${f.file}`).size, f.file).toBe(f.bytes);
    }
  });

  it('every mine is inside the budget: 20,000 triangles, 500 KB, 10 draw calls, a flat yard', () => {
    for (const [id, f] of Object.entries(manifest().files)) {
      expect(f.tris, id).toBeGreaterThan(0);
      expect(f.tris, id).toBeLessThanOrEqual(20_000);
      expect(f.bytes, id).toBeLessThanOrEqual(500_000);
      expect(f.drawCalls, id).toBeLessThanOrEqual(10);
      expect(f.yardTop, id).toBeLessThanOrEqual(0.1);
    }
  });

  it('the whole island is at most 120 draw calls without monsters: every mine file, the terrain and one per scatter kind', () => {
    const m = manifest();
    const mines = Object.values(m.files).reduce((n, f) => n + f.drawCalls, 0);
    expect(mines + m.terrain!.drawCalls + m.scatter!.kinds.length).toBeLessThanOrEqual(120);
  });

  it('every mine file holds only slot, lantern, fire and water materials, and every node its motions and states name', () => {
    for (const [id, f] of Object.entries(manifest().files)) {
      const G = gltf(f.file);
      for (const mat of G.materials) expect(mat.name, id).toMatch(/^(slot:[a-z-]+|glow:(lantern|fire)|water)$/);
      const names = new Set(G.nodes.map((n) => n.name));
      for (const { node } of [...(f.motions ?? []), ...(f.states ?? [])]) expect(names.has(node), `${id}: ${node}`).toBe(true);
    }
  });

  it('glows are lanterns or fires only; Mỏ sắt has one lantern per yard, both on the camera side', () => {
    const m = manifest();
    for (const f of Object.values(m.files)) for (const g of f.glows) expect(['lantern', 'fire']).toContain(g.kind);
    const g = m.files.iron!.glows;
    expect(g).toHaveLength(2);
    expect(g.filter((p) => p.x < 0)).toHaveLength(1);
    expect(g.filter((p) => p.x > 0)).toHaveLength(1);
    for (const p of g) expect(p.z).toBeGreaterThan(0);
  });

  it('Mỏ sắt names a crate point on its own ground, in front of the standing monsters and behind the sign', () => {
    const c = manifest().files.iron!.crates!;
    expect(c).toBeDefined();
    const site = MINING_LAYOUT.sites.iron!;
    // The stack is 1.3 wide and 0.7 deep around the point (Sites.tsx).
    expect(Math.hypot(Math.abs(c.x) + 0.65, c.z + 0.35)).toBeLessThan(site.r);
    for (const y of Object.values(site.yards)) expect(c.z - 0.35, 'in front of the standing areas').toBeGreaterThan(y.z + 0.9);
  });

  it('the terrain is inside its budget (40,000 triangles, 1.5 MB) and flat at every site, at the height the layout gives', () => {
    const t = manifest().terrain!;
    expect(t).toBeDefined();
    expect(statSync(`${DIR}${t.file}`).size).toBe(t.bytes);
    expect(t.tris).toBeGreaterThan(10_000);
    expect(t.tris).toBeLessThanOrEqual(40_000);
    expect(t.bytes).toBeLessThanOrEqual(1_500_000);
    expect(t.drawCalls).toBeLessThanOrEqual(8);
    // Where the terrain was built for each site (x, z) and the height the pack measured there on the exported file:
    // a site moved in the layout without a terrain rebuild fails here.
    expect(Object.keys(t.sites).sort()).toEqual(Object.keys(MINING_LAYOUT.sites).sort());
    for (const [id, [x, y, z]] of Object.entries(t.sites)) {
      const s = MINING_LAYOUT.sites[id]!;
      expect(x, id).toBeCloseTo(s.x, 3);
      expect(z, id).toBeCloseTo(s.z, 3);
      expect(Math.abs(y - s.y), id).toBeLessThanOrEqual(0.02);
    }
    // The coarse height grid the camera uses: it covers the island and agrees with the site heights.
    const at = groundHeight(t.heights);
    for (const [id, s] of Object.entries(MINING_LAYOUT.sites)) expect(at(s.x, s.z), id).toBeCloseTo(s.y, 1);
    expect(t.heights.x0).toBeLessThanOrEqual(-MINING_LAYOUT.island.rx);
    expect(t.heights.x0 + (t.heights.nx - 1) * t.heights.step).toBeGreaterThanOrEqual(MINING_LAYOUT.island.rx);
  });

  it('plants and stones: at most 14 kinds, none on a site, none under water; the whole island stays inside 300,000 triangles and 8 MB', () => {
    const m = manifest();
    const s = m.scatter!;
    expect(s).toBeDefined();
    expect(statSync(`${DIR}${s.file}`).size).toBe(s.bytes);
    expect(s.kinds.length).toBeGreaterThanOrEqual(6);
    expect(s.kinds.length).toBeLessThanOrEqual(14);
    for (const k of s.kinds) expect(k.count, k.name).toBeGreaterThanOrEqual(2);
    expect(s.kinds.reduce((n, k) => n + k.count, 0)).toBeGreaterThan(1000);
    // Measured by the pack on the exported file: the nearest instance to a site edge (negative: inside a site)
    // and the lowest instance (the sea is at -1.25).
    expect(s.clear).toBeGreaterThanOrEqual(0);
    expect(s.lowest).toBeGreaterThan(-1.0);
    const drawn = s.kinds.reduce((n, k) => n + k.count * k.tris, 0) + m.terrain!.tris + Object.values(m.files).reduce((n, f) => n + f.tris, 0);
    expect(drawn).toBeLessThanOrEqual(300_000);
    const bytes = s.bytes + m.terrain!.bytes + Object.values(m.files).reduce((n, f) => n + f.bytes, 0);
    expect(bytes).toBeLessThanOrEqual(8_000_000);
  });

  it('the river runs from the high ground at the volcano down into the sea; a timber pier and bridges come with the ground', () => {
    const t = manifest().terrain!;
    // Measured by the pack on the exported river surface: its highest and lowest point.
    expect(t.river.top).toBeGreaterThan(MINING_LAYOUT.sites.volcano!.y - 1.5);
    expect(t.river.mouth).toBeLessThanOrEqual(-1.2);
    expect(t.river.top).toBeGreaterThan(t.river.mouth + 3);
    const G = gltf('terrain.glb');
    for (const name of ['terrain', 'river', 'pier']) expect(G.nodes.find((n) => n.name === name), name).toBeDefined();
    for (const mat of G.materials) expect(mat.name).toMatch(/^(look:terrain|water|slot:(timber|rock)|glow:lantern)$/);
  });

  it('each bridge is built from parts: planks on an arched deck, rail posts along it, piles in the river, stone footings', () => {
    // Counted and measured by the recipe where it builds them (it refuses a deck end that hangs or a deck under water).
    const bridges = (manifest().terrain as unknown as { bridges: Record<string, number> }).bridges;
    expect(bridges).toBeDefined();
    const count = 2;                             // one per river crossing
    expect(bridges.count).toBe(count);
    expect(bridges.planks).toBeGreaterThanOrEqual(15 * count);
    expect(bridges.posts).toBeGreaterThanOrEqual(8 * count);
    expect(bridges.piles).toBeGreaterThanOrEqual(2 * count);
    expect(bridges.footings).toBe(2 * count);
    // The deck rises in the middle, meets the ground at both ends, and clears the water.
    expect(bridges.rise).toBeGreaterThanOrEqual(0.15);
    expect(bridges.endGap).toBeLessThanOrEqual(0.12);
    expect(bridges.overWater).toBeGreaterThanOrEqual(0.3);
    expect(manifest().terrain!.tris).toBeLessThanOrEqual(40_000);
  });

  it('a walking route comes with the ground: from the pier along the path, over a bridge, to the rim of Mỏ sắt', () => {
    const walk = (manifest().terrain as unknown as { walk: { points: [number, number, number][]; offPath: number; onDeck: number; decks: number } }).walk;
    expect(walk).toBeDefined();
    expect(walk.points.length).toBeGreaterThanOrEqual(60);
    const [first, last] = [walk.points[0]!, walk.points.at(-1)!];
    const pier = MINING_LAYOUT.pier;
    const iron = MINING_LAYOUT.sites.iron!;
    // Starts on the beach just inland of the pier's deck, ends outside the mine's disc (the yard is the monsters').
    expect(Math.hypot(first[0] - pier.x, first[2] - pier.z)).toBeLessThan(4);
    const gap = Math.hypot(last[0] - iron.x, last[2] - iron.z) - iron.r;
    expect(gap).toBeGreaterThan(0.5);
    expect(gap).toBeLessThan(2.5);
    // Measured by the recipe: the route keeps to the path's middle, and to the middle of the bridge deck it crosses.
    expect(walk.offPath).toBeLessThanOrEqual(1.0);
    expect(walk.decks).toBe(1);
    expect(walk.onDeck).toBeLessThanOrEqual(0.45);
    // No step in the route is longer than half a unit, and none jumps in height.
    for (let i = 1; i < walk.points.length; i += 1) {
      const [a, b] = [walk.points[i - 1]!, walk.points[i]!];
      expect(Math.hypot(b[0] - a[0], b[2] - a[2]), `step ${i}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(b[1] - a[1]), `rise at ${i}`).toBeLessThanOrEqual(0.3);
    }
  });

  it.each(['engineer', 'thief', 'gentleman', 'miner'])('the %s cat is one skin over the cats\' skeleton: every bone the game bends is a joint of it, hung on the right parent', (kind) => {
    const name = `cat-${kind}.glb`;
    const G = gltf(name) as unknown as {
      nodes: { name: string; children?: number[]; skin?: number; mesh?: number }[];
      skins?: { joints: number[] }[];
      meshes: { primitives: { attributes: Record<string, number> }[] }[];
      materials?: unknown[];
      animations?: unknown[];
    };
    expect(G.skins).toHaveLength(1);
    expect(G.meshes).toHaveLength(1);
    expect(G.animations ?? []).toHaveLength(0);                 // the game moves it; nothing is stored
    const joints = G.skins![0]!.joints.map((i) => G.nodes[i]!.name);
    for (const bone of CAT_BONES) expect(joints, bone).toContain(bone);
    // Besides them a file may hold the extra bones, and nothing else. The gentleman has all three: a cape in three parts and its card.
    const extra = joints.filter((j) => !CAT_BONES.includes(j));
    expect(extra.filter((j) => !(CAT_EXTRA as readonly string[]).includes(j))).toEqual([]);
    if (kind === 'gentleman') expect([...extra].sort()).toEqual([...CAT_EXTRA].sort());
    const parentOf = (bone: string) => G.nodes.find((n) => n.children?.some((i) => G.nodes[i]!.name === bone))?.name;
    expect(parentOf('hips')).toBe('cat');
    for (const [child, parent] of [['chest', 'hips'], ['head', 'chest'], ['cape', 'chest'], ['earL', 'head'], ['tail1', 'hips'], ['tail3', 'tail2'],
      ['armL1', 'chest'], ['armR2', 'armR1'], ['legL1', 'hips'], ['legR2', 'legR1'], ['footR', 'legR2']] as const) expect(parentOf(child), child).toBe(parent);
    if (kind === 'gentleman') for (const [child, parent] of [['cape2', 'cape'], ['cape3', 'cape2'], ['card', 'armR2']] as const) expect(parentOf(child), child).toBe(parent);
    // Every piece of the skin and the costume is bound to the bones.
    expect(G.nodes.filter((n) => n.skin !== undefined)).toHaveLength(1);
    for (const p of G.meshes[0]!.primitives) {
      expect(p.attributes.JOINTS_0).toBeDefined();
      expect(p.attributes.WEIGHTS_0).toBeDefined();
    }
    expect(G.materials!.length).toBeLessThanOrEqual(8);          // each is a draw call, for every cat on the island
    expect(statSync(`${DIR}${name}`).size).toBeLessThan(450_000);
  });

  it('the gentleman\'s playing card is drawn apart from the cat: a piece of its own with a picture of its own, front and back', () => {
    const G = gltf('cat-gentleman.glb') as unknown as {
      accessors: { count: number }[]; images: unknown[];
      materials: { name: string; extensions?: Record<string, unknown>; pbrMetallicRoughness: { baseColorTexture: { index: number } } }[];
      meshes: { primitives: { material: number; indices: number }[] }[];
    };
    const prims = G.meshes[0]!.primitives.map((p) => ({ mat: G.materials[p.material]!, tris: G.accessors[p.indices]!.count / 3 }));
    expect(prims.map((p) => p.mat.name).sort()).toEqual(['card', 'cat']);
    expect(G.images).toHaveLength(2);
    expect(new Set(prims.map((p) => p.mat.pbrMetallicRoughness.baseColorTexture.index)).size).toBe(2);
    for (const p of prims) expect(p.mat.extensions, p.mat.name).toHaveProperty('KHR_materials_unlit');
    expect(prims.find((p) => p.mat.name === 'card')!.tris).toBeLessThanOrEqual(200);
  });

  it.each(['engineer', 'thief'])('the %s cat, with all it wears and carries, fits between a bridge\'s rails on its lane', (kind) => {
    const G = gltf(`cat-${kind}.glb`) as unknown as { accessors: { min?: number[]; max?: number[] }[]; meshes: { primitives: { attributes: Record<string, number> }[] }[] };
    // The widest point to either side of the cat's middle, at rest, in the model's units (the skeleton sits at the file's origin).
    const reach = Math.max(...G.meshes[0]!.primitives.flatMap((p) => {
      const a = G.accessors[p.attributes.POSITION!]!;
      return [Math.abs(a.min![0]!), Math.abs(a.max![0]!)];
    }));
    const DECK_HALF = 0.75;          // art/blender/mining/terrain.py: BRIDGE_WIDE = 1.5, the rails stand on its edges
    const SWAY = 0.04;               // the hips' shift over the standing foot, on the island
    expect(reach * CAT_SCALE + CAT_LANE + SWAY).toBeLessThanOrEqual(DECK_HALF - 0.03);
  });

  it('the old four-legged sample cat is gone', () => {
    expect(existsSync(`${DIR}cat.glb`)).toBe(false);
  });

  it('the land is dressed: lanterns, signposts and fences along the paths, cargo and a boat at the pier, stumps and logs at the woods', () => {
    // Counted by the recipe where it places them; every one keeps off the sites (the recipe refuses otherwise).
    const props = (manifest().terrain as unknown as { props: Record<string, number> }).props;
    expect(props).toBeDefined();
    expect(props.lanterns).toBeGreaterThanOrEqual(8);
    expect(props.signposts).toBeGreaterThanOrEqual(3);
    expect(props.fences).toBeGreaterThanOrEqual(20);
    expect(props.crates).toBeGreaterThanOrEqual(3);
    expect(props.barrels).toBeGreaterThanOrEqual(2);
    expect(props.boats).toBe(1);
    expect(props.stumps).toBeGreaterThanOrEqual(8);
    expect(props.logs).toBeGreaterThanOrEqual(4);
    expect(props.clear, 'nearest prop to a site edge').toBeGreaterThanOrEqual(0.4);
    // The boat's inside floor is above the sea plane (-1.25): the sea is not drawn inside the hull.
    expect(props.boatFloor).toBeGreaterThan(-1.25);
    expect(props.boatFloor).toBeLessThan(-1.1);
  });

  it('paths have edging stones and the river has reeds and stones; ground and plants leave room for the mines to come', () => {
    const m = manifest();
    const placed = (m.scatter as unknown as { placed: Record<string, number> }).placed;
    expect(placed).toBeDefined();
    expect(placed.edging).toBeGreaterThanOrEqual(400);
    expect(placed.reeds).toBeGreaterThanOrEqual(150);
    expect(placed.riverStones).toBeGreaterThanOrEqual(20);
    // 8 mines of up to 15,000 triangles fit under the island's 300,000 beside the ground and the plants.
    const land = m.scatter!.kinds.reduce((n, k) => n + k.count * k.tris, 0) + m.terrain!.tris;
    expect(land).toBeLessThanOrEqual(180_000);
  });

  it('terrain.glb: compressed, no images, the ground mesh carries the tint and the weights of its ground kinds', () => {
    const G = gltf('terrain.glb');
    expect(G.extensionsUsed).toContain('EXT_meshopt_compression');
    expect(G.images ?? []).toHaveLength(0);
    const ground = G.meshes.flatMap((m) => m.primitives).find((p) => G.materials[p.material]!.name === 'look:terrain')!;
    expect(ground).toBeDefined();
    for (const a of ['POSITION', 'NORMAL', 'COLOR_0', 'TEXCOORD_1']) expect(ground.attributes[a], a).toBeDefined();
  });

  it('iron.glb: compressed, no images, slot and glow materials only, and the cart with the two ends of its run', () => {
    const G = gltf('iron.glb');
    expect(G.extensionsUsed).toContain('EXT_meshopt_compression');
    expect(G.images ?? []).toHaveLength(0);
    for (const mat of G.materials) expect(mat.name).toMatch(/^(slot:(rock|timber|brass|sandstone)|glow:(lantern|fire))$/);
    const node = (name: string) => G.nodes.find((n) => n.name === name);
    for (const name of ['iron', 'cart', 'cart-a', 'cart-b']) expect(node(name), name).toBeDefined();
    const a = node('cart-a')!.translation ?? [0, 0, 0];
    const b = node('cart-b')!.translation ?? [0, 0, 0];
    expect(b[0]).toBeCloseTo(a[0], 4);
    expect(b[1]).toBeCloseTo(a[1], 4);
    // The cart runs toward the camera (+z): a model exported with a flipped axis fails here.
    expect(b[2] - a[2]).toBeGreaterThan(2.5);
  });
});

describe('salt', () => {
  // Hồ muối: two blocks of evaporation pans; the right one dries to a white crust while the long trip is on.
  it('is a real model: a spinning wind pump, wet and dry pans for the long trip, lanterns and brine', () => {
    const f = manifest().files.salt!;
    expect(f).toBeDefined();
    expect(f.motions?.find((m) => m.node === 'rotor')?.kind).toBe('spin');
    expect(f.states?.find((s) => s.node === 'long-wet')?.when).toBe('!trip:long');
    expect(f.states?.find((s) => s.node === 'long-dry')?.when).toBe('trip:long');
    expect(f.glows.filter((g) => g.kind === 'lantern').length).toBeGreaterThanOrEqual(2);
    expect(gltf(f.file).materials.map((m) => m.name)).toContain('water');
  });
});

describe('sand', () => {
  it('moves sand one short repeat along the belt and keeps a low silhouette', () => {
    const f = manifest().files.sand!;
    expect(f).toBeDefined();
    const belt = f.motions?.find(m => m.node === 'belt-load');
    expect(belt?.kind).toBe('loop');
    expect(Math.hypot(...belt!.b.map((v, i) => v - belt!.a[i]!))).toBeLessThan(1);
    expect(f.states ?? []).toHaveLength(0);
    expect(f.top).toBeLessThan(2.2);
  });
});

describe('copper', () => {
  it('hangs two lamps and lights the occupied tunnel', () => {
    const f = manifest().files.copper!;
    expect(f).toBeDefined();
    expect(f.motions?.filter(m => m.kind === 'sway').map(m => m.node).sort()).toEqual(['lamp-deep', 'lamp-shallow']);
    expect(f.glows.filter(g => g.when === 'trip:deep').length).toBeGreaterThanOrEqual(3);
    expect(f.glows.filter(g => g.when === 'trip:shallow').length).toBeGreaterThanOrEqual(1);
    expect(f.top).toBeGreaterThan(3);
  });
});

describe('gold', () => {
  it('ships the gold works and their rule effects', () => {
    const f = manifest().files.gold!;
    expect(f).toBeDefined();
    expect(f.motions?.find(m => m.node === 'ripples')?.kind).toBe('loop');
    expect(gltf(f.file).materials.map(m => m.name)).toContain('water');
    expect(f.states ?? []).toHaveLength(0);
  });
});

describe('air', () => {
  it('ships the air works and their rule effects', () => {
    const f = manifest().files.air!;
    expect(f).toBeDefined();
    expect(f.top).toBeGreaterThan(6);
    expect(f.states).toContainEqual({node: 'frost', when: 'lab'});
    expect(f.vapours?.filter(v => v.kind === 'cold').length).toBeGreaterThanOrEqual(2);
    expect(f.vapours).toEqual(expect.arrayContaining([expect.objectContaining({kind: 'cold', when: 'lab'})]));
  });
});

describe('well', () => {
  it('ships the well works and their rule effects', () => {
    const f = manifest().files.well!;
    expect(f).toBeDefined();
    const swings = f.motions?.filter(m => m.kind === 'sway') ?? [];
    expect(swings).toHaveLength(3);
    expect(new Set(swings.map(m => m.period)).size).toBe(3);
    expect(f.states).toContainEqual({node: 'tanks', when: 'lab'});
    expect(f.top).toBeGreaterThan(3);
  });
});

describe('volcano', () => {
  it('ships the volcano works and their rule effects', () => {
    const f = manifest().files.volcano!;
    expect(f).toBeDefined();
    expect(f.top).toBeGreaterThan(7);
    expect(f.glows.filter(g => g.kind === 'fire').length).toBeGreaterThanOrEqual(3);
    expect(f.vapours?.filter(v => v.kind === 'hot').length).toBeGreaterThanOrEqual(2);
  });
});
