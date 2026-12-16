import { expect, it } from 'vitest';
import { canTap, finishedStorm, multiplier, phaseMs, startStorm, stepStorm, tapStation } from '../src/events/storm';

it('gives every player the same sample opportunities and alternates stations', () => {
  for (const n of [0, .5, .999999]) {
    const {turns} = startStorm(()=>n);
    expect(turns.map(t=>t.sample).sort()).toEqual([0,0,0,0,0,1,1,1,2]);
    for(const [i,turn] of turns.entries()) {
      expect(turn.target).not.toBe(turns[i-1]?.target);
      expect([0,1,2]).toContain(turn.target);
      if (i>0) expect(turn.collectMs).toBeLessThan(turns[i-1]!.collectMs);
    }
  }
});

it('rejects both early phases and distinguishes an expired window from a wrong choice', () => {
  const charging = {...startStorm(()=>0),streak:4};
  const strike = stepStorm(charging);
  expect(phaseMs(charging)).toBe(1150);
  expect(tapStation(charging,0)).toMatchObject({phase:'early',streak:0});
  expect(tapStation(strike,0)).toMatchObject({phase:'early',streak:0});
  const open = stepStorm(strike);
  expect(tapStation(open,0,true)).toMatchObject({phase:'late',score:0,streak:0});
  expect(stepStorm(open)).toMatchObject({phase:'late',score:0,streak:0});
  expect(tapStation(open,1)).toMatchObject({phase:'wrong',score:0,streak:0});
  expect(tapStation(open,-1)).toBe(open);
});

it('scores each strike once, caps the combo and stops after the ninth result', () => {
  let run = startStorm(()=>0);
  for (const turn of run.turns) {
    const collecting = stepStorm(stepStorm(run));
    const hit = tapStation(collecting,turn.target);
    expect(canTap(hit)).toBe(false);
    expect(tapStation(hit,turn.target)).toBe(hit);
    run = stepStorm(hit);
  }
  expect(finishedStorm(run)).toBe(true);
  expect(multiplier(run.streak)).toBe(2.5);
  expect(run).toMatchObject({score:326, counts:[5,3,1],streak:9,phase:'caught'});
  expect(stepStorm(run)).toBe(run);
});

it('does not award missed samples or advance beyond the last timeout', () => {
  let run = startStorm();
  for (const _ of run.turns) run = stepStorm(stepStorm(stepStorm(stepStorm(run))));
  expect(finishedStorm(run)).toBe(true);
  expect(run).toMatchObject({score:0,counts:[0,0,0],phase:'late',streak:0});
});
