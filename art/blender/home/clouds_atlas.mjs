// clouds_atlas.mjs DIR OUT.webp: puts the eight pictures of clouds.py into one atlas, 2 columns and 4 rows.
// Where a cloud is fully clear its colour is set to the cloud's own pale tone, so filtering never pulls in black.
import { createRequire } from 'node:module';
import { readdirSync, statSync } from 'node:fs';
const root = new URL('../../../', import.meta.url);
const store = readdirSync(new URL('node_modules/.pnpm/', root)).find((d) => d.startsWith('sharp@'));
const sharp = createRequire(new URL(`node_modules/.pnpm/${store}/node_modules/sharp/`, root))('sharp');
const [dir, out] = process.argv.slice(2);
if (!dir || !out) throw new Error('usage: node clouds_atlas.mjs DIR OUT.webp');
const W = 512, H = 256, COLS = 2, ROWS = 4;
const cells = [];
for (let i = 0; i < COLS * ROWS; i++) {
  const { data } = await sharp(`${dir}/cloud_${i}.png`).resize(W, H).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let edge = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = 4 * (y * W + x);
    if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) { edge = Math.max(edge, data[p + 3]); data[p + 3] = 0; }
    if (data[p + 3] < 6) { data[p] = 214; data[p + 1] = 219; data[p + 2] = 234; data[p + 3] = 0; }
  }
  if (edge > 40) throw new Error(`cloud_${i}.png is cut off at the picture's border (alpha ${edge})`);
  cells.push({ input: data, raw: { width: W, height: H, channels: 4 }, left: (i % COLS) * W, top: Math.floor(i / COLS) * H });
}
const raw = await sharp({ create: { width: W * COLS, height: H * ROWS, channels: 4, background: { r: 214, g: 219, b: 234, alpha: 0 } } }).composite(cells).raw().toBuffer();
// composite() may drop the colour of clear pixels: put it back
for (let p = 0; p < raw.length; p += 4) if (raw[p + 3] === 0) { raw[p] = 214; raw[p + 1] = 219; raw[p + 2] = 234; }
await sharp(raw, { raw: { width: W * COLS, height: H * ROWS, channels: 4 } }).webp({ quality: 84, alphaQuality: 88, exact: true }).toFile(out);
console.log('CLOUDS', out, statSync(out).size, 'bytes');
