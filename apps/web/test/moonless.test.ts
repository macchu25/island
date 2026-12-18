import { expect, it } from 'vitest';
import { BUOYS, sampleNight, signal, startNight, streakFactor, sweepAt, WATCHES } from '../src/events/moonless';

// Pick a position along a pass, measured from its starting edge.
function at(watch:number,travel:number) {
  return sweepAt(watch,travel/sweepAt(watch,0).speed);
}

it('guides the beam through each lens in both directions and closes the windows before turning',()=>{
  for (let watch=0;watch<WATCHES;watch++) {
    const start = sweepAt(watch,0);
    expect(start.direction).toBe(watch%2 ? -1 : 1);
    BUOYS.forEach(([x,z],i)=>{
      const travel = Math.abs(x-start.x);
      const lit = at(watch,travel);
      expect(lit.x).toBeCloseTo(x);
      expect(lit.z).toBeCloseTo(z);
      expect(signal(start,i).phase).toBe('waiting');
      expect(signal(lit,i).phase).toBe('lit');
      const midpoint = at(watch,travel+1.05+start.speed*start.window/2);
      expect(signal(midpoint,i).phase).toBe('ready');
      expect(signal(midpoint,i).left).toBeCloseTo(.5);
      expect(signal(at(watch,2*Math.abs(start.x)),i).phase).toBe('late');
    });
  }
});

it('rejects early and illuminated presses and prevents retries on a resolved buoy',()=>{
  const run = {...startNight(()=>0),streak:3};
  const early = sampleNight(run,at(0,0),1);
  expect(early).toMatchObject({readings:[null,'early',null],streak:0});
  const lit = sampleNight(early,at(0,4.6),0);
  expect(lit.readings[0]).toBe('lit');
  expect(sampleNight(lit,at(0,6),0)).toBe(lit);
  expect(run.readings).toEqual([null,null,null]);
});

it('resolves earlier timeouts before a click following a dropped frame',()=>{
  const run = {...startNight(()=>0),watch:1,streak:6};
  const result = sampleNight(run,at(1,10.3),1);
  expect(result).toMatchObject({score:100,streak:1,readings:[null,100,'late']});
});

it('pays once per buoy, moves the rare sample and ends after fifteen readings',()=>{
  let run = startNight(()=>.9999);
  let expected = 0;
  for (let watch=0;watch<WATCHES;watch++) {
    expect(run.rare[watch]).not.toBe(run.rare[watch-1]);
    for (const i of watch%2 ? [2,1,0] : [0,1,2]) {
      const travel = Math.abs(BUOYS[i]![0]-sweepAt(watch,0).x);
      const sweep = at(watch,travel+2);
      expected += (run.rare[watch]===i ? 100 : 10)*streakFactor(run.streak);
      run = sampleNight(run,sweep,i);
      expect(sampleNight(run,sweep,i)).toBe(run);
      expect(run.score).toBe(expected);
    }
    run = sampleNight(run,sweepAt(watch,12));
  }
  expect(run).toMatchObject({finished:true,counts:[10,5],streak:15});
  expect(streakFactor(run.streak)).toBe(2.5);
  expect(sampleNight(run,at(4,10.5),1)).toBe(run);
});
