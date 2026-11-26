// Reads and checks art/sound/sounds.yaml (the source list for every sound candidate).
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const here = dirname(fileURLToPath(import.meta.url));

export const SPEC_PATH = join(here, '..', 'sounds.yaml');
export const CACHE_DIR = join(homedir(), '.cache', 'chemimon-sound');
export const SRC_DIR = join(CACHE_DIR, 'src');
export const CANDIDATES_DIR = join(CACHE_DIR, 'candidates');

export const ALLOWED_LICENSES = ['CC0', 'CC-BY 3.0', 'CC-BY 4.0'];

export const SOUND_IDS = [
  'ui-click', 'panel-open', 'panel-close', 'tab-switch', 'error', 'monster-tap',
  'extractor-claim', 'breed-start', 'breed-no-reaction', 'breed-ready', 'breed-collect',
  'discovery-new', 'discovery-first', 'coins-gain', 'coins-spend', 'order-deliver',
  'expedition-send', 'expedition-return', 'craft-start', 'craft-done', 'lab-buy',
  'quest-complete', 'camera-whoosh', 'ambience-island', 'music-main',
];

export function loadSpec(path = SPEC_PATH) {
  const spec = parse(readFileSync(path, 'utf8'));
  for (const s of spec.sounds) {
    s.target = { ...spec.targets[s.target ?? s.kind] };
  }
  return spec;
}

/** Every downloadable part of a candidate: the main source plus any mix layers. */
export function partsOf(candidate) {
  return [candidate, ...(candidate.mix ?? [])];
}

/** Folder name in the cache for one OpenGameArt page. */
export function ogaSlug(page) {
  return new URL(page).pathname.replace(/^\/content\//, '').replace(/[^a-z0-9._-]+/gi, '_');
}

/** Absolute path in the cache of the audio file a part points at. */
export function resolvePart(part) {
  if (part.source === 'kenney') {
    return join(SRC_DIR, 'kenney', 'x', part.pack, part.file);
  }
  if (part.source === 'oga') {
    const dir = join(SRC_DIR, 'oga', ogaSlug(part.page));
    const name = decodeURIComponent(new URL(part.url).pathname.split('/').pop());
    if (name.toLowerCase().endsWith('.zip')) return join(dir, 'x', part.file);
    return join(dir, name);
  }
  throw new Error(`unknown source ${part.source}`);
}
