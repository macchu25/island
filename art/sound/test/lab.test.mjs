import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startLab } from '../lab/server.mjs';

let server; let base; let dir; let picksPath;
const post = (body) => fetch(`${base}/api/picks`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'lab-'));
  mkdirSync(join(dir, 'ui-click'));
  writeFileSync(join(dir, 'ui-click', '1.mp3'), Buffer.from('0123456789'));
  picksPath = join(dir, 'picks.json');
  server = await startLab({ host: '127.0.0.1', port: 0, candidatesDir: dir, picksPath });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

describe('lab server', () => {
  it('lists 25 sounds with 3 candidates and Vietnamese intent', async () => {
    const j = await (await fetch(`${base}/api/candidates`)).json();
    expect(j.sounds).toHaveLength(25);
    expect(j.groups.map((g) => g.title)).toEqual(['Giao diện', 'Hành động', 'Nền']);
    for (const s of j.sounds) {
      expect(s.candidates).toHaveLength(3);
      expect(s.when).toBeTruthy();
    }
    expect(j.sounds.find((s) => s.id === 'music-main').loop).toBe(true);
    expect(j.sounds[0].candidates[0].url).toBe('/audio/ui-click/1.mp3');
  });
  it('rejects unknown id, bad choice, bad JSON', async () => {
    expect((await post({ nope: { choice: 1, note: '' } })).status).toBe(400);
    expect((await post({ 'ui-click': { choice: 4, note: '' } })).status).toBe(400);
    expect((await post('{')).status).toBe(400);
    expect(existsSync(picksPath)).toBe(false);
  });
  it('rejects long notes and oversize bodies', async () => {
    expect((await post({ 'ui-click': { choice: 1, note: 'x'.repeat(501) } })).status).toBe(400);
    expect((await post('x'.repeat(1.2e6))).status).toBe(413);
    expect((await fetch(`${base}/api/picks`)).status).toBe(200);
  });
  it('persists valid picks and returns them', async () => {
    const body = { 'ui-click': { choice: 2, note: 'ok' }, 'error': { choice: 'redo', note: '' } };
    expect((await post(body)).status).toBe(200);
    expect(JSON.parse(readFileSync(picksPath, 'utf8'))).toEqual(body);
    expect(await (await fetch(`${base}/api/picks`)).json()).toEqual(body);
  });
  it('serves mp3 with type and Range', async () => {
    const full = await fetch(`${base}/audio/ui-click/1.mp3`);
    expect(full.headers.get('content-type')).toBe('audio/mpeg');
    expect(full.headers.get('accept-ranges')).toBe('bytes');
    const part = await fetch(`${base}/audio/ui-click/1.mp3`, { headers: { range: 'bytes=2-5' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 2-5/10');
    expect(await part.text()).toBe('2345');
    const tail = await fetch(`${base}/audio/ui-click/1.mp3`, { headers: { range: 'bytes=8-' } });
    expect(await tail.text()).toBe('89');
    expect((await fetch(`${base}/audio/ui-click/1.mp3`, { headers: { range: 'bytes=99-' } })).status).toBe(416);
    expect((await fetch(`${base}/audio/ui-click/2.mp3`)).status).toBe(404);
    expect((await fetch(`${base}/audio/..%2Fx/1.mp3`)).status).toBe(404);
  });
});
