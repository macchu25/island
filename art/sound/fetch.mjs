#!/usr/bin/env node
// Downloads every source listed in sounds.yaml into ~/.cache/chemimon-sound/src and
// checks the licence of each one:
//   Kenney: the pack's License.txt must say CC0.
//   OpenGameArt: the live page must list the elected licence, credit the author, and
//   attach the file. A failed check stops the run.
// Downloads are cached: a file already on disk is not fetched again.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { loadSpec, partsOf, resolvePart, ogaSlug, SRC_DIR, ALLOWED_LICENSES } from './lib/spec.mjs';
import { parseOgaPage, authorMatches, sameUrl } from './lib/oga.mjs';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const problems = [];
const warnings = [];

async function get(url, headers = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA, ...headers }, redirect: 'follow' });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return res;
    } catch (err) {
      if (attempt >= 3) throw err;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
}

function unzip(zip, dest) {
  mkdirSync(dest, { recursive: true });
  execFileSync('unzip', ['-qo', zip, '-d', dest]);
}

// Kenney: page -> data-download-id -> /download-link/<id> (needs the page's session cookie
// and Referer) -> signed zip URL.
async function fetchKenneyPack(pack) {
  const dir = join(SRC_DIR, 'kenney');
  const zip = join(dir, `${pack}.zip`);
  const x = join(dir, 'x', pack);
  if (!existsSync(zip)) {
    const pageUrl = `https://kenney.nl/assets/${pack}`;
    const page = await get(pageUrl);
    const cookie = page.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const id = ((await page.text()).match(/data-download-id='([0-9a-f]+)'/) || [])[1];
    if (!id) throw new Error(`no download id on ${pageUrl}`);
    const link = await (await get(`https://kenney.nl/download-link/${id}`, { cookie, referer: pageUrl })).json();
    if (!link.url) throw new Error(`no signed link for ${pack}: ${JSON.stringify(link)}`);
    const body = Buffer.from(await (await get(link.url, { cookie, referer: pageUrl })).arrayBuffer());
    mkdirSync(dir, { recursive: true });
    writeFileSync(zip, body);
    console.log(`kenney  ${pack}: downloaded ${(body.length / 1024) | 0} KB`);
  }
  if (!existsSync(x)) unzip(zip, x);
  const licenseFile = join(x, 'License.txt');
  const license = existsSync(licenseFile) ? readFileSync(licenseFile, 'utf8') : '';
  if (!/Creative Commons Zero, CC0/.test(license)) problems.push(`kenney ${pack}: License.txt does not say CC0`);
  return { license: 'CC0', licenseFile };
}

async function fetchOgaPage(page) {
  const html = await (await get(page)).text();
  const info = parseOgaPage(html);
  const dir = join(SRC_DIR, 'oga', ogaSlug(page));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'page.json'), JSON.stringify({ page, ...info, checkedAt: new Date().toISOString() }, null, 2));
  return info;
}

async function fetchOgaFile(part) {
  const name = decodeURIComponent(new URL(part.url).pathname.split('/').pop());
  const dir = join(SRC_DIR, 'oga', ogaSlug(part.page));
  const dest = join(dir, name);
  if (!existsSync(dest)) {
    const body = Buffer.from(await (await get(part.url)).arrayBuffer());
    writeFileSync(dest, body);
    console.log(`oga     ${ogaSlug(part.page)}/${name}: downloaded ${(body.length / 1024) | 0} KB`);
  }
  if (name.toLowerCase().endsWith('.zip') && !existsSync(join(dir, 'x'))) unzip(dest, join(dir, 'x'));
}

const spec = loadSpec();
const parts = spec.sounds.flatMap((s) => s.candidates.flatMap((c) => partsOf(c).map((p) => ({ id: s.id, ...p }))));
const manifest = { kenney: {}, oga: {} };

for (const pack of new Set(parts.filter((p) => p.source === 'kenney').map((p) => p.pack))) {
  manifest.kenney[pack] = await fetchKenneyPack(pack);
}

const pages = new Map();
for (const p of parts.filter((q) => q.source === 'oga')) {
  if (!pages.has(p.page)) {
    pages.set(p.page, await fetchOgaPage(p.page));
    manifest.oga[p.page] = pages.get(p.page);
  }
  const info = pages.get(p.page);
  const where = `${p.id}: ${p.page}`;
  if (!ALLOWED_LICENSES.includes(p.license)) problems.push(`${where}: licence ${p.license} is not allowed`);
  if (!info.licenses.includes(p.license)) problems.push(`${where}: page lists [${info.licenses.join(', ')}], not ${p.license}`);
  if (!info.files.some((f) => sameUrl(f, p.url))) problems.push(`${where}: ${p.url} is not attached to the page`);
  if (!authorMatches(p.author, info)) problems.push(`${where}: author "${p.author}" matches neither submitter "${info.author}" nor the notice`);
  if (p.attribution && !info.notice.replace(/\s+/g, ' ').includes(p.attribution.replace(/\s+/g, ' '))) {
    warnings.push(`${where}: attribution text differs from the page notice "${info.notice}"`);
  }
  if (p.license !== 'CC0' && !p.attribution && !info.notice) warnings.push(`${where}: CC-BY with no notice; credit "${p.author}"`);
  await fetchOgaFile(p);
}

for (const p of parts) {
  const path = resolvePart(p);
  if (!existsSync(path)) problems.push(`${p.id}: missing file ${path}`);
}

mkdirSync(dirname(join(SRC_DIR, 'manifest.json')), { recursive: true });
writeFileSync(join(SRC_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));

for (const w of warnings) console.warn(`warning: ${w}`);
console.log(`checked ${Object.keys(manifest.kenney).length} Kenney packs and ${pages.size} OpenGameArt pages for ${parts.length} parts`);
if (problems.length) {
  for (const p of problems) console.error(`problem: ${p}`);
  process.exit(1);
}
