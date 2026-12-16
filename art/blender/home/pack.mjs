// Home island pack: meshopt-compresses the ground written by `art/blender/home/terrain.py -- --out DIR`, checks it
// against the layout and the budgets, and writes DIR/manifest.json version 2.
//
//   node art/blender/home/pack.mjs [DIR]        (pnpm home:pack)
//
// Reads DIR/sidecar.json (`@terrain`, `@scatter`, written by Blender) and DIR/terrain.glb, DIR/scatter.glb (still
// uncompressed). Keeps `slots` and every entry of `files` (breeding, metal and any added) as they are, drops `files.base`
// and deletes base.glb (the four corner copies are gone: the ground is one file now). Deletes sidecar.json at the
// end: run the Blender export again before packing again.
//
// A port of the terrain and scatter parts of art/blender/mining/pack.mjs: that file reads the mining folder's own
// sidecar and budgets, so it cannot be called for this folder.
import { existsSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Logger, MathUtils, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const DIR = resolve(process.argv[2] ?? 'apps/web/public/assets/island-c');
const TERRAIN_BUDGET = { tris: 240_000, bytes: 3_200_000, drawCalls: 12 };
const SCATTER_BUDGET = { bytes: 700_000, kinds: 24, instances: 9500, drawn: 750_000, treeTris: 320 };
const TERRAIN_MATERIAL = /^(look:terrain|water|slot:[a-z-]+|glow:lantern)$/;
const SCATTER_MATERIAL = /^(slot:[a-z-]+|flat:[a-z-]+)$/;
const PLOT_IDS = ['breeding', 'extractor', 'codex', 'market', 'dock', 'workshop', 'metal', 'quarry', 'crystal', 'spring', 'gas', 'noble', 'halogen'];
const WALK_TOL = 0.15; // a walk point is this close to the ground or a bridge deck
const FOOT = [[0, 0], [0.06, 0], [-0.06, 0], [0, 0.06], [0, -0.06]];
const BRIDGE_COUNT = 3; // the layout's paths cross the river three times
const RIVER_TOL = 1e-3; // the river surface may not rise by more than this from one sample to the next

function fail(msg) {
  console.error(`home:pack: ${msg}`);
  process.exit(1);
}

const sidecarPath = join(DIR, 'sidecar.json');
if (!existsSync(sidecarPath)) fail(`${sidecarPath} is missing: run the Blender export first (art/blender/home/terrain.py)`);
const sidecar = JSON.parse(readFileSync(sidecarPath, 'utf8'));
if (!sidecar['@terrain'] || !sidecar['@scatter']) fail('the sidecar has no @terrain or no @scatter entry');
const manifestPath = join(DIR, 'manifest.json');
if (!existsSync(manifestPath)) fail(`${manifestPath} is missing: it holds slots, files.breeding and files.metal`);
const old = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (!Array.isArray(old.slots) || !old.files?.breeding || !old.files?.metal) fail('the manifest lost slots, files.breeding or files.metal');

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** Triangles stored, primitives (draw calls) and the per-primitive checks of one document. */
function measure(doc, file, allowed) {
  const root = doc.getRoot();
  if (root.listTextures().length) fail(`${file} holds ${root.listTextures().length} images`);
  let tris = 0;
  let drawCalls = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      drawCalls += 1;
      const idx = prim.getIndices();
      tris += (idx ? idx.getCount() : prim.getAttribute('POSITION').getCount()) / 3;
      const name = prim.getMaterial()?.getName() ?? '';
      if (!allowed.test(name)) fail(`${file}: material "${name}" is not allowed in this file (${allowed})`);
      if (name === 'look:terrain' && !prim.getAttribute('TEXCOORD_1')) fail(`${file}: the ground lost TEXCOORD_1 (its ground kind weights)`);
      if (name.startsWith('slot:') && !prim.getAttribute('TEXCOORD_0')) fail(`${file}: ${name} lost TEXCOORD_0`);
      if (!prim.getAttribute('COLOR_0')) fail(`${file}: ${name} lost COLOR_0 (tint)`);
    }
  }
  return { tris, drawCalls, nodes: root.listNodes().map((n) => n.getName()).sort() };
}

/** Every vertex (world space) of the primitives whose material passes `want`. */
/** Every vertex [x, y, z, u, v] (world space; u, v only when the file has them) of the materials `want` accepts. */
function vertices(doc, want) {
  const out = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      if (!want(prim.getMaterial()?.getName() ?? '')) continue;
      const pos = prim.getAttribute('POSITION');
      const uv = prim.getAttribute('TEXCOORD_0');
      for (let i = 0, p = [], t = []; i < pos.getCount(); i++) {
        pos.getElement(i, p);
        if (uv) uv.getElement(i, t);
        out.push([
          m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
          m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
          m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
          ...(uv ? t.slice(0, 2) : []),
        ]);
      }
    }
  }
  return out;
}

/** Every triangle (world space) of the primitives whose material passes `want`, in buckets of 2 x 2 ground units. */
function triangleGrid(doc, want) {
  const cells = new Map();
  const key = (i, j) => `${i},${j}`;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    const world = (p) => [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    ];
    for (const prim of mesh.listPrimitives()) {
      const material = prim.getMaterial()?.getName() ?? '';
      if (!want(material)) continue;
      const pos = prim.getAttribute('POSITION');
      const idx = prim.getIndices();
      const n = idx ? idx.getCount() : pos.getCount();
      const at = (i) => world(pos.getElement(idx ? idx.getScalar(i) : i, []));
      for (let i = 0; i + 2 < n; i += 3) {
        const t = { a: at(i), b: at(i + 1), c: at(i + 2), material };
        const xs = [t.a[0], t.b[0], t.c[0]];
        const zs = [t.a[2], t.b[2], t.c[2]];
        for (let ci = Math.floor(Math.min(...xs) / 2); ci <= Math.floor(Math.max(...xs) / 2); ci++) {
          for (let cj = Math.floor(Math.min(...zs) / 2); cj <= Math.floor(Math.max(...zs) / 2); cj++) {
            const k = key(ci, cj);
            if (!cells.has(k)) cells.set(k, []);
            cells.get(k).push(t);
          }
        }
      }
    }
  }
  return (x, z) => cells.get(key(Math.floor(x / 2), Math.floor(z / 2))) ?? [];
}

/** Heights of every surface over the ground point (x, z) (vertical triangles have no area seen from above). */
function surfacesAt(grid, x, z) {
  const out = [];
  for (const { a, b, c, material } of grid(x, z)) {
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) < 1e-12) continue;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
    const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    const w = 1 - u - v;
    if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
    out.push({ y: u * a[1] + v * b[1] + w * c[1], material });
  }
  return out;
}

const finite = (...xs) => xs.every((x) => typeof x === 'number' && Number.isFinite(x));

/** The island's ground: flat at every plot, the river never rising, the walk on the ground or a deck, in budget. */
async function packTerrain(info) {
  const file = info.file;
  const path = join(DIR, file);
  if (!existsSync(path)) fail(`${path} is missing`);
  const doc = await io.read(path);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) fail(`${file} is already compressed: run the Blender export again`);
  const before = statSync(path).size;

  // Every plot of the layout: the ground's vertices inside its radius are within flatTol of its y.
  const ids = Object.keys(info.plots).sort();
  if (ids.join() !== [...PLOT_IDS].sort().join()) fail(`${file}: plots ${ids.join()} are not the layout's 13`);
  const ground = vertices(doc, (m) => m === 'look:terrain');
  for (const [x, y, z, r] of info.flat) {
    const hs = ground.filter((v) => Math.hypot(v[0] - x, v[2] - z) <= r).map((v) => v[1]);
    if (hs.length < 10) fail(`${file}: only ${hs.length} ground vertices within ${r} of (${x}, ${z}): the check would pass on nothing`);
    const off = hs.reduce((worst, h) => Math.max(worst, Math.abs(h - y)), 0);
    if (off > info.flatTol) fail(`${file}: the ground is ${off.toFixed(3)} off height ${y} within ${r} of (${x}, ${z})`);
  }

  // The river: each water vertex near the course belongs to its nearest sample; the samples' surface never rises.
  const water = vertices(doc, (m) => m === 'water');
  const samples = info.river; // [x, level, z, half], source first
  const levels = samples.map(() => []);
  const along = samples.map(() => []); // the flow coordinate (v) of each sample's moving water
  // The waterfall above the source (one mesh with the river): every water vertex above the source's level in the
  // fall's corridor is the fall, and is left out of the river's levels. Its last row lies on the source's level.
  const fall = info.fall;
  if (!fall || !finite(fall.x, fall.z, fall.ux, fall.uz, fall.run, fall.half, fall.level)) fail(`${file}: the sidecar has no waterfall`);
  let fallVerts = 0;
  // With land levels the river also falls between its levels: each cascade's curtain is left out the same way.
  const cascades = Array.isArray(info.cascades) ? info.cascades : [];
  if (!cascades.every((c) => finite(c.x, c.z, c.ux, c.uz, c.run, c.half, c.level))) fail(`${file}: a cascade in the sidecar is not numbers`);
  const inCorridor = (f, v) => {
    const fx = v[0] - f.x;
    const fz = v[2] - f.z;
    const a = fx * f.ux + fz * f.uz;
    const b = Math.abs(-fx * f.uz + fz * f.ux);
    return a > -1.0 && a <= f.run + 0.01 && b <= f.half + 0.6 && v[1] > f.level + 1e-3;
  };
  const inFall = (v) => inCorridor(fall, v) || cascades.some((c) => inCorridor(c, v));
  for (const v of water) {
    if (inFall(v)) {
      fallVerts += 1;
      continue;
    }
    let best = Infinity;
    let bi = -1;
    samples.forEach(([sx, , sz], i) => {
      const d = Math.hypot(v[0] - sx, v[2] - sz);
      if (d < best) {
        best = d;
        bi = i;
      }
    });
    if (bi >= 0 && best <= samples[bi][3] + 0.3) {
      levels[bi].push(v[1]);
      if (v[3] >= 0 && v[3] <= 1) along[bi].push(v[4]);
    }
  }
  if (fallVerts < 20) fail(`${file}: only ${fallVerts} waterfall vertices above the source`);
  const used = levels.map((ys, i) => [i, ys]).filter(([, ys]) => ys.length);
  if (used.length < samples.length * 0.8) fail(`${file}: only ${used.length} of ${samples.length} river samples have water`);
  let prev = Infinity;
  for (const [i, ys] of used) {
    const top = Math.max(...ys);
    const low = Math.min(...ys);
    if (top - low > 0.01) fail(`${file}: the water at river sample ${i} is not level (${low.toFixed(3)}..${top.toFixed(3)})`);
    if (top > prev + RIVER_TOL) fail(`${file}: the river rises from ${prev.toFixed(3)} to ${top.toFixed(3)} at sample ${i}`);
    prev = top;
  }
  // The water runs downhill: the scene moves the pattern towards larger v (flow.ts), so v grows from the source to the
  // mouth, and down the waterfall's face.
  const mean = (a) => a.reduce((sum, n) => sum + n, 0) / a.length;
  const flow = along.map((vs, i) => [i, vs]).filter(([, vs]) => vs.length).map(([i, vs]) => [i, mean(vs)]);
  if (flow.length < samples.length * 0.8) fail(`${file}: only ${flow.length} of ${samples.length} river samples have a flow coordinate`);
  for (let k = 1; k < flow.length; k++) {
    if (flow[k][1] <= flow[k - 1][1]) fail(`${file}: the river would run uphill: its flow coordinate falls from ${flow[k - 1][1].toFixed(2)} to ${flow[k][1].toFixed(2)} at sample ${flow[k][0]}`);
  }
  const face = water.filter((v) => inCorridor(fall, v) && v[3] >= 0 && v[3] <= 1).sort((a, b) => b[1] - a[1]);
  const part = Math.floor(face.length / 4);
  if (part < 2 || mean(face.slice(0, part).map((v) => v[4])) >= mean(face.slice(-part).map((v) => v[4]))) fail(`${file}: the waterfall would run upwards`);
  // ... and the lowest paddles of every wheel move with it: its yaw is the flow at the nearest river sample.
  for (const w of Array.isArray(info.wheels) ? info.wheels : []) {
    const i = samples.reduce((b, s, k) => (Math.hypot(s[0] - w.x, s[2] - w.z) < Math.hypot(samples[b][0] - w.x, samples[b][2] - w.z) ? k : b), 0);
    const [a, b] = [samples[Math.max(i - 1, 0)], samples[Math.min(i + 1, samples.length - 1)]];
    if (Math.cos(w.yaw) * (b[0] - a[0]) - Math.sin(w.yaw) * (b[2] - a[2]) <= 0) fail(`${file}: the wheel at (${w.x}, ${w.z}) turns against the river`);
  }
  const river = { top: Math.round(Math.max(...used[0][1]) * 100) / 100, mouth: Math.round(Math.min(...used[used.length - 1][1]) * 100) / 100 };

  // Surfaces seen from above: the ground, the timber of the pier and the bridges, the cobbles of the stone bridge's
  // deck, and the stone of the stairs' treads.
  const DECK = new Set(['slot:timber', 'slot:cobblestone', 'slot:rock', 'slot:sandstone']);
  const grid = triangleGrid(doc, (m) => m === 'look:terrain' || DECK.has(m));
  const walk = info.walk.points;
  if (!Array.isArray(walk) || walk.length < 100 || !walk.every((p) => Array.isArray(p) && p.length === 3 && finite(...p))) fail(`${file}: the walk is not a list of [x, y, z]`);
  let walkOff = 0;
  let length = 0;
  walk.forEach(([x, y, z], i) => {
    // a foot is wider than the joints between a deck's planks: look a few centimetres round the point too
    const near = FOOT.flatMap(([dx, dz]) => surfacesAt(grid, x + dx, z + dz)).reduce((best, s) => Math.min(best, Math.abs(s.y - y)), Infinity);
    if (near > WALK_TOL) fail(`${file}: walk point ${i} (${x}, ${y}, ${z}) is ${near.toFixed(3)} from the ground and every deck`);
    walkOff = Math.max(walkOff, near);
    const [nx, , nz] = walk[(i + 1) % walk.length];
    length += Math.hypot(nx - x, nz - z);
  });
  const closeGap = Math.hypot(walk[0][0] - walk[walk.length - 1][0], walk[0][2] - walk[walk.length - 1][2]);
  if (closeGap > 1.5) fail(`${file}: the walk is not closed (${closeGap.toFixed(2)} from its last point to its first)`);
  if (length < 150) fail(`${file}: the walk is ${length.toFixed(1)} long, wanted at least 150`);

  // Every bridge: a deck over the river at each crossing (timber, or the stone bridge's cobbles), at the recipe's deck height.
  const bridges = info.bridges;
  if (bridges.count !== BRIDGE_COUNT || bridges.at.length !== BRIDGE_COUNT) fail(`${file}: ${bridges.count} bridges, the layout's paths cross the river ${BRIDGE_COUNT} times`);
  for (const [x, top, z] of bridges.at) {
    const deck = FOOT.flatMap(([dx, dz]) => surfacesAt(grid, x + dx * 3, z + dz * 3)).filter((s) => DECK.has(s.material) && Math.abs(s.y - top) < 0.1);
    if (!deck.length) fail(`${file}: no deck (timber or cobbles) at the bridge at (${x}, ${z})`);
  }
  if (!(bridges.clearWidth >= 2.2)) fail(`${file}: the bridges' clear width is ${bridges.clearWidth}, wanted at least 2.2`);
  // No walk point stands in water: where the river or the pond is over the ground, the point is on a deck above it.
  const wet = triangleGrid(doc, (m) => m === 'water');
  walk.forEach(([x, y, z], i) => {
    const over = surfacesAt(wet, x, z).filter((s) => s.y > y - 0.01);
    if (over.length) fail(`${file}: walk point ${i} (${x}, ${y}, ${z}) is under the water surface at ${over[0].y.toFixed(3)}`);
  });

  // The dock's pier: its land end over the ground, its sea end over water (no ground there above the sea).
  const pier = info.pier;
  const groundAt = (x, z) => surfacesAt(grid, x, z).filter((s) => s.material === 'look:terrain').map((s) => s.y);
  const startGround = groundAt(pier.start[0] - 0.5, pier.start[2]);
  if (!startGround.length || Math.max(...startGround) <= info.sea) fail(`${file}: the pier's land end is not over land`);
  const endGround = groundAt(pier.end[0] + 0.3, pier.end[2]);
  if (endGround.length && Math.max(...endGround) > info.sea - 0.1) fail(`${file}: the pier's sea end stands over ground at ${Math.max(...endGround).toFixed(2)}`);
  if (!surfacesAt(grid, pier.end[0] + 0.3, pier.end[2]).some((s) => s.material === 'slot:timber')) fail(`${file}: no pier deck at its sea end`);

  // Where each plot was built (from the layout) and the height measured there on the exported file.
  const plots = {};
  for (const [id, [x, y, z]] of Object.entries(info.plots)) {
    const hs = ground.filter((v) => Math.hypot(v[0] - x, v[2] - z) <= 1.0).map((v) => v[1]);
    if (!hs.length) fail(`${file}: no ground at plot ${id}`);
    const measured = hs.reduce((a, b) => a + b, 0) / hs.length;
    if (Math.abs(measured - y) > info.flatTol) fail(`${file}: plot ${id} is at ${measured.toFixed(3)}, the layout says ${y}`);
    plots[id] = [x, y, z];
  }

  const raw = measure(doc, file, TERRAIN_MATERIAL);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await io.write(path, doc);
  const bytes = statSync(path).size;
  const read = await io.read(path);
  const back = measure(read, file, TERRAIN_MATERIAL);
  if (back.tris !== raw.tris || back.drawCalls !== raw.drawCalls || back.nodes.join() !== raw.nodes.join()) {
    fail(`${file}: compression changed the file: ${JSON.stringify(raw)} -> ${JSON.stringify(back)}`);
  }
  if (!(info.props?.clear >= 0.4)) fail(`${file}: a prop stands ${info.props?.clear} from a plot edge`);
  const entry = {
    file,
    tris: back.tris,
    bytes,
    drawCalls: back.drawCalls,
    glows: info.glows,
    plots,
    heights: info.heights,
    walk,
    river,
    bridges: { count: bridges.count, clearWidth: bridges.clearWidth, at: bridges.at },
    pier: { start: pier.start, end: pier.end, land: pier.land },
    props: info.props,
  };
  // The water wheels the scene draws and turns: each one's axle above its water, its paddles dipping in.
  if (info.wheels !== undefined) {
    if (!Array.isArray(info.wheels) || info.wheels.length > 16) fail(`${file}: wheels is not a list of at most 16`);
    for (const w of info.wheels) {
      if (!finite(w.x, w.y, w.z, w.yaw, w.r, w.speed, w.water) || w.r < 0.3 || w.r > 4 || w.speed <= 0 || w.speed > 6)
        fail(`${file}: wheel ${JSON.stringify(w)} is not a wheel`);
      if (!(w.water < w.y && w.water > w.y - w.r)) fail(`${file}: wheel at (${w.x}, ${w.z}) has its water ${w.water} outside its axle ${w.y} and rim`);
    }
    entry.wheels = info.wheels;
  }
  // The moving water: the material names the scene animates (river and falls share one), each one the ground uses.
  if (info.water !== undefined) {
    const used = new Set(doc.getRoot().listMaterials().map((m) => m.getName()));
    if (!Object.values(info.water).every((n) => typeof n === 'string' && used.has(n))) fail(`${file}: water ${JSON.stringify(info.water)} names a material the ground does not use`);
    entry.water = info.water;
  }
  for (const [k, max] of Object.entries(TERRAIN_BUDGET)) if (entry[k] > max) fail(`${file} ${k} ${entry[k]} > ${max}`);
  console.log(
    `${file}: ${back.tris} triangles, ${back.drawCalls} draw calls, ${before} -> ${bytes} bytes; flat at ${info.flat.length} plots; ` +
      `river ${river.top} -> ${river.mouth}; walk ${walk.length} points, ${length.toFixed(1)} long, at most ${walkOff.toFixed(3)} off; ` +
      `${bridges.count} bridges (clear ${bridges.clearWidth}); pier ${pier.land} on land; ${info.glows.length} glows`,
  );
  return entry;
}

/**
 * World point of every instance of every instanced node, by node name: instance matrix x the centre of the mesh
 * bounds. The compression moves a mesh into a unit box and folds that into the instance matrices, so raw
 * translations change; this point does not.
 */
function instancePoints(doc) {
  const pts = new Map();
  for (const n of doc.getRoot().listNodes()) {
    const batch = n.getExtension('EXT_mesh_gpu_instancing');
    if (!batch) continue;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const prim of n.getMesh().listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      for (let i = 0, el = []; i < pos.getCount(); i++) {
        pos.getElement(i, el);
        for (let j = 0; j < 3; j++) {
          lo[j] = Math.min(lo[j], el[j]);
          hi[j] = Math.max(hi[j], el[j]);
        }
      }
    }
    const c = lo.map((v, j) => (v + hi[j]) / 2);
    const [T, R, S] = ['TRANSLATION', 'ROTATION', 'SCALE'].map((k) => batch.getAttribute(k));
    const count = (T ?? R ?? S).getCount();
    const list = [];
    for (let i = 0; i < count; i++) {
      const m = MathUtils.compose(T ? T.getElement(i, []) : [0, 0, 0], R ? R.getElement(i, []) : [0, 0, 0, 1], S ? S.getElement(i, []) : [1, 1, 1], new Array(16));
      list.push([0, 1, 2].map((j) => m[j] * c[0] + m[4 + j] * c[1] + m[8 + j] * c[2] + m[12 + j]));
    }
    pts.set(n.getName(), list);
  }
  return pts;
}

/** The compression gives each instanced node a new instancing property; the old one's accessors would still be written. */
function dropOrphanInstancing(doc) {
  for (const acc of doc.getRoot().listAccessors()) {
    const users = acc.listParents().filter((p) => p.propertyType !== 'Root');
    const orphan = users.every((p) => p.propertyType === 'InstancedMesh' && !p.listParents().some((q) => q.propertyType === 'Node'));
    if (orphan) acc.dispose();
  }
}

/** Plants and stones: the kinds the recipe names, none on a plot, none under water; instances unmoved by the compression. */
async function packScatter(info) {
  const file = info.file;
  const path = join(DIR, file);
  if (!existsSync(path)) fail(`${path} is missing`);
  const doc = await io.read(path);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) fail(`${file} is already compressed: run the Blender export again`);
  const before = statSync(path).size;
  const raw = measure(doc, file, SCATTER_MATERIAL);
  const ptsBefore = instancePoints(doc);
  if (info.kinds.length > SCATTER_BUDGET.kinds) fail(`${file}: ${info.kinds.length} kinds > ${SCATTER_BUDGET.kinds}`);
  const instances = info.kinds.reduce((n, k) => n + k.count, 0);
  if (instances > SCATTER_BUDGET.instances) fail(`${file}: ${instances} instances > ${SCATTER_BUDGET.instances}`);
  const drawn = info.kinds.reduce((n, k) => n + k.count * k.tris, 0);
  if (drawn > SCATTER_BUDGET.drawn) fail(`${file}: ${drawn} triangles drawn > ${SCATTER_BUDGET.drawn}`);
  for (const k of info.kinds) {
    if (/^(pine|broad|tree)/.test(k.name) && k.tris > SCATTER_BUDGET.treeTris) fail(`${file}: tree kind ${k.name} has ${k.tris} triangles > ${SCATTER_BUDGET.treeTris}`);
  }
  let clear = Infinity;
  let lowest = Infinity;
  for (const k of info.kinds) {
    const list = ptsBefore.get(k.name);
    if (!list || list.length !== k.count) fail(`${file}: kind ${k.name} has ${list?.length ?? 0} instances, the recipe placed ${k.count}`);
    const T = doc.getRoot().listNodes().find((n) => n.getName() === k.name).getExtension('EXT_mesh_gpu_instancing').getAttribute('TRANSLATION');
    for (let i = 0, t = []; i < T.getCount(); i++) {
      T.getElement(i, t); // where the instance stands (its origin), island space
      lowest = Math.min(lowest, t[1]);
      for (const [x, z, r] of info.plots) clear = Math.min(clear, Math.hypot(t[0] - x, t[2] - z) - r);
    }
  }
  if (clear < 0) fail(`${file}: an instance stands ${(-clear).toFixed(2)} inside a plot`);
  if (lowest < info.sea + 0.2) fail(`${file}: an instance stands at ${lowest.toFixed(2)}, the sea is at ${info.sea}`);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  dropOrphanInstancing(doc);
  await io.write(path, doc);
  const bytes = statSync(path).size;
  const read = await io.read(path);
  const back = measure(read, file, SCATTER_MATERIAL);
  if (back.tris !== raw.tris || back.drawCalls !== raw.drawCalls) fail(`${file}: compression changed the file: ${JSON.stringify(raw)} -> ${JSON.stringify(back)}`);
  const ptsAfter = instancePoints(read);
  for (const [name, list] of ptsAfter) {
    const was = ptsBefore.get(name);
    if (!was || was.length !== list.length) fail(`${file}: instanced node ${name} changed`);
    list.forEach((p, i) => {
      const d = Math.hypot(p[0] - was[i][0], p[1] - was[i][1], p[2] - was[i][2]);
      if (d > 5e-3) fail(`${file}: ${name} instance ${i} moved ${d.toFixed(4)} (order or placement changed)`);
    });
  }
  if (bytes > SCATTER_BUDGET.bytes) fail(`${file} bytes ${bytes} > ${SCATTER_BUDGET.bytes}`);
  console.log(`${file}: ${info.kinds.length} kinds, ${instances} instances, ${info.kinds.reduce((n, k) => n + k.count * k.tris, 0)} triangles drawn, ${before} -> ${bytes} bytes`);
  return { file, bytes, kinds: info.kinds, placed: info.placed, clear: Math.round(clear * 100) / 100, lowest: Math.round(lowest * 100) / 100 };
}

const terrain = await packTerrain(sidecar['@terrain']);
const scatter = await packScatter(sidecar['@scatter']);
const files = Object.fromEntries(Object.entries(old.files).filter(([k]) => k !== 'base')); // other sessions add their own
const manifest = { version: 2, slots: old.slots, files, terrain, scatter };
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
const base = join(DIR, 'base.glb');
if (existsSync(base)) {
  unlinkSync(base);
  console.log(`deleted ${base}: the ground is terrain.glb now`);
}
unlinkSync(sidecarPath);
console.log(`wrote ${manifestPath}: version 2, files ${Object.keys(manifest.files).join(', ')} + terrain + scatter`);
