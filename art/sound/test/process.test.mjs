import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSpec, ALLOWED_LICENSES, SOUND_IDS } from '../lib/spec.mjs';
import { ffmpeg, measure, processSfx, processLoop } from '../lib/audio.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = join(here, 'fixtures', 'kenney-interface-confirmation_001.ogg');

describe('sounds.yaml', () => {
  let spec;
  beforeAll(() => {
    spec = loadSpec();
  });

  it('lists exactly the 25 ids, in order', () => {
    expect(spec.sounds.map((s) => s.id)).toEqual(SOUND_IDS);
  });

  it('has 3 candidates per id, each with an allowed license, author, page and reason', () => {
    for (const s of spec.sounds) {
      expect(s.candidates, s.id).toHaveLength(3);
      for (const c of s.candidates) {
        const parts = [c, ...(c.mix ?? [])];
        for (const p of parts) {
          expect(ALLOWED_LICENSES, `${s.id}: ${p.file ?? p.url}`).toContain(p.license);
          expect(p.author, s.id).toBeTruthy();
          expect(p.page, s.id).toMatch(/^https:\/\/(kenney\.nl|opengameart\.org)\//);
        }
        expect(c.reason, s.id).toBeTruthy();
      }
    }
  });

  it('marks music-main and ambience-island as loops, everything else as sfx', () => {
    for (const s of spec.sounds) {
      const want = s.id === 'music-main' || s.id === 'ambience-island' ? 'loop' : 'sfx';
      expect(s.kind, s.id).toBe(want);
    }
  });
});

describe('process', () => {
  let dir;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'chemimon-sound-test-'));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('trims 200 ms of leading digital silence and keeps the true peak at or under -3 dBFS', async () => {
    const padded = join(dir, 'padded.wav');
    // 200 ms of digital silence before the fixture.
    await ffmpeg(['-i', fixture, '-af', 'adelay=200:all=1', '-ar', '44100', padded]);
    const before = await measure(padded);
    expect(before.leadingSilenceMs).toBeGreaterThan(190);

    const out = join(dir, 'out.mp3');
    await processSfx({ inputs: [{ path: padded }] }, { lufs: -18, truePeak: -3, bitrate: 128 }, out);
    expect(existsSync(out)).toBe(true);
    const m = await measure(out);
    expect(m.truePeakDb).toBeLessThanOrEqual(-3);
    expect(m.leadingSilenceMs).toBeLessThan(10);
    expect(m.sampleRate).toBe(44100);
    expect(m.durationSec).toBeGreaterThan(0.1);
  });

  it('builds a loop of length L - X with the integrated loudness on target', async () => {
    const out = join(dir, 'loop.mp3');
    // The fixture repeated to about 4.5 s gives a non-silent bed to loop.
    const info = await processLoop(
      { inputs: [{ path: fixture, loop: true }], duration: 4 },
      { lufs: -28, tolerance: 1.5, crossfadeMs: 500, bitrate: 160 },
      out,
    );
    const m = await measure(out);
    expect(m.durationSec).toBeGreaterThan(3.4);
    expect(m.durationSec).toBeLessThan(3.65);
    expect(Math.abs(m.lufsI - -28)).toBeLessThanOrEqual(1.5);
    // The decoded MP3 has exactly the built length: no padding samples at the seam.
    expect(m.frames).toBe(info.frames);
  });
});
