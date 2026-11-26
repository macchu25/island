# Sound asset pipeline

Builds 3 candidate files for each of the 25 game sounds from licensed sources, so a person
can listen and pick one per sound. Candidates live outside the repo; only picked files are
committed later (to `assets/sound`).

## Commands

```
pnpm sound:fetch      # download sources into ~/.cache/chemimon-sound/src, check licences
pnpm sound:process    # build ~/.cache/chemimon-sound/candidates/<id>/<1|2|3>.mp3 + report.json
pnpm sound:process ui-click error   # rebuild only these ids (other report rows are kept)
pnpm exec vitest run art/sound      # tests (no network, no cache needed)
```

`ffmpeg-static` provides ffmpeg (the machine has no system ffmpeg). Its binary is
downloaded by its install script, so `ffmpeg-static` is listed in `onlyBuiltDependencies`
in `pnpm-workspace.yaml`.

## Files

- `sounds.yaml`: the 25 ids, their intent, kind (`sfx` or `loop`), loudness targets, and 3
  candidates each with source, file, licence, author, attribution text and a one-line reason.
- `fetch.mjs`: downloads and checks. Kenney: the pack page gives a download id; the zip comes
  from `https://kenney.nl/download-link/<id>` (needs the page's session cookie and Referer),
  and the pack's `License.txt` must say CC0. OpenGameArt: the live page must list the elected
  licence, attach the file, and credit the author (submitter or copyright notice). Any failed
  check stops the run. Writes `src/manifest.json` and one `page.json` per OpenGameArt page.
- `process.mjs`: builds and measures every candidate, writes `candidates/report.json`.
- `lib/`: `spec.mjs` (yaml + paths), `audio.mjs` (ffmpeg build and measure), `oga.mjs` (page parser).
- `test/fixtures/kenney-interface-confirmation_001.ogg`: `confirmation_001.ogg` from Kenney
  Interface Sounds (CC0, www.kenney.nl), 9 KB. The only audio in the repo.

## What processing does

| Step | Effects (`sfx`) | Loops (`ambience-island`, `music-main`) |
|---|---|---|
| Mix | main source + `mix` layers, mono | same, stereo; short layers repeat (`loop: true`) |
| Cut | `start`/`end`, then `fadeInMs` | `start` + `duration` (music: whole track unless `duration` is set, max 180 s) |
| Gain | one linear gain: max momentary loudness to -18 LUFS, capped so true peak <= -3 dBTP; limiter for effects >= 400 ms that stay too quiet | two-pass loudnorm, `linear=true`: -28 (ambience) or -20 (music) LUFS integrated |
| Edges | after the gain: cut head below -50 dBFS, tail below -60 dBFS, 10 ms (or `fadeOutMs`) tail fade | silence (-60 dBFS) cut at both ends of the bed; music also cuts a quiet intro or fade-out (100 ms RMS more than 15 dB under the track) |
| Seam | none | last 500 ms equal-power faded over the first 500 ms; output = middle + seam, length L - 500 ms |
| Encode | MP3 44.1 kHz 128 kbps; re-measured and re-encoded until peak and loudness hold | MP3 44.1 kHz 160 kbps |

Measurements are taken on the decoded MP3, not on the signal before encoding.

- Effects loudness is **max momentary loudness (400 ms window)**. The spec says "short-term"
  (3 s window), which is not defined for clips shorter than 3 s. `lufsSmax` is also reported.
- Ruling R4: the -18 LUFS (+/- 2) target applies to effects of 400 ms or more. Shorter
  clicks only need true peak <= -3 dBTP; they keep their linear gain and may sit lower.
- An effect of 400 ms or more that the peak ceiling keeps under -20 LUFS gets a lookahead
  limiter (`alimiter`, 1 ms attack, 50 ms release, no auto level, limit -4.5 dBFS) and more
  gain until it reaches the target. report.json records the peak reduction per file and adds
  a `reviewByEar` entry when it is over 10 dB.
- report.json per row: `notes` = tolerance failures (empty when `inTolerance`), `info` = how
  the file was made, `reviewByEar` = in tolerance but worth judging by listening (heavy
  limiting, a level dip next to a loop seam).
- Leading silence is the time to the first sample above -50 dBFS.

## Known limits

- MP3 end padding: decoders trim it from the LAME header, but ffmpeg's decoder returns a few
  extra near-zero samples when the padding is under about 64 samples (measured: a 7-sample pad
  gave 7 extra samples). That is a click at a loop seam. `processLoop` shortens the bed by up
  to 26 ms so the padding is about half a frame. `report.json` checks that the decoded length
  equals the built length, and checks the seam for a sample jump and for a level dip.
  Browsers were not tested: Chromium's decoder is ffmpeg-based, Safari may not trim padding.
- Cache folders extracted from zips can be read-only: `chmod -R u+w ~/.cache/chemimon-sound`
  before deleting them.
- Music tempo is not measured. No page states a BPM inside 90-105, so BPM is unverified.
