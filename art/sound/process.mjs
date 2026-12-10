#!/usr/bin/env node
// Builds every candidate in sounds.yaml from the cached sources:
//   ~/.cache/chemimon-sound/candidates/<id>/<1|2|3>.mp3 and candidates/report.json.
// Effects: mono, silence cut at both ends, one linear gain (max momentary loudness
// -> target, true peak <= ceiling), MP3 128 kbps. Loops: stereo, seam crossfade,
// two-pass linear loudnorm to integrated target, MP3 160 kbps. 44.1 kHz everywhere.
// Usage: node art/sound/process.mjs [id ...]   (no ids = all 25)
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadSpec, partsOf, resolvePart, CANDIDATES_DIR } from './lib/spec.mjs';
import { processSfx, processLoop, measure, seamCheck } from './lib/audio.mjs';

const only = new Set(process.argv.slice(2));
const spec = loadSpec();
const reportPath = join(CANDIDATES_DIR, 'report.json');
const previous = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, 'utf8')).rows ?? [] : [];
const rows = previous.filter((r) => only.size && !only.has(r.id));

function inputsOf(c) {
  return partsOf(c).map((p, i) => ({
    path: resolvePart(p),
    start: p.start,
    end: p.end,
    duration: i === 0 ? undefined : p.duration,
    gain: p.gain,
    delay: p.delay,
    loop: p.loop,
  }));
}

function check(kind, t, m) {
  const notes = [];
  if (kind === 'sfx') {
    if (m.truePeakDb === null || m.truePeakDb > t.truePeak) notes.push(`true peak ${m.truePeakDb} dBTP > ${t.truePeak}`);
    if (m.leadingSilenceMs === null || m.leadingSilenceMs >= t.maxLeadingSilenceMs) notes.push(`leading silence ${m.leadingSilenceMs} ms`);
    // Ruling R4: the loudness target applies only to effects of at least minLoudnessSec.
    const loudnessApplies = m.durationSec >= (t.minLoudnessSec ?? 0);
    if (loudnessApplies && (m.lufsMmax === null || Math.abs(m.lufsMmax - t.lufs) > t.tolerance)) {
      notes.push(`loudness ${m.lufsMmax} LUFS (M max) outside ${t.lufs} ± ${t.tolerance}`);
    }
  } else {
    if (m.lufsI === null || Math.abs(m.lufsI - t.lufs) > t.tolerance) notes.push(`loudness ${m.lufsI} LUFS (I) outside ${t.lufs} ± ${t.tolerance}`);
    if (m.truePeakDb !== null && m.truePeakDb > -1) notes.push(`true peak ${m.truePeakDb} dBTP > -1`);
    if (t.maxDurationSec && m.durationSec > t.maxDurationSec + 0.5) notes.push(`length ${m.durationSec} s > ${t.maxDurationSec}`);
  }
  if (m.sampleRate !== 44100) notes.push(`sample rate ${m.sampleRate}`);
  return notes;
}

for (const s of spec.sounds) {
  if (only.size && !only.has(s.id)) continue;
  for (const [i, c] of s.candidates.entries()) {
    const n = i + 1;
    const out = join(CANDIDATES_DIR, s.id, `${n}.mp3`);
    mkdirSync(join(CANDIDATES_DIR, s.id), { recursive: true });
    const t = s.target;
    let info;
    try {
      const cand = { inputs: inputsOf(c), fadeInMs: c.fadeInMs, fadeOutMs: c.fadeOutMs, duration: c.duration };
      info = s.kind === 'sfx' ? await processSfx(cand, t, out) : await processLoop(cand, t, out);
    } catch (err) {
      rows.push({ id: s.id, n, error: String(err.message).split('\n')[0], inTolerance: false });
      console.error(`${s.id}/${n}: FAILED ${err.message.split('\n')[0]}`);
      continue;
    }
    const m = await measure(out);
    // notes: tolerance failures. info: how the file was made. reviewByEar: in
    // tolerance, but a measured property the user should judge by listening.
    const notes = check(s.kind, t, m);
    const infoNotes = [];
    const reviewByEar = [];
    if (s.kind === 'sfx') {
      if (m.durationSec < (t.minLoudnessSec ?? 0)) infoNotes.push(`shorter than ${t.minLoudnessSec * 1000} ms: loudness target does not apply (R4)`);
      if (info.peakLimited) infoNotes.push('peak-limited: gain stopped at the true peak ceiling');
      if (info.limiter) {
        // The linear gain had already put the peak at the ceiling, so the extra gain is
        // about how far the limiter pushes the loudest peaks down.
        infoNotes.push(`limiter: ${info.limiter.lufsBefore} -> ${m.lufsMmax} LUFS M max, peaks reduced by about ${info.limiter.gainOverLinearDb} dB, limit ${info.limiter.limitDb} dBFS`);
        if (info.limiter.gainOverLinearDb > 10) reviewByEar.push(`heavy limiting (${info.limiter.gainOverLinearDb} dB on peaks): the attack may sound flattened`);
      }
    }
    let seam;
    if (s.kind !== 'sfx') {
      if (info.normalization !== 'linear') notes.push(`loudnorm used ${info.normalization} mode, not linear`);
      if (m.frames !== info.frames) notes.push(`decoded length ${m.frames} samples, built ${info.frames}: seam gap`);
      seam = await seamCheck(out);
      if (seam.wrapStep > 1.5 * seam.localStep) notes.push(`seam jump ${seam.wrapStep} > 1.5 x local step ${seam.localStep}`);
      if (seam.edgeDipDb > 10) reviewByEar.push(`level dip of ${seam.edgeDipDb} dB within 3 s of the seam: may sound like a hole when the loop restarts`);
    }
    const row = {
      id: s.id,
      n,
      kind: s.kind,
      source: c.source,
      pack: c.pack,
      page: c.page,
      file: c.file ?? (c.url ? decodeURIComponent(c.url.split('/').pop()) : undefined),
      license: [...new Set(partsOf(c).map((p) => p.license))].join(' + '),
      author: [...new Set(partsOf(c).map((p) => p.author))].join(' + '),
      layers: partsOf(c).length,
      reason: c.reason,
      target: { lufs: t.lufs, metric: s.kind === 'sfx' ? 'M max' : 'I', tolerance: t.tolerance },
      ...m,
      gainDb: info.gainDb,
      limiter: info.limiter ?? undefined,
      seam,
      inTolerance: notes.length === 0,
      notes,
      info: infoNotes,
      reviewByEar,
    };
    rows.push(row);
    const loud = s.kind === 'sfx' ? `M ${m.lufsMmax}` : `I ${m.lufsI}`;
    console.log(`${s.id}/${n}: ${m.durationSec}s ${loud} TP ${m.truePeakDb} lead ${m.leadingSilenceMs}ms ${(m.bytes / 1024).toFixed(0)}KB ${[...notes, ...infoNotes, ...reviewByEar].join('; ')}`);
  }
}

const order = new Map(spec.sounds.map((s, i) => [s.id, i]));
rows.sort((a, b) => order.get(a.id) - order.get(b.id) || a.n - b.n);
const summary = {
  generatedAt: new Date().toISOString(),
  rows: rows.length,
  inTolerance: rows.filter((r) => r.inTolerance).length,
  failed: rows.filter((r) => r.error).length,
  reviewByEar: rows.filter((r) => r.reviewByEar?.length).map((r) => `${r.id}/${r.n}`),
};
writeFileSync(reportPath, JSON.stringify({ ...summary, rows }, null, 2));
console.log(`report: ${reportPath} (${summary.rows} rows, ${summary.inTolerance} in tolerance, ${summary.failed} failed)`);
if (summary.failed) process.exit(1);
