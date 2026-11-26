import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetSoundForTests, initSound, play, setMuted, startLoops } from '../src/sound/engine';
import { useSoundSettings } from '../src/sound/useSoundSettings';

class FakeGain {
  gain = { value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() };
  connect = vi.fn();
}
class FakeSource {
  buffer: unknown; loop = false; onended: (() => void) | null = null;
  connect = vi.fn(); start = vi.fn(); stop = vi.fn();
}
let sources: FakeSource[];
let gainNodes: FakeGain[];
let ctx: { suspend: ReturnType<typeof vi.fn>; resume: ReturnType<typeof vi.fn> } & Record<string, unknown>;
let missing: Set<string>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  localStorage.clear();
  useSoundSettings.setState({ muted: false, music: 0.5, ambience: 0.4, sfx: 0.8 });
  sources = []; gainNodes = []; missing = new Set();
  ctx = {
    currentTime: 0,
    destination: {},
    suspend: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
    createGain: () => { const g = new FakeGain(); gainNodes.push(g); return g; },
    createBufferSource: () => { const s = new FakeSource(); sources.push(s); return s; },
    decodeAudioData: async () => ({ duration: 1 }),
  };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    ok: ![...missing].some((m) => url.endsWith(`${m}.mp3`)),
    arrayBuffer: async () => new ArrayBuffer(1),
  })));
  initSound({ ctxFactory: () => ctx as unknown as AudioContext });
});
afterEach(() => { __resetSoundForTests(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const gesture = () => window.dispatchEvent(new Event('pointerdown'));
const settle = (ms = 200) => vi.advanceTimersByTimeAsync(ms);
// gain nodes in creation order: master, music, ambience, sfx
const musicGain = () => gainNodes[1]!;

describe('sound engine', () => {
  it('plays nothing before a gesture', async () => {
    play('order-deliver'); startLoops();
    await settle();
    expect(sources).toHaveLength(0);
  });

  it('starts one source per loop, idempotent', async () => {
    gesture(); startLoops(); startLoops();
    await settle();
    expect(sources).toHaveLength(2);
    expect(sources.every((s) => s.loop)).toBe(true);
  });

  it('groups and dedupes 5 quick order-deliver into 1', async () => {
    gesture();
    for (let i = 0; i < 5; i++) { play('order-deliver'); await settle(10); }
    await settle();
    expect(sources).toHaveLength(1);
  });

  it('plays only the highest priority in a window', async () => {
    gesture();
    play('ui-click'); play('coins-gain'); play('quest-complete');
    await settle();
    // same tick: the lower ones are superseded before their buffers load, so they never start
    expect(sources).toHaveLength(1);
    expect(fetch).toHaveBeenCalledWith('/assets/sound/quest-complete.mp3');
  });

  it('ties go to the first requested', async () => {
    gesture();
    play('coins-spend'); play('coins-gain');
    await settle();
    expect(sources).toHaveLength(1);
    expect(sources[0]!.stop).not.toHaveBeenCalled();
  });

  it('ducks music to 30% and restores over 400 ms', async () => {
    gesture();
    play('discovery-new');
    await settle();
    expect(musicGain().gain.value).toBeCloseTo(0.15);
    sources[0]!.onended!();
    expect(musicGain().gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.5, 0.4);
  });

  it('suspends on hidden and resumes on visible without new sources', async () => {
    gesture(); startLoops(); await settle();
    const n = sources.length;
    const spy = vi.spyOn(document, 'visibilityState', 'get');
    spy.mockReturnValue('hidden'); document.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.suspend).toHaveBeenCalled();
    spy.mockReturnValue('visible'); document.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.resume).toHaveBeenCalled();
    expect(sources).toHaveLength(n);
    expect(sources.map((x) => x.loop)).toEqual([true, true]);
  });

  it('missing file is silent and does not throw', async () => {
    missing.add('error');
    gesture(); play('error');
    await settle();
    expect(sources).toHaveLength(0);
  });

  it('mute sets master gain to 0', async () => {
    gesture();
    setMuted(true);
    expect(gainNodes[0]!.gain.value).toBe(0);
    setMuted(false);
    expect(gainNodes[0]!.gain.value).toBe(1);
  });

  it('persists settings under chemimon.sound.v1', () => {
    useSoundSettings.getState().setVolume('music', 0);
    expect(JSON.parse(localStorage.getItem('chemimon.sound.v1')!).music).toBe(0);
  });
  it('first sound starts at t=0', async () => {
    gesture(); await settle(0);
    play('error');
    await vi.advanceTimersByTimeAsync(0);
    expect(sources).toHaveLength(1);
  });

  it('later higher priority stops the earlier source; lower is dropped', async () => {
    gesture(); await settle(0);
    play('ui-click'); await settle(100);
    play('quest-complete'); await settle(10);
    expect(sources).toHaveLength(2);
    expect(sources[0]!.stop).toHaveBeenCalled();
    __resetSoundForTests();
  });

  it('quest-complete then ui-click is dropped', async () => {
    gesture(); await settle(0);
    play('quest-complete'); await settle(100);
    play('ui-click'); await settle(10);
    expect(sources).toHaveLength(1);
    expect(sources[0]!.stop).not.toHaveBeenCalled();
  });

  it('overlapping jingles keep music ducked until both end', async () => {
    gesture(); await settle(0);
    play('quest-complete'); await settle(10);
    play('discovery-new'); await settle(10);
    // first was superseded and released; the second still holds the duck
    expect(musicGain().gain.value).toBeCloseTo(0.15);
    const ramps = musicGain().gain.linearRampToValueAtTime.mock.calls.length;
    sources[1]!.onended!();
    expect(musicGain().gain.linearRampToValueAtTime.mock.calls.length).toBe(ramps + 1);
  });

  it('creates no AudioContext before the first gesture', () => {
    const factory = vi.fn(() => ctx as unknown as AudioContext);
    __resetSoundForTests();
    initSound({ ctxFactory: factory });
    expect(factory).not.toHaveBeenCalled();
    gesture();
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('unlock removes its listeners', () => {
    const spy = vi.spyOn(window, 'removeEventListener');
    gesture();
    expect(spy).toHaveBeenCalledWith('pointerdown', expect.any(Function), true);
    expect(spy).toHaveBeenCalledWith('keydown', expect.any(Function), true);
  });

  it('retries a failed load once on the next play', async () => {
    missing.add('error');
    gesture(); await settle(0);
    play('error'); await settle(200);
    missing.clear();
    play('error'); await settle(200);
    expect(sources).toHaveLength(1);
  });
});
