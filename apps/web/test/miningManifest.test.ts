import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MINING_DIR, parseMiningManifest } from '../src/mining/manifest';

const file = (over: Record<string, unknown> = {}) => ({ file: 'iron.glb', tris: 9000, bytes: 120_000, drawCalls: 5, yardTop: 0.025, glows: [{ kind: 'lantern', x: -3.8, y: 1.6, z: 1.4 }], ...over });

describe('mining manifest', () => {
  it('lives under /assets/mining', () => expect(MINING_DIR).toBe('/assets/mining'));

  it('keeps a mine of the layout with its numbers, glows and yard height', () => {
    const m = parseMiningManifest({ version: 1, files: { iron: file() } });
    expect(m?.files.iron).toEqual({ file: 'iron.glb', tris: 9000, bytes: 120_000, drawCalls: 5, yardTop: 0.025, glows: [{ kind: 'lantern', x: -3.8, y: 1.6, z: 1.4 }] });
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
