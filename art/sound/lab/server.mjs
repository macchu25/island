#!/usr/bin/env node
// Listening lab: serves the page, the candidate mp3 files (with Range support) and the picks API.
// Env: LAB_HOST (default 100.67.161.97), LAB_PORT (default 5192).
import http from 'node:http';
import { createReadStream, existsSync, readFileSync, writeFileSync, statSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSpec, CANDIDATES_DIR, SOUND_IDS } from '../lib/spec.mjs';
import { GROUPS, INTENTS } from './intents.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PICKS_PATH = join(here, '..', 'picks.json');
const CHOICES = [1, 2, 3, 'redo', 'none'];

export function buildCandidates(candidatesDir) {
  const spec = loadSpec();
  const reportPath = join(candidatesDir, 'report.json');
  const rows = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, 'utf8')).rows : [];
  const out = [];
  for (const s of spec.sounds) {
    const [when, meaning] = INTENTS[s.id] ?? ['', s.intent];
    const group = GROUPS.find((g) => g.ids.includes(s.id))?.key ?? 'action';
    const candidates = s.candidates.map((c, i) => {
      const n = i + 1;
      const r = rows.find((x) => x.id === s.id && x.n === n) ?? {};
      return {
        n, url: `/audio/${s.id}/${n}.mp3`,
        durationSec: r.durationSec ?? null,
        lufs: (s.kind === 'sfx' ? r.lufsMmax : r.lufsI) ?? null,
        source: c.source, license: c.license, author: c.author, reason: c.reason,
        page: c.page ?? null,
        exists: existsSync(join(candidatesDir, s.id, `${n}.mp3`)),
      };
    });
    out.push({ id: s.id, kind: s.kind, loop: s.kind !== 'sfx', group, when, meaning, candidates });
  }
  return { groups: GROUPS.map(({ key, title }) => ({ key, title })), sounds: out };
}

export function validatePicks(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'body must be an object';
  for (const [id, p] of Object.entries(body)) {
    if (!SOUND_IDS.includes(id)) return `unknown id: ${id}`;
    if (!p || typeof p !== 'object') return `bad pick for ${id}`;
    if (!CHOICES.includes(p.choice)) return `bad choice for ${id}`;
    if (p.note !== undefined && (typeof p.note !== 'string' || p.note.length > 500)) return `bad note for ${id}`;
  }
  return null;
}

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function serveAudio(req, res, file) {
  if (!existsSync(file)) return send(res, 404, { error: 'not found' });
  const size = statSync(file).size;
  const base = { 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes', 'cache-control': 'no-cache' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (!m || (m[1] === '' && m[2] === '')) {
    res.writeHead(200, { ...base, 'content-length': size });
    return req.method === 'HEAD' ? res.end() : createReadStream(file).pipe(res);
  }
  let start; let end;
  if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start >= size || start > end) {
    res.writeHead(416, { ...base, 'content-range': `bytes */${size}` });
    return res.end();
  }
  res.writeHead(206, { ...base, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file, { start, end }).pipe(res);
}

export function startLab({ host = process.env.LAB_HOST ?? '100.67.161.97', port = Number(process.env.LAB_PORT ?? 5192),
  candidatesDir = CANDIDATES_DIR, picksPath = PICKS_PATH } = {}) {
  const readPicks = () => (existsSync(picksPath) ? JSON.parse(readFileSync(picksPath, 'utf8') || '{}') : {});
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const path = url.pathname;
    try {
      if (path === '/' || path === '/index.html') {
        return send(res, 200, readFileSync(join(here, 'index.html'), 'utf8'), 'text/html; charset=utf-8');
      }
      if (path === '/api/candidates' && req.method === 'GET') return send(res, 200, buildCandidates(candidatesDir));
      if (path === '/api/picks' && req.method === 'GET') return send(res, 200, readPicks());
      if (path === '/api/picks' && req.method === 'POST') {
        let raw = ''; let tooBig = false;
        req.on('data', (d) => {
          if (tooBig) return;
          raw += d;
          if (raw.length > 1e6) {
            tooBig = true; raw = '';
            res.writeHead(413, { 'content-type': 'application/json', connection: 'close' });
            res.end('{"error":"body too large"}', () => req.destroy());
          }
        });
        req.on('end', () => {
          if (tooBig) return undefined;
          let body;
          try { body = JSON.parse(raw); } catch { return send(res, 400, { error: 'invalid JSON' }); }
          const err = validatePicks(body);
          if (err) return send(res, 400, { error: err });
          const tmp = `${picksPath}.tmp`;
          writeFileSync(tmp, `${JSON.stringify(body, null, 2)}\n`);
          renameSync(tmp, picksPath);
          send(res, 200, { ok: true, count: Object.keys(body).length });
        });
        return undefined;
      }
      const a = /^\/audio\/([a-z0-9-]+)\/([123])\.mp3$/.exec(path);
      if (a && (req.method === 'GET' || req.method === 'HEAD') && SOUND_IDS.includes(a[1])) {
        return serveAudio(req, res, join(candidatesDir, a[1], `${a[2]}.mp3`));
      }
      return send(res, 404, { error: 'not found' });
    } catch (e) {
      return send(res, 500, { error: String(e.message ?? e) });
    }
  });
  return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startLab();
  const a = s.address();
  console.log(`Sound lab: http://${a.address}:${a.port}`);
}
