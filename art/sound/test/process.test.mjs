import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSpec, ALLOWED_LICENSES, SOUND_IDS } from '../lib/spec.mjs';
import { ffmpeg, measure, processSfx, processLoop, seamCheck } from '../lib/audio.mjs';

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

  it('limits a peaky effect of 400 ms or more up to the loudness target, peak still <= -3 dBTP', async () => {
    // A 5 ms full-level slice of the fixture over a 0.9 s bed of it 20 dB down: the
    // slice sets the peak, the bed sets the loudness, so linear gain alone stops far
    // under -18 LUFS (peak-limited) and the limiter path must engage.
    const peaky = join(dir, 'peaky.wav');
    await ffmpeg([
      '-stream_loop', '-1', '-i', fixture, '-i', fixture,
      '-filter_complex', '[0:a]atrim=end=0.9,volume=-20dB[bed];[1:a]atrim=start=0.02:end=0.025,asetpts=PTS-STARTPTS,adelay=300:all=1[hit];[bed][hit]amix=inputs=2:normalize=0:duration=longest[out]',
      '-map', '[out]', '-ar', '44100', peaky,
    ]);
    const out = join(dir, 'peaky.mp3');
    const info = await processSfx({ inputs: [{ path: peaky }] }, { lufs: -18, tolerance: 2, truePeak: -3, bitrate: 128, minLoudnessSec: 0.4 }, out);
    const m = await measure(out);
    expect(m.durationSec).toBeGreaterThanOrEqual(0.4);
    expect(info.limiter).toBeTruthy();
    expect(Math.abs(m.lufsMmax - -18)).toBeLessThanOrEqual(2);
    expect(m.truePeakDb).toBeLessThanOrEqual(-3);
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
    // No click and no level hole at the seam.
    const seam = await seamCheck(out);
    expect(seam.wrapStep).toBeLessThanOrEqual(1.5 * seam.localStep);
    expect(seam.edgeDipDb).toBeLessThan(10);
  });

  it('seam check reports a level hole next to the seam', async () => {
    // 3 s of the repeated fixture, then 2 s of it 30 dB quieter: the quiet end sits
    // right before the seam, so the loop restarts out of a hole.
    const bed = join(dir, 'hole.wav');
    await ffmpeg([
      '-stream_loop', '-1', '-i', fixture, '-stream_loop', '-1', '-i', fixture,
      '-filter_complex', '[0:a]atrim=end=3[a];[1:a]atrim=end=2,asetpts=PTS-STARTPTS,volume=-30dB[b];[a][b]concat=n=2:v=0:a=1[out]',
      '-map', '[out]', '-ar', '44100', bed,
    ]);
    const out = join(dir, 'hole.mp3');
    await processLoop({ inputs: [{ path: bed }] }, { lufs: -28, crossfadeMs: 500, bitrate: 160 }, out);
    const seam = await seamCheck(out);
    expect(seam.edgeDipDb).toBeGreaterThan(10);
  });
});
