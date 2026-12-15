import { describe, expect, it } from 'vitest';
import { HABITAT_IDS } from '../src/island/habitats';
import { LAYOUT } from '../src/island/layout';
import { habitatSignAnchor, SIGN_DEPTH, signCovers } from '../src/island/signs';

describe('habitatSignAnchor', () => {
  it('hangs every habitat sign on its own rim without covering another plot or building', () => {
    for (const h of HABITAT_IDS) {
      const p = LAYOUT.habitats[h];
      const a = habitatSignAnchor(h);
      expect(Math.hypot(a.x - p.x, a.z - p.z), h).toBeCloseTo(p.r);
      expect(a.z, `${h} sign faces the camera side`).toBeGreaterThan(p.z);
      const others = [...HABITAT_IDS.filter((o) => o !== h).map((o) => LAYOUT.habitats[o]), ...Object.values(LAYOUT.buildings)];
      for (const o of others) expect(signCovers(a.x, a.z, o), `${h} over ${o.label}`).toBe(false);
    }
  });

  it('hangs every habitat sign over land (top and bottom of the board), at the plot height', () => {
    const { cx, cz, rx, rz } = LAYOUT.island;
    const inIsland = (x: number, z: number) => ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2 <= 1;
    for (const h of HABITAT_IDS) {
      const a = habitatSignAnchor(h);
      expect(inIsland(a.x, a.z), `${h} sign top`).toBe(true);
      expect(inIsland(a.x, a.z + SIGN_DEPTH), `${h} sign bottom`).toBe(true);
      expect(a.y, h).toBe(LAYOUT.habitats[h].y);
    }
  });

  it('keeps the plain front-rim spot when nothing is in the way (every plot of the spread-out island: metal, gas)', () => {
    // The plain spot: the plot's front rim (z + r, towards the camera), at the plot's ground height.
    for (const id of ['metal', 'gas'] as const) {
      const p = LAYOUT.habitats[id];
      expect(habitatSignAnchor(id), id).toEqual({ x: p.x, y: p.y, z: expect.closeTo(p.z + p.r, 10) });
    }
    for (const h of HABITAT_IDS) expect(habitatSignAnchor(h).x, h).toBe(LAYOUT.habitats[h].x);
  });

  it('counts a plot below the front rim as covered (what makes a sign tilt towards the island edge)', () => {
    const p = LAYOUT.habitats.metal;
    // A plot of the same size one sign depth below the rim is covered; one far to the side is not.
    expect(signCovers(p.x, p.z + p.r, { ...p, z: p.z + p.r + SIGN_DEPTH })).toBe(true);
    expect(signCovers(p.x, p.z + p.r, { ...p, x: p.x + 20 })).toBe(false);
  });
});
