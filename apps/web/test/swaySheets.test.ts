import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loadCatalog, loadProducts } from '@chemimon/content';
import { describe, expect, it } from 'vitest';

// Sway sheets rendered by art/blender/sway.py: 6 x 4 frames of 192 px, WebP with alpha, at most 150 KB each.
const PUBLIC = join(__dirname, '../public/assets');
const MAX_BYTES = 150_000;

function webpSize(file: string): [number, number] {
  const b = readFileSync(file);
  expect(b.toString('ascii', 8, 12)).toBe('WEBP');
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (chunk === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
  }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

describe.each([
  ['monsters', () => loadCatalog().monsters.map((m) => m.assetKey)],
  ['products', () => loadProducts().map((p) => p.assetKey)],
] as const)('%s sway sheets', (kind, keys) => {
  const dir = join(PUBLIC, kind, 'sway');
  const manifest = () => JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as { available: string[] };

  it('the manifest lists exactly the sheets on disk, and every catalog item has one', () => {
    const listed = manifest().available;
    const onDisk = readdirSync(dir).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5));
    expect([...listed].sort()).toEqual(onDisk.sort());
    expect(keys().filter((k) => !listed.includes(k))).toEqual([]);
  });

  it('every sheet is 1152 x 768 with alpha and at most 150 KB', () => {
    for (const id of manifest().available) {
      const file = join(dir, `${id}.webp`);
      expect(existsSync(file), id).toBe(true);
      expect(webpSize(file), id).toEqual([1152, 768]);
      expect(statSync(file).size, id).toBeLessThanOrEqual(MAX_BYTES);
    }
  });
});
