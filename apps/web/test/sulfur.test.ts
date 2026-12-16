import { expect, it } from 'vitest';
import { advanceSulfur, bonus, ended, rain, shield, startSulfur, STATIONS } from '../src/events/sulfur';

it('keeps distinct sources and destinations on the map, with the same twelve samples', () => {
  for(const value of [0,.46,.72,.99999]){
    const {forecasts}=startSulfur(()=>value);
    for (const f of forecasts){
      expect(new Set(f.clouds.map(c=>c.from)).size).toBe(2);
      expect(f.clouds.every(c=>c.target===c.from+f.wind && c.target>=0 && c.target<STATIONS)).toBe(true);
    }
    expect(forecasts.flatMap(f=>f.clouds.map(c=>c.sample)).sort()).toEqual([0,0,0,0,0,0,0,1,1,1,1,2]);
    expect(new Set(forecasts.map(f=>f.wind))).toEqual(new Set([-1,0,1]));
  }
});

it('allows two roofs and lets the player move one by retracting it', () => {
  const first = startSulfur();
  expect(shield(first,5)).toBe(first);
  const full = shield(shield(first,0),1);
  expect(shield(full,2)).toBe(full);
  expect(shield(shield(full,0),2).covers).toEqual([1,2]);
  expect(advanceSulfur(full)).toBe(full);
});

it('scores the landing station only once and breaks a streak on a partial save', () => {
  const r={...startSulfur(()=>0),index:2,streak:2};
  const result=rain(shield(shield(r,0),1));
  expect(result).toMatchObject({saved:1,gain:2,score:2,streak:0,counts:[1,0,0]});
  expect(rain(result)).toBe(result);
  expect(shield(result,2)).toBe(result);
  expect(advanceSulfur(result)).toMatchObject({index:3,covers:[],score:2});
  expect(rain(r)).toMatchObject({saved:0,streak:0,score:0});
});

it('caps the multiplier, finishes on the last shower and keeps all rescued samples', () => {
  let r=startSulfur(()=>0);
  for (const f of r.forecasts) {
    for(const c of f.clouds) r=shield(r,c.target);
    r=advanceSulfur(rain(r));
  }
  expect(ended(r)).toBe(true);
  expect(bonus(r.streak)).toBe(2.5);
  expect(r).toMatchObject({counts:[7,4,1],gain:275,streak:6});
  expect(advanceSulfur(r)).toBe(r);
});
