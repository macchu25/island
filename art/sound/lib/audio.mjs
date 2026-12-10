// ffmpeg-static helpers: measure loudness and peaks, build effects and loops.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import ffmpegPath from 'ffmpeg-static';

const SR = 44100;
/** A sample counts as sound when its level is above this (dBFS). */
export const SILENCE_DB = -50;
/** Tails are cut only below this level, so reverb and decay survive. */
const TAIL_DB = -60;
/** Samples per MP3 frame (MPEG-1 Layer III) and ffmpeg libmp3lame's start delay. */
const MP3_FRAME = 1152;
const MP3_DELAY = 1105;

/** Removes everything before the first sample whose peak passes thresholdDb. */
const trimStart = (thresholdDb) =>
  `silenceremove=start_periods=1:start_threshold=${thresholdDb}dB:start_silence=0:detection=peak:window=0.002`;

export function ffmpeg(args, { stdout = false } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath, ['-hide_banner', '-nostdin', '-y', ...args]);
    const out = [];
    let err = '';
    p.stdout.on('data', (d) => stdout && out.push(d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => {
      if (code !== 0) reject(new Error(`ffmpeg ${args.join(' ')}\n${err.slice(-2000)}`));
      else resolve({ stderr: err, stdout: Buffer.concat(out) });
    });
  });
}

const num = (s) => {
  if (s === undefined || s === null) return null;
  const v = Number.parseFloat(s);
  return Number.isFinite(v) ? v : null;
};
const round = (v, d = 2) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

/**
 * Measures a file. Returns duration, leading silence, sample peak, true peak (dBTP),
 * integrated loudness (I), max momentary (M, 400 ms) and max short-term (S, 3 s) loudness.
 * Non-finite values (for example silence) come back as null, never as -Infinity.
 */
export async function measure(file) {
  const dec = await ffmpeg(['-i', file, '-f', 'f32le', '-acodec', 'pcm_f32le', '-'], { stdout: true });
  const fmt = dec.stderr.match(/Audio: [^\n]*?(\d+) Hz, (mono|stereo|[0-9.]+ channels|[^,\n]+)/);
  const sampleRate = fmt ? Number(fmt[1]) : null;
  const layout = fmt ? fmt[2] : 'mono';
  const channels = layout === 'mono' ? 1 : layout === 'stereo' ? 2 : Number.parseInt(layout, 10) || 2;
  const pcm = new Float32Array(dec.stdout.buffer, dec.stdout.byteOffset, Math.floor(dec.stdout.byteLength / 4));
  const frames = Math.floor(pcm.length / channels);
  const thr = 10 ** (SILENCE_DB / 20);
  let first = -1;
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) {
    const a = Math.abs(pcm[i]);
    if (a > peak) peak = a;
    if (first < 0 && a > thr) first = Math.floor(i / channels);
  }

  const lo = await ffmpeg(['-i', file, '-af', 'apad=pad_dur=3,ebur128=peak=true:framelog=info', '-f', 'null', '-']);
  let mMax = null;
  let sMax = null;
  for (const m of lo.stderr.matchAll(/M:\s*(-?[\d.]+|-inf|nan)\s+S:\s*(-?[\d.]+|-inf|nan)/g)) {
    const mv = num(m[1]);
    const sv = num(m[2]);
    if (mv !== null && mv > -120 && (mMax === null || mv > mMax)) mMax = mv;
    if (sv !== null && sv > -120 && (sMax === null || sv > sMax)) sMax = sv;
  }
  const summary = lo.stderr.slice(lo.stderr.lastIndexOf('Summary:'));
  const lufsI = num((summary.match(/I:\s*(-?[\d.]+|-inf|nan) LUFS/) || [])[1]);
  const truePeakDb = num((summary.match(/True peak:\s*Peak:\s*(-?[\d.]+|-inf|nan)/) || [])[1]);

  return {
    frames,
    durationSec: sampleRate ? round(frames / sampleRate, 3) : null,
    sampleRate,
    channels,
    leadingSilenceMs: first < 0 || !sampleRate ? null : round((first / sampleRate) * 1000, 1),
    samplePeakDb: peak > 0 ? round(20 * Math.log10(peak)) : null,
    truePeakDb: round(truePeakDb),
    lufsI: lufsI !== null && lufsI > -70 ? round(lufsI) : null,
    lufsMmax: round(mMax),
    lufsSmax: round(sMax),
    bytes: statSync(file).size,
  };
}

/**
 * Builds the ffmpeg input args and a filter graph that decodes every input, trims it,
 * applies its gain and delay, and mixes all of them into [mix].
 * inputs: [{ path, start?, end?, duration?, gain? (dB), delay? (ms), loop? }]
 */
function mixGraph(inputs, { channels, length }) {
  const args = [];
  const chains = [];
  const layout = channels === 1 ? 'mono' : 'stereo';
  inputs.forEach((inp, i) => {
    if (inp.loop) args.push('-stream_loop', '-1');
    args.push('-i', inp.path);
    const f = [];
    const start = inp.start ?? 0;
    const end = inp.end ?? (inp.duration !== undefined ? start + inp.duration : length !== undefined ? start + length : undefined);
    if (start || end !== undefined) f.push(`atrim=start=${start}${end !== undefined ? `:end=${end}` : ''}`);
    f.push('asetpts=PTS-STARTPTS');
    f.push(`aresample=${SR}`, `aformat=sample_fmts=fltp:sample_rates=${SR}:channel_layouts=${layout}`);
    if (inp.gain) f.push(`volume=${inp.gain}dB`);
    if (inp.delay) f.push(`adelay=${inp.delay}:all=1`);
    chains.push(`[${i}:a]${f.join(',')}[in${i}]`);
  });
  const labels = inputs.map((_, i) => `[in${i}]`).join('');
  const mix = inputs.length === 1 ? `${labels}anull[mix]` : `${labels}amix=inputs=${inputs.length}:normalize=0:duration=longest[mix]`;
  return { args, graph: [...chains, mix].join(';') };
}

/** The last JSON object ffmpeg printed to stderr (loudnorm print_format=json). */
const lastJson = (stderr) => JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1));

async function encodeMp3(src, gainDb, bitrate, channels, out, extra = []) {
  mkdirSync(dirname(out), { recursive: true });
  await ffmpeg([
    '-i', src,
    '-af', [`volume=${gainDb.toFixed(2)}dB`, ...extra].join(','),
    '-ar', String(SR), '-ac', String(channels),
    '-c:a', 'libmp3lame', '-b:a', `${bitrate}k`,
    out,
  ]);
}

/**
 * Builds one effect: mix inputs to mono, one linear gain, then cut silence at both
 * ends and fade the tail. The gain is chosen so max momentary loudness meets target.lufs without the
 * decoded MP3 true peak going over target.truePeak. Effects of at least
 * target.minLoudnessSec that the peak ceiling keeps under the loudness tolerance get a
 * gentle lookahead limiter instead (see below).
 * Returns { gainDb, peakLimited, limiter, tries }.
 */
export async function processSfx(candidate, target, out) {
  const tmp = mkdtempSync(join(tmpdir(), 'chemimon-sfx-'));
  try {
    const { args, graph } = mixGraph(candidate.inputs, { channels: 1 });
    // The cuts run after the gain, so "silence" means below SILENCE_DB in the final file.
    // Fade in first, then cut the head at SILENCE_DB, so the file starts on sound.
    // The tail is cut lower (TAIL_DB) to keep natural decay, then faded.
    const pre = candidate.fadeInMs ? `,afade=t=in:d=${candidate.fadeInMs / 1000}` : '';
    const cuts = [
      trimStart(SILENCE_DB), 'areverse', trimStart(TAIL_DB),
      `afade=t=in:d=${(candidate.fadeOutMs ?? 10) / 1000}`, 'areverse',
    ];
    const stage = join(tmp, 'stage.wav');
    await ffmpeg([...args, '-filter_complex', `${graph};[mix]anull${pre}[out]`, '-map', '[out]', '-c:a', 'pcm_f32le', stage]);

    const m = await measure(stage);
    if (m.lufsMmax === null || m.truePeakDb === null) throw new Error('input is silent');
    const loudGain = target.lufs - m.lufsMmax;
    const peakGain = target.truePeak - 1 - m.truePeakDb;
    let gainDb = Math.min(loudGain, peakGain);
    const peakLimited = peakGain < loudGain;
    // MP3 encoding moves both numbers a little (low-pass, overshoot), so measure the
    // decoded MP3 and correct: never above the peak ceiling, then as close to the loudness.
    let tries = 0;
    let last;
    for (;;) {
      tries++;
      await encodeMp3(stage, gainDb, target.bitrate, 1, out, cuts);
      const o = await measure(out);
      const overPeak = o.truePeakDb !== null && o.truePeakDb > target.truePeak - 0.1;
      const step = overPeak
        ? target.truePeak - 0.3 - o.truePeakDb
        : Math.min(target.lufs - o.lufsMmax, target.truePeak - 0.3 - o.truePeakDb);
      if ((!overPeak && Math.abs(step) <= 0.3) || tries >= 5) {
        last = o;
        break;
      }
      gainDb += step;
    }

    // Ruling R4: effects of at least target.minLoudnessSec must reach the loudness
    // target. When the peak ceiling stopped the linear gain short of it, raise the
    // gain and let a lookahead limiter hold the peaks: fast attack (1 ms), 50 ms
    // release, no auto level, delay compensated. The limit sits 1.5 dB under the
    // true-peak ceiling because MP3 encoding adds overshoot; it is lowered further
    // if the decoded MP3 still peaks over the ceiling.
    const linearGainDb = gainDb;
    let limiter = null;
    const minSec = target.minLoudnessSec ?? 0.4;
    if (peakLimited && last.durationSec >= minSec && last.lufsMmax < target.lufs - target.tolerance) {
      let pre = gainDb + (target.lufs - last.lufsMmax);
      let limitDb = target.truePeak - 1.5;
      let o;
      for (let i = 0; i < 8; i++) {
        tries++;
        const lim = `alimiter=limit=${(10 ** (limitDb / 20)).toFixed(4)}:attack=1:release=50:level=0:latency=1`;
        await encodeMp3(stage, pre, target.bitrate, 1, out, [lim, ...cuts]);
        o = await measure(out);
        const overPeak = o.truePeakDb !== null && o.truePeakDb > target.truePeak - 0.1;
        const loudErr = target.lufs - o.lufsMmax;
        if (!overPeak && Math.abs(loudErr) <= 0.5) break;
        if (overPeak) limitDb -= o.truePeakDb - target.truePeak + 0.3;
        else pre += loudErr;
      }
      gainDb = pre;
      limiter = { limitDb: round(limitDb), gainOverLinearDb: round(pre - linearGainDb), lufsBefore: last.lufsMmax };
    }
    return { gainDb: round(gainDb), peakLimited: peakLimited && !limiter, limiter, tries };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Builds one loop: mix inputs (stereo) for `duration` seconds (or the full main input,
 * capped at maxDuration), crossfade the seam (tail X ms equal-power faded over head X ms,
 * output = middle + seam, so length = L - X), then two-pass linear loudness
 * normalisation to target.lufs.
 * Returns { frames, lengthSec, gainDb, normalization, measuredI }.
 */
export async function processLoop(candidate, target, out) {
  const tmp = mkdtempSync(join(tmpdir(), 'chemimon-loop-'));
  try {
    let length = candidate.duration;
    if (length === undefined) {
      const src = await measure(candidate.inputs[0].path);
      length = src.durationSec - (candidate.inputs[0].start ?? 0);
    }
    if (target.maxDurationSec && length > target.maxDurationSec + (target.crossfadeMs ?? 500) / 1000) {
      length = target.maxDurationSec + (target.crossfadeMs ?? 500) / 1000;
    }
    const inputs = candidate.inputs.map((inp, i) => (i === 0 ? { ...inp, duration: length } : { ...inp, duration: inp.duration ?? length }));
    const { args, graph } = mixGraph(inputs, { channels: 2, length });
    const mixed = join(tmp, 'mixed.wav');
    // Cut silence at both ends of the bed (a song's quiet intro or end gap would
    // otherwise sit inside the loop as a hole).
    const edges = `${trimStart(TAIL_DB)},areverse,${trimStart(TAIL_DB)},areverse`;
    await ffmpeg([...args, '-filter_complex', `${graph};[mix]atrim=end=${length},${edges}[bed]`, '-map', '[bed]', '-c:a', 'pcm_f32le', mixed]);
    let bed = mixed;
    // Music: a quiet intro or a fade-out ending is not silence, but inside a loop it is
    // a dip. Cut both ends where the 100 ms RMS stays more than edgeBelowDb under the
    // track's own loudness, so the seam joins two parts at full level.
    if (target.edgeBelowDb) {
      const level = (await measure(mixed)).lufsI;
      const thr = round(level - target.edgeBelowDb, 1);
      const cut = `silenceremove=start_periods=1:start_threshold=${thr}dB:start_silence=0:detection=rms:window=0.1`;
      bed = join(tmp, 'bed.wav');
      await ffmpeg(['-i', mixed, '-af', `${cut},areverse,${cut},areverse`, '-c:a', 'pcm_f32le', bed]);
    }
    const bedFrames = (await measure(bed)).frames;

    // Everything below is counted in samples so the seam is exact.
    const X = Math.round(((target.crossfadeMs ?? 500) / 1000) * SR);
    // The decoder trims MP3 end padding from the LAME header, but ffmpeg (and so
    // Chromium) gets it wrong when the padding is tiny: a 7-sample pad decodes as 7
    // extra near-zero samples, a click at the loop seam. Shorten the bed by up to one
    // frame (26 ms) so the padding lands mid-frame.
    const loopFrames = (n) => n - X;
    const pad = (n) => (MP3_FRAME - ((loopFrames(n) + MP3_DELAY) % MP3_FRAME)) % MP3_FRAME;
    const L = bedFrames - ((MP3_FRAME / 2 - pad(bedFrames) + MP3_FRAME) % MP3_FRAME);
    const seamGraph = [
      `[0:a]atrim=end_sample=${L},asplit=3[a][b][c]`,
      `[a]atrim=start_sample=0:end_sample=${X},asetpts=PTS-STARTPTS,afade=t=in:ns=${X}:curve=qsin[head]`,
      `[b]atrim=start_sample=${X}:end_sample=${L - X},asetpts=PTS-STARTPTS[mid]`,
      `[c]atrim=start_sample=${L - X}:end_sample=${L},asetpts=PTS-STARTPTS,afade=t=out:ss=0:ns=${X}:curve=qsin[tail]`,
      '[tail][head]amix=inputs=2:normalize=0:duration=longest[seam]',
      '[mid][seam]concat=n=2:v=0:a=1[out]',
    ].join(';');
    const looped = join(tmp, 'looped.wav');
    await ffmpeg(['-i', bed, '-filter_complex', seamGraph, '-map', '[out]', '-c:a', 'pcm_f32le', looped]);

    // Two-pass loudnorm, linear mode: pass 1 measures (print_format=json), pass 2
    // feeds the measured values back with linear=true, which applies one fixed gain.
    // loudnorm works at 192 kHz inside, so the output is resampled to 44.1 kHz; the
    // caller checks that the decoded MP3 still has exactly `frames` samples.
    const tp = target.truePeak ?? -2;
    const base = `loudnorm=I=${target.lufs}:TP=${tp}:LRA=20`;
    const p1 = await ffmpeg(['-i', looped, '-af', `${base}:print_format=json`, '-f', 'null', '-']);
    const j1 = lastJson(p1.stderr);
    const pass2 = `${base}:measured_I=${j1.input_i}:measured_TP=${j1.input_tp}:measured_LRA=${j1.input_lra}:measured_thresh=${j1.input_thresh}:offset=${j1.target_offset}:linear=true:print_format=json`;
    const normed = join(tmp, 'normed.wav');
    const p2 = await ffmpeg(['-i', looped, '-af', `${pass2},aresample=${SR}`, '-ar', String(SR), '-c:a', 'pcm_f32le', normed]);
    const j2 = lastJson(p2.stderr);

    // MP3 encoding moves loudness slightly; correct once with a plain gain if needed.
    let correctionDb = 0;
    await encodeMp3(normed, 0, target.bitrate, 2, out);
    const o = await measure(out);
    if (o.lufsI !== null && Math.abs(o.lufsI - target.lufs) > 0.3) {
      correctionDb = target.lufs - o.lufsI;
      await encodeMp3(normed, correctionDb, target.bitrate, 2, out);
    }
    const gainDb = target.lufs - Number(j1.input_i) + Number(j1.target_offset) + correctionDb;
    return {
      frames: L - X,
      lengthSec: round((L - X) / SR, 3),
      gainDb: round(gainDb),
      normalization: j2.normalization_type,
      measuredI: Number(j1.input_i),
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Seam check for a loop.
 * - wrapStep: sample jump from the last sample back to the first, next to localStep,
 *   the largest ordinary step in the 64 samples on each side. wrapStep well above
 *   localStep is an audible click.
 * - edgeDipDb: how far the quietest 0.5 s window within 3 s of the seam (both sides)
 *   falls under the whole file's RMS. A large dip is a hole in the loop (a fade-out
 *   ending or a quiet intro), which the click check cannot see.
 */
export async function seamCheck(file) {
  const dec = await ffmpeg(['-i', file, '-ac', '1', '-f', 'f32le', '-acodec', 'pcm_f32le', '-'], { stdout: true });
  const p = new Float32Array(dec.stdout.buffer, dec.stdout.byteOffset, Math.floor(dec.stdout.byteLength / 4));
  const W = 64;
  let localStep = 0;
  for (let i = 1; i < W; i++) localStep = Math.max(localStep, Math.abs(p[i] - p[i - 1]));
  for (let i = p.length - W + 1; i < p.length; i++) localStep = Math.max(localStep, Math.abs(p[i] - p[i - 1]));
  const rmsDb = (a, b) => {
    let sum = 0;
    for (let i = a; i < b; i++) sum += p[i] * p[i];
    return 10 * Math.log10(sum / (b - a) + 1e-12);
  };
  const win = Math.round(0.5 * SR);
  const span = Math.min(Math.round(3 * SR), Math.floor(p.length / 2));
  let quietest = Infinity;
  for (let a = 0; a + win <= span; a += win) {
    quietest = Math.min(quietest, rmsDb(a, a + win), rmsDb(p.length - a - win, p.length - a));
  }
  return {
    wrapStep: round(Math.abs(p[0] - p[p.length - 1]), 4),
    localStep: round(localStep, 4),
    edgeDipDb: round(rmsDb(0, p.length) - quietest, 1),
  };
}
