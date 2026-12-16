// Island C module pack: meshopt-compresses the files written by `build.py --modules DIR` and writes
// DIR/manifest.json with the measured numbers.
//
//   node art/blender/island_c/pack.mjs [DIR]        (pnpm island-c:pack)
//
// Reads DIR/{base,breeding,metal,scatter}.glb and DIR/glows.json (glow points and the expected scatter
// instance order from Blender), rewrites each .glb in place with EXT_meshopt_compression (keeps
// EXT_mesh_gpu_instancing), checks the budgets, writes manifest.json and deletes glows.json.
// Run the Blender export again before packing again: glows.json is gone after a successful pack.
import { existsSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Logger, MathUtils, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const DIR = resolve(process.argv[2] ?? 'apps/web/public/assets/island-c');

// The game folder's manifest is version 2 and is written by art/blender/home/pack.mjs (pnpm home:pack): the ground
// is terrain.glb, not the corner's base.glb. Packing the corner export into that folder would overwrite it with a
// version 1 manifest that the game refuses. The corner recipe still packs into any other folder (its viewer).
if (existsSync(join(DIR, 'terrain.glb'))) {
  console.error(`island-c:pack: ${DIR} holds the home terrain (manifest version 2, written by pnpm home:pack). Refusing to overwrite it with the corner files; pack the corner export into another folder.`);
  process.exit(1);
}
const SLOTS = ['cobblestone', 'stone-slabs', 'grass', 'rock', 'brick', 'sandstone', 'brass', 'timber', 'plaster', 'slate-roof'];
const PLACES = ['breeding', 'metal'];
const BUDGET = {
  place: { tris: 20000, bytes: 500_000, drawCalls: 6 },
  base: { tris: 30000, bytes: 1_500_000 },
  scatter: { bytes: 300_000 },
  textures: 4_500_000,
};

function fail(msg) {
  console.error(`island-c:pack: ${msg}`);
  process.exit(1);
}

const sidecarPath = join(DIR, 'glows.json');
if (!existsSync(sidecarPath)) {
  fail(`${sidecarPath} is missing: run the Blender export first (build.py -- --modules ${DIR} --no-render)`);
}
const sidecar = JSON.parse(readFileSync(sidecarPath, 'utf8'));

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** Triangles stored, primitives (draw calls) and the per-primitive checks of one document. */
function measure(doc, file) {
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
      if (name.startsWith('slot:') && !prim.getAttribute('TEXCOORD_0')) fail(`${file}: ${name} lost TEXCOORD_0`);
      if (!prim.getAttribute('COLOR_0')) fail(`${file}: ${name} lost COLOR_0 (tint)`);
    }
  }
  return { tris, drawCalls };
}

/**
 * World point of every instance of every instanced node, by node name: instance matrix x the centre of the
 * mesh bounds. quantize() moves the mesh into a unit box and folds that transform into the instance matrices,
 * so raw translations change; this point does not. Equal lists before and after = same instances, same order.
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
      const m = MathUtils.compose(T ? T.getElement(i, []) : [0, 0, 0], R ? R.getElement(i, []) : [0, 0, 0, 1],
        S ? S.getElement(i, []) : [1, 1, 1], new Array(16));
      list.push([0, 1, 2].map((j) => m[j] * c[0] + m[4 + j] * c[1] + m[8 + j] * c[2] + m[12 + j]));
    }
    pts.set(n.getName(), list);
  }
  return pts;
}

/** Scatter, before compression: instance order is the shuffled order Blender wrote (first positions). */
function checkOrder(doc) {
  const nodes = new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n]));
  for (const [name, info] of Object.entries(sidecar.scatter)) {
    const tr = nodes.get(name)?.getExtension('EXT_mesh_gpu_instancing')?.getAttribute('TRANSLATION');
    if (!tr) fail(`scatter.glb has no instanced node ${name}`);
    info.first.forEach((p, i) => {
      const got = tr.getElement(i, []);
      if (got.some((v, j) => Math.abs(v - p[j]) > 1e-3)) fail(`scatter ${name}: instance ${i} is ${got}, expected ${p}`);
    });
  }
}

/**
 * quantize() gives each instanced node a new EXT_mesh_gpu_instancing property with corrected accessors; the
 * old property, detached from its node, still holds the old accessors and they would be written (about
 * 80 KB in scatter.glb). Dispose of them.
 */
function dropOrphanInstancing(doc) {
  for (const acc of doc.getRoot().listAccessors()) {
    const users = acc.listParents().filter((p) => p.propertyType !== 'Root');
    const orphan = users.every((p) => p.propertyType === 'InstancedMesh' && !p.listParents().some((q) => q.propertyType === 'Node'));
    if (orphan) acc.dispose();
  }
}

const out = {};
const report = [];
for (const key of ['base', ...PLACES, 'scatter']) {
  const file = `${key}.glb`;
  const path = join(DIR, file);
  const doc = await io.read(path);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR)); // UVs outside [0, 1] stay float: expected, not reported
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) {
    fail(`${file} is already compressed: run the Blender export again`);
  }
  const before = statSync(path).size;
  const raw = measure(doc, file);
  if (key === 'scatter') checkOrder(doc);
  const ptsBefore = instancePoints(doc);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  dropOrphanInstancing(doc);
  await io.write(path, doc);
  const bytes = statSync(path).size;
  // read the compressed file back: same triangles, same draw calls, instancing intact
  const back = await io.read(path);
  const m = measure(back, file);
  if (m.tris !== raw.tris || m.drawCalls !== raw.drawCalls) {
    fail(`${file}: compression changed tris ${raw.tris} -> ${m.tris} or draw calls ${raw.drawCalls} -> ${m.drawCalls}`);
  }
  // every instance at the same world point and in the same order as Blender wrote it
  const ptsAfter = instancePoints(back);
  if (ptsAfter.size !== ptsBefore.size) fail(`${file}: ${ptsBefore.size} instanced nodes became ${ptsAfter.size}`);
  let worst = 0;
  for (const [name, list] of ptsAfter) {
    const was = ptsBefore.get(name);
    if (!was || was.length !== list.length) fail(`${file}: instanced node ${name} changed`);
    list.forEach((p, i) => {
      const d = Math.hypot(p[0] - was[i][0], p[1] - was[i][1], p[2] - was[i][2]);
      worst = Math.max(worst, d);
      if (d > 5e-3) fail(`${file}: ${name} instance ${i} moved ${d.toFixed(4)} m (order or placement changed)`);
    });
  }
  if (ptsAfter.size) console.log(`${file}: instance points unchanged by compression (max ${worst.toExponential(2)} m)`);
  out[key] = { file, ...m, bytes, back };
  report.push({ file, tris: m.tris, drawCalls: m.drawCalls, bytesBefore: before, bytes });
}

// scatter: one EXT_mesh_gpu_instancing node per kind, every kind listed in glows.json
const kinds = [];
const nodes = new Map(
  out.scatter.back.getRoot().listNodes().filter((n) => n.getExtension('EXT_mesh_gpu_instancing')).map((n) => [n.getName(), n]),
);
for (const [name, info] of Object.entries(sidecar.scatter)) {
  const node = nodes.get(name);
  if (!node) fail(`scatter.glb has no instanced node ${name}`);
  const tr = node.getExtension('EXT_mesh_gpu_instancing').getAttribute('TRANSLATION');
  if (tr.getCount() !== info.count) fail(`scatter ${name}: ${tr.getCount()} instances, expected ${info.count}`);
  let tris = 0;
  for (const prim of node.getMesh().listPrimitives()) tris += prim.getIndices().getCount() / 3;
  kinds.push({ name, count: info.count, tris });
}
if (nodes.size !== kinds.length) fail(`scatter.glb has ${nodes.size} instanced nodes, glows.json lists ${kinds.length}`);

// budgets
for (const key of PLACES) {
  for (const [k, max] of Object.entries(BUDGET.place)) if (out[key][k] > max) fail(`${key}.glb ${k} ${out[key][k]} > ${max}`);
}
for (const [k, max] of Object.entries(BUDGET.base)) if (out.base[k] > max) fail(`base.glb ${k} ${out.base[k]} > ${max}`);
if (out.scatter.bytes > BUDGET.scatter.bytes) fail(`scatter.glb bytes ${out.scatter.bytes} > ${BUDGET.scatter.bytes}`);
let texBytes = 0;
for (const slot of SLOTS) {
  for (const f of [`${slot}.webp`, `${slot}@512.webp`, `${slot}_n.webp`, `${slot}_mr.webp`]) {
    const p = join(DIR, 'materials', f);
    if (!existsSync(p)) fail(`missing texture ${p}`);
    texBytes += statSync(p).size;
  }
}
if (texBytes > BUDGET.textures) fail(`textures ${texBytes} bytes > ${BUDGET.textures}`);

const entry = (key) => ({
  file: out[key].file,
  tris: out[key].tris,
  bytes: out[key].bytes,
  drawCalls: out[key].drawCalls,
  glows: sidecar.glows[key] ?? [],
});
const manifest = {
  version: 1,
  slots: SLOTS,
  files: { base: entry('base'), breeding: entry('breeding'), metal: entry('metal') },
  scatter: { file: out.scatter.file, bytes: out.scatter.bytes, kinds },
};
writeFileSync(join(DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
unlinkSync(sidecarPath);
console.table(report);
console.log(`textures: ${texBytes} bytes in ${SLOTS.length * 4} files`);
console.log(`scatter kinds: ${kinds.length}, instances: ${kinds.reduce((s, k) => s + k.count, 0)}`);
console.log(`wrote ${join(DIR, 'manifest.json')}`);
