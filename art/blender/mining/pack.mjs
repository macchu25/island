// Mining island pack: meshopt-compresses the mine files written by `build.py -- --mine ID --out DIR` and the
// terrain written by `terrain.py -- --out DIR`, and writes DIR/manifest.json with the measured numbers.
//
//   node art/blender/mining/pack.mjs [DIR]        (pnpm mining:pack)
//
// Reads DIR/sidecar.json (per mine: glow points, the measured yard height, the crate point and, for a mine module, its
// motions, state parts, vapours and highest point; written by Blender) and the
// DIR/<mine>.glb files it names. A mine already in manifest.json and not in the sidecar keeps its entry, so one
// mine can be rebuilt without the others. Deletes sidecar.json at the end: run the Blender export again before
// packing a mine again.
import { existsSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Logger, MathUtils, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const DIR = resolve(process.argv[2] ?? 'apps/web/public/assets/mining');
const BUDGET = { tris: 20000, bytes: 500_000, drawCalls: 10, yardTop: 0.1 };
const GLOW_KINDS = ['lantern', 'fire'];
// The game's own assets: a test mine (id starting with _) is never packed into it.
const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../apps/web/public/assets/mining');
// What a mine file's motions, state parts and vapours may say (apps/web/src/mining/manifest.ts reads the same).
const MOTION_KINDS = ['slide', 'loop', 'spin', 'sway'];
const VAPOUR_KINDS = ['cold', 'hot'];
const WHEN = /^!?(lab|trip|trip:[a-z0-9_-]+)$/;
// The island's ground (design 6.5): one file in island space.
const TERRAIN_BUDGET = { tris: 40000, bytes: 1_500_000, drawCalls: 8 };
const MINE_MATERIAL = /^(slot:[a-z-]+|glow:(lantern|fire)|water)$/;
const TERRAIN_MATERIAL = /^(look:terrain|water|slot:[a-z-]+|glow:lantern)$/;
// Plants and stones: one GPU-instanced node per kind.
const SCATTER_BUDGET = { bytes: 600_000, kinds: 14 };
const SCATTER_MATERIAL = /^(slot:[a-z-]+|flat:[a-z-]+)$/;
// The crates of a finished trip (apps/web/src/mining/Sites.tsx: a stack 1.3 wide, 0.7 deep) stand around the crate
// point: half sizes of the rectangle that must be flat, and the highest vertex allowed inside it.
const CRATE_HALF = { x: 0.75, z: 0.45 };
const CRATE_MAX_Y = 0.1;

function fail(msg) {
  console.error(`mining:pack: ${msg}`);
  process.exit(1);
}

const sidecarPath = join(DIR, 'sidecar.json');
if (!existsSync(sidecarPath)) fail(`${sidecarPath} is missing: run the Blender export first (art/blender/mining/build.py)`);
const sidecar = JSON.parse(readFileSync(sidecarPath, 'utf8'));
const manifestPath = join(DIR, 'manifest.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { version: 1, files: {} };

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** Triangles stored, primitives (draw calls) and the per-primitive checks of one document. */
function measure(doc, file, allowed = MINE_MATERIAL) {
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

/**
 * Highest vertex of the file inside a rectangle of site space (three.js axes). Vertices only: the grounds of a mine
 * are fine grids, so a raised face without a vertex in a 1.5 x 0.9 rectangle does not occur.
 */
function topInside(doc, x0, x1, z0, z1) {
  let top = 0;
  const p = [0, 0, 0];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, p);
        const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
        const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
        const z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
        if (x >= x0 && x <= x1 && z >= z0 && z <= z1) top = Math.max(top, y);
      }
    }
  }
  return top;
}

const finite = (...xs) => xs.every((x) => typeof x === 'number' && Number.isFinite(x));
const vec3 = (v) => Array.isArray(v) && v.length === 3 && finite(...v);

/**
 * The motions, state parts and vapours of a mine module and its highest point, checked: each node is a node of its
 * own in the file with a mesh, each kind and `when` is one the game reads, every number is finite.
 */
function mineParts(info, doc, file) {
  const meshNodes = new Set(doc.getRoot().listNodes().filter((n) => n.getMesh()).map((n) => n.getName()));
  const named = new Set();
  const node = (name, what) => {
    if (typeof name !== 'string' || !meshNodes.has(name)) fail(`${file}: ${what} names node ${JSON.stringify(name)}, not a mesh node of the file`);
    if (named.has(name)) fail(`${file}: node ${name} is named by two entries`);
    named.add(name);
  };
  const when = (w, what) => {
    if (w !== undefined && !(typeof w === 'string' && WHEN.test(w))) fail(`${file}: ${what}: when ${JSON.stringify(w)}`);
  };
  for (const list of [info.motions, info.states, info.vapours, info.glows]) {
    if (list && (!Array.isArray(list) || list.length > 64)) fail(file + ": invalid effect list");
  }
  const motions = info.motions ?? [];
  for (const m of motions) {
    node(m.node, 'a motion');
    if (!MOTION_KINDS.includes(m.kind)) fail(`${file}: motion ${m.node}: kind ${m.kind}`);
    if (!vec3(m.a) || !vec3(m.b) || Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1], m.b[2] - m.a[2]) <= 0.01) fail(`${file}: motion ${m.node}: ends ${JSON.stringify([m.a, m.b])}`);
    if (!finite(m.period) || m.period < 0.5 || m.period > 120) fail(`${file}: motion ${m.node}: period ${m.period}`);
    if (m.phase !== undefined && (!finite(m.phase) || m.phase < 0 || m.phase > 1)) fail(`${file}: motion ${m.node}: phase ${m.phase}`);
    if (m.kind === 'sway' ? !(finite(m.angle) && m.angle !== 0 && Math.abs(m.angle) <= 0.6) : m.angle !== undefined) fail(`${file}: motion ${m.node}: angle ${m.angle}`);
  }
  const states = info.states ?? [];
  for (const st of states) {
    node(st.node, 'a state part');
    if (st.when === undefined) fail(`${file}: state ${st.node} has no when`);
    when(st.when, `state ${st.node}`);
  }
  const vapours = info.vapours ?? [];
  for (const v of vapours) {
    if (!VAPOUR_KINDS.includes(v.kind) || !finite(v.x, v.y, v.z, v.r, v.h) || v.r <= 0 || v.r > 6 || v.h <= 0 || v.h > 12) fail(`${file}: vapour ${JSON.stringify(v)}`);
    when(v.when, 'a vapour');
  }
  for (const g of info.glows) when(g.when, 'a glow');
  if (info.top !== undefined && !finite(info.top)) fail(`${file}: top ${info.top}`);
  const out = {};
  if (info.motions) out.motions = motions;
  if (info.states) out.states = states;
  if (info.vapours) out.vapours = vapours;
  if (info.top !== undefined) out.top = info.top;
  return out;
}

/** Every vertex of the file within `r` of (x, z), as heights (site space or island space: the file's own). */
function heightsNear(doc, x, z, r) {
  const out = [];
  const p = [0, 0, 0];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMaterial()?.getName() !== 'look:terrain') continue;
      const pos = prim.getAttribute('POSITION');
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, p);
        const wx = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
        const wy = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
        const wz = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
        if (Math.hypot(wx - x, wz - z) <= r) out.push(wy);
      }
    }
  }
  return out;
}

/** The island's ground: flat where the recipe says monsters and mines stand (checked on the exported file), in budget. */
async function packTerrain(info) {
  const file = info.file;
  const path = join(DIR, file);
  if (!existsSync(path)) fail(`${path} is missing`);
  const doc = await io.read(path);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) fail(`${file} is already compressed: run the Blender export again`);
  const before = statSync(path).size;
  for (const [x, y, z, r] of info.flat) {
    const hs = heightsNear(doc, x, z, r);
    if (hs.length === 0) fail(`${file}: no ground vertex within ${r} of (${x.toFixed(2)}, ${z.toFixed(2)}): the check would pass on nothing`);
    const off = hs.reduce((worst, h) => Math.max(worst, Math.abs(h - y)), 0);
    if (off > info.flatTol) fail(`${file}: the ground is ${off.toFixed(3)} off height ${y} within ${r} of (${x.toFixed(2)}, ${z.toFixed(2)})`);
  }
  // Where each site was built (x, z from the recipe's layout) and the height measured there on the exported file.
  const sites = {};
  for (const [id, [x, y, z]] of Object.entries(info.sites)) {
    const hs = heightsNear(doc, x, z, 1.0);
    if (hs.length === 0) fail(`${file}: no ground at site ${id}`);
    const measured = Math.round((hs.reduce((a, b) => a + b, 0) / hs.length) * 1000) / 1000;
    if (Math.abs(measured - y) > info.flatTol) fail(`${file}: site ${id} is at ${measured}, the layout says ${y}`);
    sites[id] = [x, measured, z];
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
  // The river's water surface: its highest and lowest point, from the exported mesh.
  const river = { top: -Infinity, mouth: Infinity };
  for (const node of read.getRoot().listNodes()) {
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      if (prim.getMaterial()?.getName() !== 'water') continue;
      const m = node.getWorldMatrix();
      const pos = prim.getAttribute('POSITION');
      for (let i = 0, p = []; i < pos.getCount(); i++) {
        pos.getElement(i, p);
        const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
        river.top = Math.max(river.top, y);
        river.mouth = Math.min(river.mouth, y);
      }
    }
  }
  const entry = { file, tris: back.tris, bytes, drawCalls: back.drawCalls, glows: [], sites, heights: info.heights, props: info.props, bridges: info.bridges, walk: info.walk };
  if (!(info.props?.clear >= 0.4)) fail(`${file}: a prop stands ${info.props?.clear} from a site edge`);
  if (Number.isFinite(river.top)) entry.river = { top: Math.round(river.top * 100) / 100, mouth: Math.round(river.mouth * 100) / 100 };
  for (const [k, max] of Object.entries(TERRAIN_BUDGET)) if (entry[k] > max) fail(`${file} ${k} ${entry[k]} > ${max}`);
  manifest.terrain = entry;
  console.log(`${file}: ${back.tris} triangles, ${back.drawCalls} draw calls, ${before} -> ${bytes} bytes, flat at ${info.flat.length} places`);
}

/**
 * World point of every instance of every instanced node, by node name: instance matrix x the centre of the mesh
 * bounds (the home island's pack uses the same point). The compression moves a mesh into a unit box and folds that
 * into the instance matrices, so raw translations change; this point does not.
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

/** Plants and stones: the kinds the recipe names, none on a site, none under water; instances unmoved by the compression. */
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
  let clear = Infinity;
  let lowest = Infinity;
  for (const k of info.kinds) {
    const list = ptsBefore.get(k.name);
    if (!list || list.length !== k.count) fail(`${file}: kind ${k.name} has ${list?.length ?? 0} instances, the recipe placed ${k.count}`);
    const T = doc.getRoot().listNodes().find((n) => n.getName() === k.name).getExtension('EXT_mesh_gpu_instancing').getAttribute('TRANSLATION');
    for (let i = 0, t = []; i < T.getCount(); i++) {
      T.getElement(i, t); // where the instance stands (its origin), island space
      lowest = Math.min(lowest, t[1]);
      for (const [x, z, r] of info.sites) clear = Math.min(clear, Math.hypot(t[0] - x, t[2] - z) - r);
    }
  }
  if (clear < 0) fail(`${file}: an instance stands ${(-clear).toFixed(2)} inside a site`);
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
  manifest.scatter = { file, bytes, kinds: info.kinds, placed: info.placed, clear: Math.round(clear * 100) / 100, lowest: Math.round(lowest * 100) / 100 };
  const drawn = info.kinds.reduce((n, k) => n + k.count * k.tris, 0);
  console.log(`${file}: ${info.kinds.length} kinds, ${info.kinds.reduce((n, k) => n + k.count, 0)} instances, ${drawn} triangles drawn, ${before} -> ${bytes} bytes`);
}

if (existsSync(PUBLIC_DIR) && realpathSync(DIR) === realpathSync(PUBLIC_DIR)) {
  const testId = Object.keys(sidecar).find(id => id.startsWith('_'));
  if (testId) fail(testId + ' is a test mine: it is never packed into ' + DIR);
}

for (const [id, info] of Object.entries(sidecar)) {
  if (id === '@terrain') {
    await packTerrain(info);
    continue;
  }
  if (id === '@scatter') {
    await packScatter(info);
    continue;
  }

  const file = `${id}.glb`;
  const path = join(DIR, file);
  if (!existsSync(path)) fail(`${path} is missing`);
  const doc = await io.read(path);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR)); // UVs outside [0, 1] stay float: expected, not reported
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) {
    fail(`${file} is already compressed: run the Blender export again`);
  }
  const before = statSync(path).size;
  const raw = measure(doc, file);
  const parts = mineParts(info, doc, file);
  // Measured on the exported file before compression (positions are still plain floats there).
  const c = info.crates;
  if (c) {
    if (![c.x, c.z].every(Number.isFinite)) fail(`${file}: crate point ${JSON.stringify(c)}`);
    const top = topInside(doc, c.x - CRATE_HALF.x, c.x + CRATE_HALF.x, c.z - CRATE_HALF.z, c.z + CRATE_HALF.z);
    if (top > CRATE_MAX_Y) fail(`${file}: the model reaches ${top.toFixed(3)} at its crate point (${c.x}, ${c.z}); the crates would stand inside it`);
  }
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await io.write(path, doc);
  const bytes = statSync(path).size;
  const read = await io.read(path);
  const back = measure(read, file);
  if (back.tris !== raw.tris || back.drawCalls !== raw.drawCalls || back.nodes.join() !== raw.nodes.join()) {
    fail(`${file}: compression changed the file: ${JSON.stringify(raw)} -> ${JSON.stringify(back)}`);
  }
  for (const g of info.glows) if (!GLOW_KINDS.includes(g.kind)) fail(`${file}: glow kind ${g.kind}`);
  const entry = { file, tris: back.tris, bytes, drawCalls: back.drawCalls, glows: info.glows, yardTop: info.yardTop, ...(c ? { crates: { x: c.x, z: c.z } } : {}), ...parts };
  for (const [k, max] of Object.entries(BUDGET)) if (entry[k] > max) fail(`${file} ${k} ${entry[k]} > ${max}`);
  manifest.files[id] = entry;
  console.log(`${file}: ${back.tris} triangles, ${back.drawCalls} draw calls, ${before} -> ${bytes} bytes, nodes ${back.nodes.join(' ')}`);
}

writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
unlinkSync(sidecarPath);
console.log(`wrote ${manifestPath}: ${Object.keys(manifest.files).join(', ')}${manifest.terrain ? ' + terrain' : ''}${manifest.scatter ? ' + scatter' : ''}`);
