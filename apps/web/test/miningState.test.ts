import type { ExpeditionView } from '@chemimon/shared';
import { describe, expect, it } from 'vitest';
import { MINING_LAYOUT, standPoint } from '../src/mining/layout';
import { mineFlags, signText, siteStatus, whenMatches, workers } from '../src/mining/state';

const NOW = Date.parse('2026-12-04T10:00:00.000Z');
const at = (s: number) => new Date(NOW + s * 1000).toISOString();
let n = 0;
const trip = (placeId: string, readyInS: number, extra: Partial<ExpeditionView> = {}): ExpeditionView => ({
  id: `t${++n}`, placeId, chemicalId: 'c', status: 'running', startedAt: at(-60), readyAt: at(readyInS), result: [], optionId: null, ...extra,
});

describe('siteStatus', () => {
  const iron = { id: 'iron', unlocked: true };
  it('is locked without the permit, whatever the trips', () => {
    expect(siteStatus({ id: 'air', unlocked: false }, [], NOW)).toEqual({ state: 'locked', readyAt: null });
  });
  it('is open with no running trip (collected trips and other places do not count)', () => {
    expect(siteStatus(iron, [trip('iron', -5, { status: 'collected' }), trip('sand', 30)], NOW)).toEqual({ state: 'open', readyAt: null });
  });
  it('is running with the earliest return of its trips', () => {
    expect(siteStatus(iron, [trip('iron', 300), trip('iron', 125)], NOW)).toEqual({ state: 'running', readyAt: at(125) });
  });
  it('is ready as soon as one of its trips is back, even if another still runs', () => {
    expect(siteStatus(iron, [trip('iron', 300), trip('iron', 0)], NOW).state).toBe('ready');
  });
});

describe('signText', () => {
  const iron = { name: 'Mỏ sắt', permitPrice: 0 };
  it('shows the permit price on a locked site', () => {
    expect(signText({ name: 'Tháp tách khí', permitPrice: 60 }, { state: 'locked', readyAt: null }, NOW)).toBe('Tháp tách khí · 60 Xu');
  });
  it('shows the name alone on an open site', () => expect(signText(iron, { state: 'open', readyAt: null }, NOW)).toBe('Mỏ sắt'));
  it('shows the time left as mm:ss, rounded up, never negative', () => {
    expect(signText(iron, { state: 'running', readyAt: at(125) }, NOW)).toBe('Mỏ sắt · 02:05');
    expect(signText(iron, { state: 'running', readyAt: at(124.2) }, NOW)).toBe('Mỏ sắt · 02:05');
    expect(signText(iron, { state: 'running', readyAt: at(-3) }, NOW)).toBe('Mỏ sắt · 00:00');
    expect(signText(iron, { state: 'running', readyAt: at(3725) }, NOW)).toBe('Mỏ sắt · 62:05');
  });
  it('says "Nhận" on a ready site', () => expect(signText(iron, { state: 'ready', readyAt: null }, NOW)).toBe('Mỏ sắt · Nhận'));
});

describe('workers', () => {
  const L = MINING_LAYOUT;
  const iron = L.sites.iron!;
  it('puts one monster per running trip (ready ones too), none for collected trips', () => {
    const w = workers(L, [trip('sand', 30, { chemicalId: 'h2' }), trip('sand', -5, { chemicalId: 'o2' }), trip('salt', -5, { status: 'collected' })]);
    expect(w.map((x) => [x.placeId, x.chemicalId])).toEqual([['sand', 'h2'], ['sand', 'o2']]);
  });
  it('stands in the yard of the chosen option; no option on a choice place means the first yard', () => {
    const [black, old] = workers(L, [trip('iron', 30, { optionId: 'black', chemicalId: 'fe' }), trip('iron', 30, { chemicalId: 'c' })]);
    expect(black).toMatchObject(standPoint(iron, 'black', 0));
    expect(old).toMatchObject(standPoint(iron, 'red', 0));
  });
  it('two trips in one yard stand side by side, the earlier start on the left; a tie goes by id', () => {
    const a = trip('iron', 30, { optionId: 'red', startedAt: at(-10), chemicalId: 'c' });
    const b = trip('iron', 30, { optionId: 'red', startedAt: at(-50), chemicalId: 'na' });
    const w = workers(L, [a, b]);
    expect(w.find((x) => x.tripId === b.id)).toMatchObject(standPoint(iron, 'red', 0));
    expect(w.find((x) => x.tripId === a.id)).toMatchObject(standPoint(iron, 'red', 1));
    const c = trip('sand', 30, { id: 'b', startedAt: at(-5) });
    const d = trip('sand', 30, { id: 'a', startedAt: at(-5) });
    expect(workers(L, [c, d]).map((x) => x.tripId)).toEqual(['a', 'b']);
  });
  it('a third trip in one yard does not throw: it shares the right spot', () => {
    const w = workers(L, [trip('sand', 1), trip('sand', 2), trip('sand', 3)]);
    expect(w[2]).toMatchObject(standPoint(L.sites.sand!, 'main', 1));
  });
  it('skips a trip whose place has no site', () => expect(workers(L, [trip('moon', 30)])).toEqual([]));
});

describe('mineFlags', () => {
  const air = { id: 'air', rule: { kind: 'lab' as const, labId: 'cold', drops: [{ chemicalId: 'n2', count: 1 }] } };
  const salt = {
    id: 'salt',
    rule: {
      kind: 'choice' as const,
      options: [
        { id: 'short', label: 'a', drops: [{ chemicalId: 'nacl', count: 4 }], durationS: 600, fee: 0 },
        { id: 'long', label: 'b', drops: [{ chemicalId: 'nacl', count: 12 }], durationS: 3600, fee: 0 },
      ],
    },
  };
  const none = new Set<string>();
  it('gives `lab` for a lab place while that lab is owned, and nothing without it', () => {
    expect([...mineFlags(air, [], new Set(['cold']))]).toEqual(['lab']);
    expect([...mineFlags(air, [], new Set(['pressure']))]).toEqual([]);
    expect([...mineFlags(salt, [], new Set(['cold']))]).toEqual([]);
  });
  it('gives `trip` and `trip:<option>` for a trip of the place that is not collected, ready or not', () => {
    expect([...mineFlags(salt, [trip('salt', 300, { optionId: 'long' })], none)].sort()).toEqual(['trip', 'trip:long']);
    expect([...mineFlags(salt, [trip('salt', -5, { optionId: 'short' }), trip('salt', 30, { optionId: 'long' })], none)].sort()).toEqual(['trip', 'trip:long', 'trip:short']);
    expect([...mineFlags(air, [trip('air', 30)], none)]).toEqual(['trip']);
  });
  it('a collected trip, or a trip of another place, gives nothing', () => {
    expect([...mineFlags(salt, [trip('salt', -5, { optionId: 'long', status: 'collected' }), trip('sand', 30)], none)]).toEqual([]);
  });
});

describe('whenMatches', () => {
  const flags = new Set(['trip', 'trip:long']);
  it('is true when the flag is set, and with `!` when it is not', () => {
    expect(whenMatches('trip', flags)).toBe(true);
    expect(whenMatches('trip:long', flags)).toBe(true);
    expect(whenMatches('trip:short', flags)).toBe(false);
    expect(whenMatches('lab', flags)).toBe(false);
    expect(whenMatches('!lab', flags)).toBe(true);
    expect(whenMatches('!trip:long', flags)).toBe(false);
  });
});
