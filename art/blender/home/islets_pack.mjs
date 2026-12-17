// islets_pack.mjs IN.glb OUT.glb: meshopt-compresses the floating islands the way pack.mjs does the ground, and checks
// that the five nodes the game moves are still there.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
const [src, out] = process.argv.slice(2);
if (!src || !out) throw new Error('usage: node islets_pack.mjs IN.glb OUT.glb');
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src);
const names = doc.getRoot().listNodes().map((n) => n.getName());
for (const n of ['ride_a', 'ride_b', 'ride_c', 'steps', 'sails']) if (!names.includes(n)) throw new Error(`${src} has no node ${n}`);
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await io.write(out, doc);
if (statSync(out).size > 400_000) throw new Error(`${out} is ${statSync(out).size} bytes, budget 400000`);
console.log('ISLETS', statSync(src).size, '->', statSync(out).size, 'bytes');
