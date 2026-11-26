import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Room pictures: keepers rendered by art/blender/rooms.py, market scene drawn by art/svg/market-scene.mjs.
// Budgets: docs/superpowers/plans/2026-11-26-ui-rooms.md.
const PUBLIC = join(__dirname, '../public');
const ROOMS = join(PUBLIC, 'assets/rooms');
const SRC = join(__dirname, '../src');

const BACKDROP_MAX = 250_000;
const BAND_MAX = 60_000;
const ROOMS_TOTAL_MAX = 3_000_000;

const MARKET: Record<string, [number, number]> = {
  'keeper-food.webp': [384, 384],
  'keeper-factory.webp': [384, 384],
  'keeper-city.webp': [384, 384],
  'keeper-tech.webp': [384, 384],
};
/** Scene drawings: width and height in the root <svg>, so `background-size: cover` crops them like a picture. */
const MARKET_SVG: Record<string, [number, number]> = {
  'backdrop.svg': [1600, 900],
  'band.svg': [800, 330],
};

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

/** Width and height from a WebP header (lossy VP8, lossless VP8L or extended VP8X). */
function webpSize(file: string): [number, number] {
  const b = readFileSync(file);
  expect(b.toString('ascii', 0, 4)).toBe('RIFF');
  expect(b.toString('ascii', 8, 12)).toBe('WEBP');
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (chunk === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
  }
  if (chunk === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  throw new Error(`${file}: unknown WebP chunk ${chunk}`);
}

describe('room assets', () => {
  it('market has every picture: keepers as WebP at their rendered size, the scene as sized SVG', () => {
    for (const [name, size] of Object.entries(MARKET)) {
      const file = join(ROOMS, 'market', name);
      expect(existsSync(file), name).toBe(true);
      expect(webpSize(file), name).toEqual(size);
    }
    for (const [name, [w, h]] of Object.entries(MARKET_SVG)) {
      const file = join(ROOMS, 'market', name);
      expect(existsSync(file), name).toBe(true);
      const head = readFileSync(file, 'utf8').match(/<svg\b[^>]*>/)?.[0] ?? '';
      expect(head, name).toContain(`width="${w}"`);
      expect(head, name).toContain(`height="${h}"`);
      expect(head, name).toContain(`viewBox="0 0 ${w} ${h}"`);
    }
  });

  it('every backdrop is at most 250 KB and every band at most 60 KB', () => {
    const files = walk(ROOMS);
    const backdrops = files.filter((p) => /\/backdrop\.(webp|svg)$/.test(p));
    const bands = files.filter((p) => /\/band\.(webp|svg)$/.test(p));
    expect(backdrops.length).toBeGreaterThan(0);
    expect(bands.length).toBeGreaterThan(0);
    for (const f of backdrops) expect(statSync(f).size, f).toBeLessThanOrEqual(BACKDROP_MAX);
    for (const f of bands) expect(statSync(f).size, f).toBeLessThanOrEqual(BAND_MAX);
  });

  it('assets/rooms stays within 3 MB in total', () => {
    const total = walk(ROOMS).reduce((sum, f) => sum + statSync(f).size, 0);
    expect(total).toBeLessThanOrEqual(ROOMS_TOTAL_MAX);
  });

  it('every /assets/rooms/... path written in the app source exists', () => {
    const refs = new Set<string>();
    for (const f of walk(SRC).filter((p) => /\.(tsx?|css)$/.test(p))) {
      for (const m of readFileSync(f, 'utf8').matchAll(/\/assets\/rooms\/[\w\-/]+\.(?:webp|svg)/g)) refs.add(m[0]);
    }
    const missing = [...refs].filter((r) => !existsSync(join(PUBLIC, r)));
    expect(missing.map((r) => relative(PUBLIC, join(PUBLIC, r)))).toEqual([]);
  });
});
