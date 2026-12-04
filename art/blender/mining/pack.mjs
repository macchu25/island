// Mining island pack: meshopt-compresses the mine files written by `build.py -- --mine ID --out DIR` and writes
// DIR/manifest.json with the measured numbers.
//
//   node art/blender/mining/pack.mjs [DIR]        (pnpm mining:pack)
//
// Reads DIR/sidecar.json (per mine: glow points and the measured yard height, written by Blender) and the
// DIR/<mine>.glb files it names. A mine already in manifest.json and not in the sidecar keeps its entry, so one
// mine can be rebuilt without the others. Deletes sidecar.json at the end: run the Blender export again before
// packing a mine again.
import { existsSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const DIR = resolve(process.argv[2] ?? 'apps/web/public/assets/mining');
const BUDGET = { tris: 20000, bytes: 500_000, drawCalls: 6, yardTop: 0.1 };
const GLOW_KINDS = ['lantern', 'fire'];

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
      if (!/^(slot:[a-z-]+|glow:(lantern|fire))$/.test(name)) fail(`${file}: material "${name}" is not a slot or a lantern/fire glow`);
      if (name.startsWith('slot:') && !prim.getAttribute('TEXCOORD_0')) fail(`${file}: ${name} lost TEXCOORD_0`);
      if (!prim.getAttribute('COLOR_0')) fail(`${file}: ${name} lost COLOR_0 (tint)`);
    }
  }
  return { tris, drawCalls, nodes: root.listNodes().map((n) => n.getName()).sort() };
}

for (const [id, info] of Object.entries(sidecar)) {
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
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await io.write(path, doc);
  const bytes = statSync(path).size;
  const back = measure(await io.read(path), file);
  if (back.tris !== raw.tris || back.drawCalls !== raw.drawCalls || back.nodes.join() !== raw.nodes.join()) {
    fail(`${file}: compression changed the file: ${JSON.stringify(raw)} -> ${JSON.stringify(back)}`);
  }
  for (const g of info.glows) if (!GLOW_KINDS.includes(g.kind)) fail(`${file}: glow kind ${g.kind}`);
  const entry = { file, tris: back.tris, bytes, drawCalls: back.drawCalls, glows: info.glows, yardTop: info.yardTop };
  for (const [k, max] of Object.entries(BUDGET)) if (entry[k] > max) fail(`${file} ${k} ${entry[k]} > ${max}`);
  manifest.files[id] = entry;
  console.log(`${file}: ${back.tris} triangles, ${back.drawCalls} draw calls, ${before} -> ${bytes} bytes, nodes ${back.nodes.join(' ')}`);
}

writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
unlinkSync(sidecarPath);
console.log(`wrote ${manifestPath}: ${Object.keys(manifest.files).join(', ')}`);
