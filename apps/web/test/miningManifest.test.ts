import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MINING_DIR, parseMiningManifest } from '../src/mining/manifest';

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
    expect(m?.files.iron).toEqual({ file: 'iron.glb', tris: 9000, bytes: 120_000, drawCalls: 5, yardTop: 0.025, crates: null, glows: [{ kind: 'lantern', x: -3.8, y: 1.6, z: 1.4 }] });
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
});
