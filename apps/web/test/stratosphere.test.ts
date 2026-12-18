import { expect, it } from 'vitest';
import { bandAt, coverage, ENTRY, EXIT, finishLeg, fly, landed, newFlight, nextLeg, REQUIRED,
  startFlight } from '../src/events/stratosphere';
import { samplePosition } from '../src/events/stratosphereScene';

it('projects the specimen at the altitude of the scoring band throughout each leg',()=>{
  const run = startFlight(()=>.25);
  expect(run.legs.filter(l=>l.sample===1)).toHaveLength(3);
  for (const leg of run.legs) {
    for (const t of [0, ENTRY, .58, .79, EXIT, 1]) {
      const position = samplePosition(leg,leg.duration*t);
      expect(position.y).toBeCloseTo(11.25-13.5*bandAt(leg,t));
    }
    expect(samplePosition(leg,0).x).toBeGreaterThan(0);
    expect(samplePosition(leg,leg.duration).x).toBeLessThan(0);
  }
});

it('counts only the sampling interval even when frames straddle both boundaries',()=>{
  const leg = startFlight(()=>.1).legs[0]!;
  for (const frame of [1/120, .097, .15]) {
    const flight = {...newFlight(),aim:leg.height,y:leg.height};
    for (let i=0;i<Math.ceil(leg.duration/frame)+1;i++) fly(flight,leg,frame);
    expect(coverage(flight,leg)).toBeCloseTo(1);
    expect(flight.seconds).toBe(leg.duration);
  }
});

it('needs 60% coverage, breaks a missed streak and settles each leg only once',()=>{
  const run = {...startFlight(()=>0),streak:2};
  const leg = run.legs[0]!;
  const inside = leg.duration*(EXIT-ENTRY)*REQUIRED;
  const flight = {...newFlight(),seconds:leg.duration,inside};
  expect(finishLeg(run,{...flight,inside:inside-.0001})).toMatchObject({result:'miss',streak:0});
  const hit = finishLeg(run,flight);
  expect(hit).toMatchObject({result:'hit',gain:15,streak:3});
  expect(finishLeg(hit,flight)).toBe(hit);
});

it('can finish all eight legs by following the band',()=>{
  let run = startFlight(()=>.83);
  for (const leg of run.legs) {
    const flight = newFlight();
    for (let frame=0;frame<500 && flight.seconds<leg.duration;frame++) {
      flight.aim = bandAt(leg,flight.seconds/leg.duration);
      fly(flight,leg,1/60);
    }
    run = nextLeg(finishLeg(run,flight));
  }
  expect(landed(run)).toBe(true);
  expect(run).toMatchObject({counts:[5,3],streak:8});
});
