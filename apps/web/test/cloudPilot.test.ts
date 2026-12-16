import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Bone, Group, Object3D, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { balloon, HUB } from '../src/cloud/buildings';
import { BALLOONS, landscape } from '../src/cloud/land';
import { LAP_SECONDS, PARKED, PILOT_BONES, PILOT_SCALE, PILOT_URL, applyFlight, flightAt, readPilot, type Air } from '../src/cloud/pilot';

const data = readFileSync(join(__dirname, '../public', PILOT_URL));
const G = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8')) as {
  nodes: { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  scenes: { nodes: number[] }[];
  materials: { extensions?: Record<string, unknown> }[];
  meshes: { primitives: { indices: number; attributes: { POSITION: number } }[] }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
};
const bounds = G.accessors[G.meshes[0]!.primitives[0]!.attributes.POSITION]!;

function skeleton(): Group {
  const made = G.nodes.map((n) => {
    const o = PILOT_BONES.includes(n.name ?? '') ? new Bone() : new Object3D();
    o.name = n.name ?? '';
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  G.nodes.forEach((n, i) => n.children?.forEach((c) => made[i]!.add(made[c]!)));
  const scene = new Group();
  for (const i of G.scenes[0]!.nodes) scene.add(made[i]!);
  return scene;
}
const laps = (n: number) => Array.from({ length: n }, (_, i) => (i / n) * LAP_SECONDS);

describe('the pilot cat\'s file', () => {
  it('holds its bones, one unlit material and a light mesh', () => {
    expect(data.length).toBeLessThan(450_000);
    expect(readPilot(skeleton())).not.toBeNull();
    expect(readPilot(new Group())).toBeNull();
    expect(G.materials).toHaveLength(1);
    expect(G.materials[0]!.extensions).toHaveProperty('KHR_materials_unlit');
    expect(G.accessors[G.meshes[0]!.primitives[0]!.indices]!.count / 3).toBeLessThanOrEqual(13_000);
  });
});

describe('the pilot cat\'s round', () => {
  it.each([0, 1, 2])('never flies through anything at layer %i: islands, trees, mill and its sails, observatory, balloons, monsters', (layer) => {
    const solid: number[] = [];
    const add = (from: ArrayLike<number>, k = 1, x = 0, y = 0, z = 0) => { for (let i = 0; i < from.length; i += 3) solid.push(from[i]! * k + x, from[i + 1]! * k + y, from[i + 2]! * k + z); };
    add(landscape(layer).getAttribute('position').array);
    const envelope = balloon().getAttribute('position').array;
    // The near balloon rides 0.35 up and down.
    for (const { at, scale, ride } of BALLOONS) for (const up of [-ride, 0, ride]) add(envelope, scale, at[0], at[1] + up, at[2]);
    for (let a = 0; a < 48; a += 1) for (let r = 0; r <= 2.7; r += 0.45) solid.push(HUB[0] + r * Math.cos(a), HUB[1] + r * Math.sin(a), HUB[2]);
    // The monsters' rounds, and the rare one over the plinth (its halo is 2.05 x 0.85).
    for (const c of [[-2.56, 1.9, 1.68], [0, 2.4, -0.54], [2.56, 1.9, 1.6]]) for (let a = 0; a < 24; a += 1) for (const h of [-1, 0, 1, 1.8]) solid.push(c[0]! + 1.6 * Math.cos(a), c[1]! + h, c[2]! + 1.6 * Math.sin(a));

    const [half, low, high, deep] = [bounds.max![0]! * PILOT_SCALE + 0.2, bounds.min![1]! * PILOT_SCALE - 0.35, bounds.max![1]! * PILOT_SCALE + 0.35, 0.9];
    for (const t of laps(240)) {
      const f = flightAt(t, layer);
      const [c, s] = [Math.cos(f.yaw), Math.sin(f.yaw)];
      for (let i = 0; i < solid.length; i += 3) {
        const [dx, dy, dz] = [solid[i]! - f.x, solid[i + 1]! - f.y, solid[i + 2]! - f.z];
        if (dy < low || dy > high || Math.abs(dx) > 3 || Math.abs(dz) > 3) continue;
        const [side, ahead] = [dx * c - dz * s, dx * s + dz * c];
        if (Math.abs(side) < half && Math.abs(ahead) < deep) throw new Error(`hits ${[solid[i], solid[i + 1], solid[i + 2]].map((v) => v!.toFixed(2))} at ${t.toFixed(1)} s, ${[f.x, f.y, f.z].map((v) => v.toFixed(2))}`);
      }
    }
  });

  it('keeps its whole wing inside the start view\'s width, at the sides of its round', () => {
    // The start view (CloudMap's Camera) at 16:9: 24.3 away or more, looking down by 0.51 radians, 45 degrees high.
    const [dist, tip] = [24.3, 0.6 * PILOT_SCALE];
    for (const t of laps(240)) {
      const f = flightAt(t, 1);
      const depth = dist * 0.9998 - ((f.y - 0.95) * 0.49 + f.z * 0.872);
      expect(Math.abs(f.x) + tip * Math.abs(Math.cos(f.yaw)), `${t}`).toBeLessThan(depth * Math.tan(Math.PI / 8) * (16 / 9));
    }
  });

  it('closes on itself and moves evenly: no jump in place, heading or bank', () => {
    const dt = 1 / 30;
    let last = flightAt(0, 0);
    const speeds: number[] = [];
    for (let t = dt; t <= LAP_SECONDS + dt; t += dt) {
      const f = flightAt(t, 0);
      speeds.push(Math.hypot(f.x - last.x, f.z - last.z, f.y - last.y) / dt);
      expect(Math.abs(Math.atan2(Math.sin(f.yaw - last.yaw), Math.cos(f.yaw - last.yaw)))).toBeLessThan(0.05);
      expect(Math.abs(f.bank - last.bank)).toBeLessThan(0.05);
      last = f;
    }
    expect(Math.max(...speeds) / Math.min(...speeds)).toBeLessThan(1.35);
  });

  it('leans into its turns: the wing on the inside goes down', () => {
    let turns = 0;
    for (const t of laps(120)) {
      const f = flightAt(t, 0);
      if (Math.abs(f.turn) < 0.08) continue;
      turns += 1;
      expect(Math.sign(f.bank)).toBe(-Math.sign(f.turn));
    }
    expect(turns).toBeGreaterThan(30);
  });

  it('shows the player its face on a good part of the round, and where it is parked for a player who wants less motion', () => {
    const toViewer = laps(240).filter((t) => Math.cos(flightAt(t, 0).yaw) > 0.5).length / 240;
    expect(toViewer).toBeGreaterThan(0.18);
    expect(Math.cos(flightAt(PARKED, 0).yaw)).toBeGreaterThan(0.6);
  });
});

describe('the pilot cat in the wind', () => {
  const calm = { wind: 1, alive: 1, turnAt: () => 0 };
  const loose = ['head', 'legL', 'legR', 'earL', 'earR', 'tail6', 'scarf4', 'body'] as const;
  function posed(seconds: number, air: Partial<Air> = {}) {
    const rig = readPilot(skeleton())!;
    applyFlight(rig, seconds, { ...calm, ...air });
    rig.scene.updateMatrixWorld(true);
    return {
      angle: (n: string) => rig.joint[n]!.node.getWorldQuaternion(new Quaternion()),
      at: (n: string) => rig.joint[n]!.node.getWorldPosition(new Vector3()),
    };
  }
  const over = (read: (seconds: number) => number) => Array.from({ length: 400 }, (_, i) => read(i * 0.05));
  const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
  /** How far each of the tail's joints swings from side to side over 20 seconds. */
  const swings = (air: Partial<Air> = {}) => [2, 3, 4, 5, 6].map((k) => spread(over((s) => { const p = posed(s, air); return p.at(`tail${k}`).x - p.at('tail1').x; })));

  it('everything but the glider and the paws on its bar moves; held still, nothing moves', () => {
    const [a, b] = [posed(1), posed(1.4)];
    for (const n of loose) expect(a.angle(n).angleTo(b.angle(n)), n).toBeGreaterThan(0.004);
    expect(a.angle('glider').angleTo(b.angle('glider'))).toBeLessThan(1e-6);
    const [c, d] = [posed(1, { alive: 0 }), posed(5, { alive: 0 })];
    for (const n of loose) expect(c.angle(n).angleTo(d.angle(n)), n).toBeLessThan(1e-3);
  });

  it('a wave runs down its tail: each joint swings wider than the one before, and the tip comes after the root', () => {
    const wide = swings();
    for (let i = 1; i < wide.length; i += 1) expect(wide[i]!).toBeGreaterThan(wide[i - 1]!);
    expect(wide[4]!).toBeGreaterThan(0.06);
    const side = (k: number, s: number) => { const p = posed(s); return p.at(`tail${k + 1}`).x - p.at(`tail${k}`).x; };
    const match = (lag: number) => over((s) => side(1, s)).reduce((sum, v, i, all) => sum + (v - all.reduce((x, y) => x + y, 0) / all.length) * side(5, i * 0.05 + lag), 0);
    const lags = [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6];
    expect(lags.reduce((best, l) => (match(l) > match(best) ? l : best), 0)).toBeGreaterThan(0);
  });

  it('the wind comes in gusts, so no two swings are the same, and a storm throws the tail wider than a calm sky', () => {
    const side = over((s) => { const p = posed(s); return p.at('tail6').x - p.at('tail1').x; });
    const tops = side.filter((v, i) => i > 0 && i < side.length - 1 && v > side[i - 1]! && v >= side[i + 1]!);
    expect(tops.length).toBeGreaterThan(6);
    expect(spread(tops)).toBeGreaterThan(0.02);
    expect(swings({ wind: 1.4 })[4]!).toBeGreaterThan(swings()[4]! * 1.1);
  });

  it('its tail still points the old way when a turn begins', () => {
    const late = posed(3, { alive: 0, turnAt: (s) => (s > 2.95 ? 0.3 : 0) }), settled = posed(3, { alive: 0, turnAt: () => 0.3 }), straight = posed(3, { alive: 0 });
    const x = (p: ReturnType<typeof posed>) => p.at('tail6').x - p.at('tail1').x;
    expect(Math.abs(x(late) - x(straight))).toBeLessThan(Math.abs(x(settled) - x(straight)) * 0.4);
    expect(x(settled)).toBeGreaterThan(x(straight) + 0.02);
  });

  it('its tail and scarf stream behind it, and its face stays steady while its hips swing', () => {
    const rest = readPilot(skeleton())!; rest.scene.updateMatrixWorld(true);
    const z = (n: string) => rest.joint[n]!.node.getWorldPosition(new Vector3()).z;
    const mean = (n: string) => over((s) => { const p = posed(s); return p.at(n).z - p.at(`${n.slice(0, -1)}1`).z; }).reduce((sum, v) => sum + v, 0) / 400;
    for (const n of ['scarf4', 'tail6']) expect(mean(n), n).toBeLessThan(z(n) - z(`${n.slice(0, -1)}1`) - 0.004);
    const turned = (n: string) => Math.max(...over((s) => posed(s).angle(n).angleTo(posed(0, { alive: 0 }).angle(n))));
    expect(turned('head')).toBeLessThan(0.16);
    expect(turned('body')).toBeGreaterThan(0.06);
  });
});
