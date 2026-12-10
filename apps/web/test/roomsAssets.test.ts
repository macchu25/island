import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Room pictures: keepers rendered by art/blender/rooms.py, the market scene painted (style 4) and converted to WebP.
// Budgets: docs/superpowers/plans/2026-11-26-ui-rooms.md.
const PUBLIC = join(__dirname, '../public');
const ROOMS = join(PUBLIC, 'assets/rooms');
const SRC = join(__dirname, '../src');

const BACKDROP_MAX = 250_000;
const BAND_MAX = 60_000;
/** The title screen's island picture (public/assets/login). */
const LOGIN_BACKDROP_MAX = 300 * 1024;
const ROOMS_TOTAL_MAX = 3_000_000;
// Sway sprite sheets (monsters and products): the controller accepted 3.22 MB as a documented exception. The ceiling stops silent growth.
const SWAY_TOTAL_MAX = 3_500_000;

const MARKET: Record<string, [number, number]> = {
  'backdrop.webp': [1600, 900],
  'band.webp': [1600, 320],
  'keeper-food.webp': [384, 384],
  'keeper-factory.webp': [384, 384],
  'keeper-city.webp': [384, 384],
  'keeper-tech.webp': [384, 384],
};

const WORKSHOP: Record<string, [number, number]> = {
  'backdrop.webp': [1600, 900],
  'band.webp': [1600, 320],
};

const LABS: Record<string, [number, number]> = {
  'backdrop.webp': [1600, 900],
  'band.webp': [1600, 320],
};

const BREEDING: Record<string, [number, number]> = {
  'backdrop.webp': [1600, 900],
  'band.webp': [1600, 320],
};

const CODEX: Record<string, [number, number]> = {
  'backdrop.webp': [1600, 900],
  'band.webp': [1600, 320],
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
  it('market has every picture, as WebP at its rendered size', () => {
    for (const [name, size] of Object.entries(MARKET)) {
      const file = join(ROOMS, 'market', name);
      expect(existsSync(file), name).toBe(true);
      expect(webpSize(file), name).toEqual(size);
    }
  });

  it('workshop has its painted scene and band, as WebP at their painted size', () => {
    for (const [name, size] of Object.entries(WORKSHOP)) {
      const file = join(ROOMS, 'workshop', name);
      expect(existsSync(file), name).toBe(true);
      expect(webpSize(file), name).toEqual(size);
    }
  });

  it('the workshop room points at its own scene (loaded only when the room opens, through RoomShell)', () => {
    const art = readFileSync(join(SRC, 'workshop/workshopArt.ts'), 'utf8');
    expect(art).toContain("'/assets/rooms/workshop/backdrop.webp'");
    expect(art).toContain("'/assets/rooms/workshop/band.webp'");
    // No global preload: the scene paths appear only in the room's own art file.
    const elsewhere = walk(SRC).filter((f) => !f.endsWith('workshopArt.ts') && readFileSync(f, 'utf8').includes('/assets/rooms/workshop/'));
    expect(elsewhere).toEqual([]);
  });

  it('labs has its painted scene and band, as WebP at their painted size', () => {
    for (const [name, size] of Object.entries(LABS)) {
      const file = join(ROOMS, 'labs', name);
      expect(existsSync(file), name).toBe(true);
      expect(webpSize(file), name).toEqual(size);
    }
  });

  it('the labs room points at its own scene (loaded only when the room opens, through RoomShell)', () => {
    const art = readFileSync(join(SRC, 'labs/labsArt.ts'), 'utf8');
    expect(art).toContain("'/assets/rooms/labs/backdrop.webp'");
    expect(art).toContain("'/assets/rooms/labs/band.webp'");
    const elsewhere = walk(SRC).filter((f) => !f.endsWith('labsArt.ts') && readFileSync(f, 'utf8').includes('/assets/rooms/labs/'));
    expect(elsewhere).toEqual([]);
  });

  it('breeding has its painted scene and band, as WebP at their painted size', () => {
    for (const [name, size] of Object.entries(BREEDING)) {
      const file = join(ROOMS, 'breeding', name);
      expect(existsSync(file), name).toBe(true);
      expect(webpSize(file), name).toEqual(size);
    }
  });

  it('the breeding room points at its own scene (loaded only when the room opens, through RoomShell)', () => {
    const art = readFileSync(join(SRC, 'breeding/breedingArt.ts'), 'utf8');
    expect(art).toContain("'/assets/rooms/breeding/backdrop.webp'");
    expect(art).toContain("'/assets/rooms/breeding/band.webp'");
    const elsewhere = walk(SRC).filter((f) => !f.endsWith('breedingArt.ts') && readFileSync(f, 'utf8').includes('/assets/rooms/breeding/'));
    expect(elsewhere).toEqual([]);
  });

  it('the archive (Codex and Bảng tuần hoàn) has its painted scene and band, as WebP at their painted size', () => {
    for (const [name, size] of Object.entries(CODEX)) {
      const file = join(ROOMS, 'codex', name);
      expect(existsSync(file), name).toBe(true);
      expect(webpSize(file), name).toEqual(size);
    }
  });

  it('the archive rooms point at their shared scene (loaded only when one opens, through RoomShell)', () => {
    const art = readFileSync(join(SRC, 'codex/codexArt.ts'), 'utf8');
    expect(art).toContain("'/assets/rooms/codex/backdrop.webp'");
    expect(art).toContain("'/assets/rooms/codex/band.webp'");
    const elsewhere = walk(SRC).filter((f) => !f.endsWith('codexArt.ts') && readFileSync(f, 'utf8').includes('/assets/rooms/codex/'));
    expect(elsewhere).toEqual([]);
  });

  it('every backdrop is at most 250 KB and every band at most 60 KB', () => {
    const files = walk(ROOMS);
    const backdrops = files.filter((p) => basename(p) === 'backdrop.webp');
    const bands = files.filter((p) => basename(p) === 'band.webp');
    expect(backdrops.length).toBeGreaterThan(0);
    expect(bands.length).toBeGreaterThan(0);
    for (const f of backdrops) expect(statSync(f).size, f).toBeLessThanOrEqual(BACKDROP_MAX);
    for (const f of bands) expect(statSync(f).size, f).toBeLessThanOrEqual(BAND_MAX);
  });

  it('assets/rooms stays within 3 MB in total', () => {
    const total = walk(ROOMS).reduce((sum, f) => sum + statSync(f).size, 0);
    expect(total).toBeLessThanOrEqual(ROOMS_TOTAL_MAX);
  });

  it('the sway sprite sheets stay under their accepted ceiling (3.22 MB today, documented exception)', () => {
    const total = [...walk(join(PUBLIC, 'assets/monsters/sway')), ...walk(join(PUBLIC, 'assets/products/sway'))]
      .reduce((sum, f) => sum + statSync(f).size, 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(SWAY_TOTAL_MAX);
  });

  it('every /assets/rooms/... path written in the app source exists', () => {
    const refs = new Set<string>();
    for (const f of walk(SRC).filter((p) => /\.(tsx?|css)$/.test(p))) {
      for (const m of readFileSync(f, 'utf8').matchAll(/\/assets\/rooms\/[\w\-/]+\.webp/g)) refs.add(m[0]);
    }
    const missing = [...refs].filter((r) => !existsSync(join(PUBLIC, r)));
    expect(missing.map((r) => relative(PUBLIC, join(PUBLIC, r)))).toEqual([]);
  });

  it('the title screen backdrop is a 1920 x 1080 WebP of at most 300 KB, and the title screen points at it', () => {
    const file = join(PUBLIC, 'assets/login/backdrop.webp');
    expect(webpSize(file)).toEqual([1920, 1080]);
    expect(statSync(file).size).toBeLessThanOrEqual(LOGIN_BACKDROP_MAX);
    expect(readFileSync(join(SRC, 'auth/AuthScreen.tsx'), 'utf8')).toContain("'/assets/login/backdrop.webp'");
  });
});
