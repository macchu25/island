import { loadEconomy } from '@chemimon/content';
import { describe, expect, it } from 'vitest';
import { MAIN_YARD, MINING_LAYOUT, STAND_GAP, standPoint, yardKey, type Site } from '../src/mining/layout';

const eco = loadEconomy();
const L = MINING_LAYOUT;
const sites = Object.entries(L.sites);
const inEllipse = (x: number, z: number) => ((x - L.island.cx) / L.island.rx) ** 2 + ((z - L.island.cz) / L.island.rz) ** 2;
const fromPier = (s: { x: number; z: number }) => Math.hypot(s.x - L.pier.x, s.z - L.pier.z);

describe('mining layout', () => {
  it('has one site per shipped place', () => {
    expect(Object.keys(L.sites).sort()).toEqual(eco.places.map((p) => p.id).sort());
    expect(sites).toHaveLength(8);
  });

  it('a choice place has one yard per option, any other place has the main yard', () => {
    for (const p of eco.places) {
      const keys = Object.keys(L.sites[p.id]!.yards);
      expect(keys, p.id).toEqual(p.rule.kind === 'choice' ? p.rule.options.map((o) => o.id) : [MAIN_YARD]);
    }
  });

  it('site circles do not overlap and lie inside the island ellipse', () => {
    for (const [a, sa] of sites) {
      for (let i = 0; i < 16; i++) {
        const t = (i / 16) * Math.PI * 2;
        expect(inEllipse(sa.x + Math.cos(t) * sa.r, sa.z + Math.sin(t) * sa.r), a).toBeLessThanOrEqual(1);
      }
      for (const [b, sb] of sites) if (a < b) expect(Math.hypot(sa.x - sb.x, sa.z - sb.z), `${a}-${b}`).toBeGreaterThan(sa.r + sb.r);
      expect(fromPier(sa), `${a}-pier`).toBeGreaterThan(sa.r + L.pier.r);
    }
  });

  it('sand and salt are the two sites nearest the pier; the volcano is the farthest', () => {
    const order = sites.map(([id, s]) => [id, fromPier(s)] as const).sort((x, y) => x[1] - y[1]).map(([id]) => id);
    expect(order.slice(0, 2).sort()).toEqual(['salt', 'sand']);
    expect(order.at(-1)).toBe('volcano');
  });

  it('every stand point lies inside its site, and no two stand points of one site are closer than 2.0', () => {
    for (const [id, s] of sites) {
      const pts = Object.keys(s.yards).flatMap((k) => [standPoint(s, k, 0), standPoint(s, k, 1)]);
      for (const p of pts) {
        expect(Math.hypot(p.x - s.x, p.z - s.z), id).toBeLessThan(s.r);
        expect(p.y).toBe(s.y);
      }
      pts.forEach((p, i) => pts.slice(i + 1).forEach((q) => expect(Math.hypot(p.x - q.x, p.z - q.z), id).toBeGreaterThanOrEqual(2.0)));
    }
  });

  it('the two stand points of a yard are STAND_GAP apart, left then right, centred on the yard', () => {
    const s: Site = { x: 10, y: 2, z: -5, r: 5, yards: { a: { x: 1, z: 2 } } };
    expect(standPoint(s, 'a', 0)).toEqual({ x: 11 - STAND_GAP / 2, y: 2, z: -3 });
    expect(standPoint(s, 'a', 1)).toEqual({ x: 11 + STAND_GAP / 2, y: 2, z: -3 });
  });

  it('yardKey falls back to the first yard', () => {
    const iron = L.sites.iron!;
    expect(yardKey(iron, 'black')).toBe('black');
    expect(yardKey(iron, null)).toBe('red');
    expect(yardKey(iron, 'nope')).toBe('red');
    expect(yardKey(L.sites.sand!, null)).toBe(MAIN_YARD);
  });

  it('every site and the pier have a finite height', () => {
    for (const [id, s] of sites) expect(Number.isFinite(s.y), id).toBe(true);
    expect(Number.isFinite(L.pier.y)).toBe(true);
  });
});
