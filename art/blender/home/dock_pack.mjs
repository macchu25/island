// dock_pack.mjs DIR ASSETS: meshopt-compresses DIR/dock.glb (art/blender/home/dock.py) into ASSETS/dock.glb the way
// pack.mjs does the ground, and enters it in ASSETS/manifest.json as files.dock with the lantern glows of DIR/dock.json.
// With that entry the game draws the file on the dock's plot and no stand-in.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [dir, assets] = process.argv.slice(2);
if (!dir || !assets) throw new Error('usage: node dock_pack.mjs DIR ASSETS');
const MAX = { tris: 20_000, drawCalls: 6, bytes: 260_000 };
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(join(dir, 'dock.glb'));
const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
for (const p of prims) {
  const name = p.getMaterial()?.getName() ?? '';
  if (!/^slot:|^glow:lantern$/.test(name)) throw new Error(`dock.glb uses the material "${name}": only the island's slots and the lantern glow`);
}
const tris = prims.reduce((s, p) => s + p.getIndices().getCount() / 3, 0);
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
const out = join(assets, 'dock.glb');
await io.write(out, doc);
const entry = { file: 'dock.glb', tris, bytes: statSync(out).size, drawCalls: prims.length, glows: JSON.parse(readFileSync(join(dir, 'dock.json'), 'utf8')).glows };
for (const k of Object.keys(MAX)) if (entry[k] > MAX[k]) throw new Error(`dock.glb: ${k} ${entry[k]}, budget ${MAX[k]}`);
const manifestPath = join(assets, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
manifest.files = { ...manifest.files, dock: entry };
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`); // as pack.mjs writes it: other sessions add entries to this file
console.log('DOCK', JSON.stringify({ ...entry, glows: entry.glows.length }));
