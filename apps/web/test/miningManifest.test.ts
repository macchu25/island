import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { groundHeight, MINING_DIR, parseMiningManifest } from '../src/mining/manifest';

const file = (over: Record<string, unknown> = {}) => ({ file: 'iron.glb', tris: 9000, bytes: 120_000, drawCalls: 5, yardTop: 0.025, glows: [{ kind: 'lantern', x: -3.8, y: 1.6, z: 1.4 }], ...over });

describe('the terrain entry of the mining manifest', () => {
  const terrain = { file: 'terrain.glb', tris: 28000, bytes: 500_000, drawCalls: 1, glows: [] };
  it('is read beside the mine files', () => {
    const m = parseMiningManifest({ version: 1, files: {}, terrain })!;
    expect(m.terrain).toMatchObject({ file: 'terrain.glb', tris: 28000, drawCalls: 1 });
    expect(m.files).toEqual({});
  });
  it('is null when missing or broken; the mine files stay', () => {
    for (const t of [undefined, null, 'terrain.glb', { file: 'terrain.txt' }, { tris: 5 }]) {
      expect(parseMiningManifest({ version: 1, files: {}, terrain: t })!.terrain, JSON.stringify(t)).toBeNull();
    }
  });
});

describe('the walking route of the terrain entry', () => {
  const terrain = { file: 'terrain.glb', tris: 1, bytes: 1, drawCalls: 1, glows: [] };
  it('is the list of points when every point is three numbers', () => {
    const points = [[0, 1, 2], [0, 1, 2.4]];
    expect(parseMiningManifest({ version: 1, files: {}, terrain: { ...terrain, walk: { points, offPath: 0.5 } } })!.terrain!.walk).toEqual(points);
  });
  it('is empty when missing or broken; the terrain entry stays', () => {
    for (const walk of [undefined, null, [], { points: 'x' }, { points: [[0, 1]] }, { points: [[0, 1, 'z']] }]) {
      const t = parseMiningManifest({ version: 1, files: {}, terrain: { ...terrain, walk } })!.terrain!;
      expect(t.file).toBe('terrain.glb');
      expect(t.walk).toEqual([]);
    }
  });
});

describe('the height grid of the terrain entry', () => {
  const terrain = { file: 'terrain.glb', tris: 1, bytes: 1, drawCalls: 1, glows: [] };
  const grid = { x0: -4, z0: -2, step: 2, nx: 3, nz: 2, y: [0, 1, 2, 3, 4, 5] };
  it('is read when its numbers fit together', () => {
    expect(parseMiningManifest({ version: 1, files: {}, terrain: { ...terrain, heights: grid } })!.terrain!.heights).toEqual(grid);
  });
  it('is null when missing or broken; the terrain entry stays', () => {
    for (const heights of [undefined, null, { ...grid, y: [0, 1] }, { ...grid, step: 0 }, { ...grid, y: [0, 1, 2, 3, 4, 'x'] }]) {
      const t = parseMiningManifest({ version: 1, files: {}, terrain: { ...terrain, heights } })!.terrain!;
      expect(t.file).toBe('terrain.glb');
      expect(t.heights, JSON.stringify(heights)).toBeNull();
    }
  });
  it('gives the ground height between its points, and 0 outside the grid, without a grid, and under the sea', () => {
    const at = groundHeight(grid);
    expect(at(-4, -2)).toBe(0);
    expect(at(0, 0)).toBe(5);
    expect(at(-3, -2)).toBeCloseTo(0.5, 6);
    expect(at(-2, -1)).toBeCloseTo(2.5, 6);
    expect(at(100, 0)).toBe(0);
    expect(groundHeight(null)(0, 0)).toBe(0);
    expect(groundHeight({ ...grid, y: [-2, -2, -2, -2, -2, -2] })(-3, -1)).toBe(0);
  });
});

describe('the scatter entry of the mining manifest', () => {
  const scatter = { file: 'scatter.glb', bytes: 200_000, kinds: [{ name: 'pine-a', count: 40, tris: 858 }, { name: 'tuft-a', count: 600, tris: 8 }] };
  it('is read with its kinds', () => {
    expect(parseMiningManifest({ version: 1, files: {}, scatter })!.scatter).toEqual(scatter);
  });
  it('is null when missing or broken; a broken kind is dropped', () => {
    for (const s of [undefined, null, 'scatter.glb', { file: 'scatter.txt', kinds: [] }, { file: 'scatter.glb' }]) {
      expect(parseMiningManifest({ version: 1, files: {}, scatter: s })!.scatter, JSON.stringify(s)).toBeNull();
    }
    const kinds = [{ name: 'pine-a', count: 40, tris: 858 }, { name: 5, count: 1, tris: 1 }, { name: 'x' }];
    expect(parseMiningManifest({ version: 1, files: {}, scatter: { file: 'scatter.glb', bytes: 1, kinds } })!.scatter!.kinds).toEqual([kinds[0]]);
  });
});

describe('the crate point of a mine file', () => {
  const entry = (extra: object) => ({ version: 1, files: { iron: { file: 'iron.glb', tris: 10, bytes: 10, drawCalls: 1, glows: [], yardTop: 0.02, ...extra } } });
  it('is read when it is two finite numbers', () => {
    expect(parseMiningManifest(entry({ crates: { x: 0, z: 4.2 } }))!.files.iron!.crates).toEqual({ x: 0, z: 4.2 });
  });
  it('is null when missing or broken; the entry itself stays', () => {
    for (const crates of [undefined, null, 'front', { x: 0 }, { x: 'a', z: 1 }, { x: 0, z: Infinity }]) {
      expect(parseMiningManifest(entry({ crates }))!.files.iron!.crates, JSON.stringify(crates)).toBeNull();
    }
  });
});

describe('mining manifest', () => {
  it('lives under /assets/mining', () => expect(MINING_DIR).toBe('/assets/mining'));

  it('keeps a mine of the layout with its numbers, glows and yard height', () => {
    const m = parseMiningManifest({ version: 1, files: { iron: file() } });
    expect(m?.files.iron).toEqual({
      file: 'iron.glb', tris: 9000, bytes: 120_000, drawCalls: 5, yardTop: 0.025, crates: null, glows: [{ kind: 'lantern', x: -3.8, y: 1.6, z: 1.4 }],
      motions: [], states: [], vapours: [], top: null,
    });
  });

  it('is null for another version, a missing files object or a body that is not an object', () => {
    expect(parseMiningManifest({ version: 2, files: { iron: file() } })).toBeNull();
    expect(parseMiningManifest({ version: 1 })).toBeNull();
    expect(parseMiningManifest('x')).toBeNull();
    expect(parseMiningManifest(null)).toBeNull();
  });

  it('drops an entry with a bad file name, and one whose key is not a site of the layout', () => {
    const m = parseMiningManifest({ version: 1, files: { iron: file({ file: '../x.glb' }), moon: file({ file: 'moon.glb' }), sand: file({ file: 'sand.glb' }) } });
    expect(Object.keys(m!.files)).toEqual(['sand']);
  });

  it('drops glow points of a kind the game does not draw, and reads a missing yard height as 0', () => {
    const m = parseMiningManifest({ version: 1, files: { iron: file({ yardTop: undefined, glows: [{ kind: 'sparkle', x: 0, y: 1, z: 0 }, { kind: 'fire', x: 0, y: 1, z: 0 }] }) } });
    expect(m!.files.iron!.glows).toEqual([{ kind: 'fire', x: 0, y: 1, z: 0 }]);
    expect(m!.files.iron!.yardTop).toBe(0);
  });

  it('the shipped manifest parses and keeps every mine it lists', () => {
    const path = join(__dirname, '../public/assets/mining/manifest.json');
    expect(existsSync(path)).toBe(true);
    const raw = JSON.parse(readFileSync(path, 'utf8')) as { files: Record<string, unknown> };
    expect(Object.keys(parseMiningManifest(raw)!.files)).toEqual(Object.keys(raw.files));
  });

  it('the shipped Mỏ sắt entry, written before mines carried their moving parts, reads as none of them', () => {
    const raw = JSON.parse(readFileSync(join(__dirname, '../public/assets/mining/manifest.json'), 'utf8')) as unknown;
    expect(parseMiningManifest(raw)!.files.iron).toMatchObject({ motions: [], states: [], vapours: [], top: null });
  });

});

describe('the moving parts, state parts and vapours of a mine file', () => {
  const motion = (over: Record<string, unknown> = {}) => ({ node: 'rotor', kind: 'spin', a: [0, 1, 0], b: [0, 2, 0], period: 7, ...over });
  const parse = (over: Record<string, unknown>) => parseMiningManifest({ version: 1, files: { salt: file({ file: 'salt.glb', ...over }) } })!.files.salt!;

  it('keeps a valid motion and drops a broken one beside it', () => {
    expect(parse({ motions: [motion(), motion({ kind: 'wobble' })] }).motions).toEqual([motion()]);
  });

  it('drops a motion with a period out of 0.5 to 120 s, ends closer than 0.01, a missing node or a number that is not finite', () => {
    for (const bad of [{ period: 0 }, { period: 0.4 }, { period: 121 }, { b: [0, 1.005, 0] }, { node: '' }, { node: 5 }, { a: [0, 1] }, { a: [0, Infinity, 0] }, { phase: 'x' }, { phase: 1.1 }, { phase: -0.1 }]) {
      expect(parse({ motions: [motion(bad)] }).motions, JSON.stringify(bad)).toEqual([]);
    }
  });

  it('drops duplicate ownership of a moving node and limits the number and size of vapours', () => {
    const v = { kind: 'cold', x: 0, y: 1, z: 2, r: 0.5, h: 1.6 };
    const f = parse({ motions: [motion(), motion()], states: [{ node: 'rotor', when: 'lab' }], vapours: Array(70).fill(v) });
    expect(f.motions).toHaveLength(1);
    expect(f.states).toEqual([]);
    expect(f.vapours).toHaveLength(64);
    expect(parse({ vapours: [{ ...v, r: 7 }, { ...v, h: 13 }] }).vapours).toEqual([]);
  });

  it('a sway needs its angle, at most 0.6 radians; the other kinds keep none', () => {
    expect(parse({ motions: [motion({ kind: 'sway' })] }).motions).toEqual([]);
    expect(parse({ motions: [motion({ kind: 'sway', angle: 0.7 })] }).motions).toEqual([]);
    expect(parse({ motions: [motion({ kind: 'sway', angle: 0.22, phase: 0.5 })] }).motions).toEqual([motion({ kind: 'sway', angle: 0.22, phase: 0.5 })]);
    expect(parse({ motions: [motion({ kind: 'slide', shadow: true })] }).motions).toEqual([motion({ kind: 'slide', shadow: true })]);
  });

  it('a `when` is `lab`, `trip` or `trip:<option>`, with an optional leading `!`; anything else drops the entry', () => {
    const states = (when: unknown) => parse({ states: [{ node: 'dry', when }] }).states;
    for (const ok of ['trip:long', '!lab', 'trip', '!trip:deep', 'lab']) expect(states(ok), ok).toEqual([{ node: 'dry', when: ok }]);
    for (const bad of ['lab:x', '', '!!lab', 'trip:', 'Trip', undefined, 3]) expect(states(bad), String(bad)).toEqual([]);
    const glows = parse({ glows: [{ kind: 'lantern', x: 0, y: 1, z: 0, when: 'trip:deep' }, { kind: 'lantern', x: 1, y: 1, z: 0, when: 'deep' }] }).glows;
    expect(glows).toEqual([{ kind: 'lantern', x: 0, y: 1, z: 0, when: 'trip:deep' }]);
  });

  it('keeps vapours of kind cold or hot with a positive size, and the top when it is a finite number', () => {
    const v = { kind: 'cold', x: 0, y: 0.5, z: -1, r: 0.5, h: 1.6 };
    const f = parse({ vapours: [v, { ...v, kind: 'smoke' }, { ...v, r: 0 }, { ...v, h: -1 }, { ...v, when: 'lab' }, { ...v, when: 'labs' }], top: 6.4 });
    expect(f.vapours).toEqual([v, { ...v, when: 'lab' }]);
    expect(f.top).toBe(6.4);
    expect(parse({ top: 'high' }).top).toBeNull();
  });
});

describe('the demo mine, built by build.py and checked by pack.mjs (test/fixtures/mine-demo-manifest.json)', () => {
  const raw = JSON.parse(readFileSync(join(__dirname, 'fixtures/mine-demo-manifest.json'), 'utf8')) as {
    files: { _demo: { motions: unknown[]; states: unknown[]; vapours: unknown[]; glows: unknown[]; top: number } };
  };
  // `_demo` is not a site of the layout: the test reads its entry as if it were the well's.
  const demo = parseMiningManifest({ version: 1, files: { well: raw.files._demo } })!.files.well!;

  it('keeps every motion, state part, vapour and glow the pack wrote', () => {
    expect(demo.motions).toHaveLength(raw.files._demo.motions.length);
    expect(demo.states).toHaveLength(raw.files._demo.states.length);
    expect(demo.vapours).toHaveLength(raw.files._demo.vapours.length);
    expect(demo.glows).toHaveLength(raw.files._demo.glows.length);
    expect(demo.motions.map((m) => m.kind).sort()).toEqual(['loop', 'slide', 'spin', 'sway']);
    expect(demo.states).toHaveLength(2);
    expect(demo.vapours).toHaveLength(1);
    expect(demo.top).toBe(raw.files._demo.top);
  });

  it('holds three.js axes: the sled slides toward the camera (+z), the rotor turns about the up axis', () => {
    const sled = demo.motions.find((m) => m.kind === 'slide')!;
    expect(sled.b[2] - sled.a[2]).toBeGreaterThan(1);
    const rotor = demo.motions.find((m) => m.kind === 'spin')!;
    expect(rotor.b[1] - rotor.a[1]).toBeGreaterThan(0.5);
    expect(rotor.b[0]).toBeCloseTo(rotor.a[0], 4);
    expect(rotor.b[2]).toBeCloseTo(rotor.a[2], 4);
  });
});
