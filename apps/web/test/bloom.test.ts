import { Box3, Object3D, Triangle, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { randomSequence } from '../src/cloud/geometry';
import { driftPoint, finishedBloom, multiplier, nextBloom, resolveBloom, startBloom } from '../src/events/bloom';
import { coralReef } from '../src/events/reef';
import { reefFish } from '../src/events/reefLife';
import { schoolSizes, swimFish } from '../src/events/reefScene';

it('mixes a fixed collection of samples and tightens the timing window each round',()=>{
  for(const random of [()=>0,()=>.999999,randomSequence(2910)]){
    const {blooms}=startBloom(random);
    expect(blooms.map(b=>b.species).sort()).toEqual([0,0,0,0,0,1,1,1]);
    for(const [i,b] of blooms.entries()){
      expect(b.start).toBeGreaterThan(.2);
      expect(b.end).toBeLessThan(1);
      expect(b.fillMs*(b.end-b.start)).toBeGreaterThan(500);
      if(!i) continue;
      const last=blooms[i-1]!;
      expect(b.x<50).not.toBe(last.x<50);
      expect(b.driftMs).toBeLessThan(last.driftMs);
      expect(b.flow).toBeGreaterThan(last.flow);
      expect(b.fillMs*(b.end-b.start)).toBeLessThan(last.fillMs*(last.end-last.start));
    }
  }
});

it('keeps the whole dial inside the usable play area throughout the drift',()=>{
  for(const random of [()=>0,()=>.999999,randomSequence(72)]) {
    for(const b of startBloom(random).blooms){
      for(let ms=0;ms<=b.driftMs;ms+=80){
        const {x,y}=driftPoint(b,ms/1000);
        if(x<20 || x>80 || y<28 || y>65) throw new Error('Dial outside the lagoon');
      }
    }
  }
});

it('accepts both ends of the green zone and locks out repeated releases',()=>{
  const run=startBloom(()=>.99), sample=run.blooms[0]!;
  const min=sample.start*sample.fillMs, max=sample.end*sample.fillMs;
  expect(nextBloom(run)).toBe(run);
  expect(resolveBloom(run,min-1).outcome).toBe('early');
  expect(resolveBloom(run,max+1).outcome).toBe('overflow');
  for(const held of [min,max]){
    const hit=resolveBloom(run,held);
    expect(hit).toMatchObject({score:100,gain:100,counts:[0,1],streak:1,outcome:'caught'});
    expect(resolveBloom(hit,null)).toBe(hit);
    expect(resolveBloom(hit,held)).toBe(hit);
  }
});

it('breaks the chain on all misses, preserving the previous samples',()=>{
  const run={...startBloom(),score:150,streak:4,counts:[5,1]};
  for(const [held,outcome] of [[null,'escaped'],[0,'early'],[5000,'overflow']] as const){
    const missed=resolveBloom(run,held);
    expect(missed).toMatchObject({score:150,counts:[5,1],streak:0,gain:0,outcome});
    expect(nextBloom(missed)).toMatchObject({index:1,outcome:null});
  }
});

it('applies the chain to the following sample and stops at eight',()=>{
  let run=startBloom(()=>0);
  for(const gain of [10,10,15,15,20,200,250,250]){
    const sample=run.blooms[run.index]!;
    run=resolveBloom(run,sample.fillMs*(sample.start+sample.end)/2);
    expect(run.gain).toBe(gain);
    run=nextBloom(run);
  }
  expect(finishedBloom(run)).toBe(true);
  expect(run).toMatchObject({score:770,counts:[5,3],streak:8,index:7});
  expect(multiplier(10)).toBe(2.5);
  expect(nextBloom(run)).toBe(run);
});

it('keeps the fish clear of the seabed, coral and arch for a full circuit',()=>{
  const reef=coralReef();
  const points=reef.getAttribute('position');
  const box=new Box3(),face=new Triangle(),near=new Vector3();
  const fish=new Object3D();
  for(const [k,count] of schoolSizes.entries()){
    const geometry=reefFish(k===0);
    geometry.computeBoundingSphere();
    const samples=[];
    box.makeEmpty();
    for(let i=0;i<count;i++) for(let t=0;t<=34;t+=.25){
      swimFish(fish,k===1,i,t);
      const sphere=geometry.boundingSphere!.clone().applyMatrix4(fish.matrix);
      samples.push(sphere);
      box.expandByPoint(sphere.center);
    }
    box.expandByScalar(.55);
    for(let j=0;j<points.count;j+=3){
      face.setFromAttributeAndIndices(points,j,j+1,j+2);
      if(!box.intersectsTriangle(face)) continue;
      for(const s of samples){
        face.closestPointToPoint(s.center,near);
        if(s.containsPoint(near)) throw new Error('School '+k+' hits reef at '+near.toArray().join(','));
      }
    }
    geometry.dispose();
  }
  reef.dispose();
});
