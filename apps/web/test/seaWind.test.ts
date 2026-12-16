import { expect, it } from 'vitest';
import { bonus, CHANNELS, docked, drift, newHelm, nextPassage, receiveWind, sail,
  startVoyage } from '../src/events/seaWind';
import { bayTerrain, surveyJunk } from '../src/events/windBay';
import { spacing } from '../src/events/windScene';

it('draws the same eight samples per voyage and swaps two currents from passage three',()=>{
  for(const seed of [0,.32,.54,.99999]){
    const {waves}=startVoyage(()=>seed);
    expect(waves.map(w=>w.sample).sort()).toEqual([0,0,0,0,0,1,1,2]);
    for(const [i,w] of waves.entries()){
      expect(w.lane).not.toBe(waves[i-1]?.lane ?? 0);
      expect(w.currents.map(c=>c.from).sort()).toEqual(CHANNELS);
      expect(w.currents.map(c=>c.to)).toEqual(CHANNELS);
      expect(w.currents.map(c=>c.sample).sort()).toEqual([0,1,2]);
      expect(w.currents.find(c=>c.sample===w.sample)?.to).toBe(w.lane);
      expect(w.currents.filter(c=>c.from!==c.to)).toHaveLength(i<2?0:2);
      if(i) expect(w.duration).toBeLessThan(waves[i-1]!.duration);
    }
  }
});

it('separates labels in the crosswind and leaves time to cross the entire bay',()=>{
  expect(drift(-1,1,.18).lane).toBe(-1);
  expect(drift(-1,1,.34).lane).toBeCloseTo(0);
  expect(drift(-1,1,.34).lift).toBeGreaterThan(1);
  expect(drift(1,-1,.34).lift).toBeLessThan(-1);
  expect(drift(1,-1,.49).lane).toBe(-1);
  const fastest=startVoyage().waves.at(-1)!;
  for(const to of [-1,1] as const){
    for(const dt of [1/60,1/10]){
      const helm={...newHelm(),position:-to,lane:to,heading:to===1?Math.PI-.49:.49};
      sail(helm,dt);
      expect(Math.abs(helm.position-to)).toBeGreaterThan(1.8);
      for(let t=dt;t<fastest.duration*.0005-.4;t+=dt) sail(helm,dt);
      expect(Math.abs(helm.position-to)).toBeLessThan(.29);
    }
  }
});

it('checks actual hull position once, clearing the chain after a late turn',()=>{
  const run={...startVoyage(()=>.99),streak:6};
  const helm=newHelm();
  helm.lane=run.waves[0]!.lane;
  expect(nextPassage(run)).toBe(run);
  sail(helm,.08);
  expect(receiveWind(run,helm.position)).toMatchObject({phase:'missed',streak:0,gain:0});
  const hit=receiveWind(run,helm.lane*.78);
  expect(hit).toMatchObject({phase:'caught',streak:7,counts:[0,0,1],gain:250,score:250});
  expect(receiveWind(hit,helm.lane)).toBe(hit);
  expect(bonus(20)).toBe(2.5);
});

it('reports final counts, including a miss on the last passage, and stops at the dock',()=>{
  let run=startVoyage(()=>0);
  for(let i=0;i<7;i++) run=nextPassage(receiveWind(run,run.waves[i]!.lane));
  expect(docked(run)).toBe(false);
  run=receiveWind(run,run.waves[6]!.lane);
  expect(run.counts).toEqual([5,2,0]);
  expect(docked(run)).toBe(true);
  expect(nextPassage(run)).toBe(run);
});

it('keeps the turning circle clear of both shores, rocks and pier supports',()=>{
  const hull=surveyJunk(),bay=bayTerrain();
  const vertices=bay.getAttribute('position');
  let min=Infinity;
  // Test the complete swept path against a conservative box for each face.
  // Even the middle of a long wharf beam must clear the bow and stern.
  for(let i=0;i<vertices.count;i+=3) {
    const x0=vertices.getX(i),x1=vertices.getX(i+1),x2=vertices.getX(i+2);
    const z0=vertices.getZ(i),z1=vertices.getZ(i+1),z2=vertices.getZ(i+2);
    const dx=Math.max(0,Math.min(x0,x1,x2)-spacing,-Math.max(x0,x1,x2)-spacing);
    const dz=Math.max(0,Math.min(z0,z1,z2),-Math.max(z0,z1,z2));
    min=Math.min(min,Math.hypot(dx,dz));
  }
  const p=hull.getAttribute('position');
  let extent=0;
  for(let i=0;i<p.count;i++) extent=Math.max(extent,Math.hypot(p.getX(i),p.getZ(i)));
  expect(min).toBeGreaterThan(extent+.25);
  hull.dispose();
  bay.dispose();
});
