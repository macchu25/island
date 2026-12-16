import { expect, it } from 'vitest';
import { bandY, clampAim, complete, inFocus, multiplier, nextScan, recordScan, scanProgress, scanRadius,
  startAurora, targetX } from '../src/events/aurora';

it('offers the same set of readings in each practice, with shorter and faster passes',()=>{
  for (const n of [0,.4,.52,.99999]) {
    const {turns}=startAurora(()=>n);
    expect(turns.map(t=>t.species).sort()).toEqual([0,0,0,0,1,1,2]);
    for(const [i,turn] of turns.entries()) {
      if(i>0){
        expect(turn.duration).toBeLessThan(turns[i-1]!.duration);
        expect(turn.speed).toBeGreaterThan(turns[i-1]!.speed);
        expect(turn.radius).toBeLessThan(turns[i-1]!.radius);
      }
      for(let t=0;t<=turn.duration;t+=250){
        const x=targetX(turn,t);
        expect(clampAim(x)).toBe(x);
        expect(bandY(x,t/1000)).toBeGreaterThan(.17);
        expect(bandY(x,t/1000)).toBeLessThan(.46);
      }
    }
  }
});

it('tests both axes against the visible ring, including on a wide screen',()=>{
  const first=startAurora().turns[0]!;
  expect(scanRadius(first,640)).toBe(30);
  expect(scanRadius(first,2560)).toBe(54);
  expect(inFocus(54,0,54)).toBe(true);
  expect(inFocus(54,1,54)).toBe(false);
  expect(inFocus(-24,18,30)).toBe(true);
  expect(inFocus(-32,0,30)).toBe(false);
});

it('requires tracking over multiple frames and loses progress when the star escapes',()=>{
  expect(scanProgress(0,true,9000)).toBeCloseTo(100/840);
  expect(scanProgress(.25,false,100)).toBeLessThan(.25);
  expect(scanProgress(.1,false,100)).toBe(0);
  expect(scanProgress(.95,true,100)).toBe(1);
});

it('ignores duplicate results and breaks a streak after a miss',()=>{
  const run=startAurora(()=>0);
  expect(nextScan(run)).toBe(run);
  const hit=recordScan(run,true);
  expect(recordScan(hit,true)).toBe(hit);
  expect(hit).toMatchObject({score:1,streak:1,counts:[1,0,0]});
  const miss=recordScan(nextScan(hit),false);
  expect(miss).toMatchObject({state:'missed',gain:0,score:1,streak:0,counts:[1,0,0]});
});

it('caps the bonus and stops after the seventh exposure',()=>{
  let run=startAurora(()=>0);
  for(const _ of run.turns) run=nextScan(recordScan(run,true));
  expect(complete(run)).toBe(true);
  expect(multiplier(run.streak)).toBe(2.5);
  expect(run).toMatchObject({score:294,counts:[4,2,1],gain:250});
  expect(nextScan(run)).toBe(run);
});
