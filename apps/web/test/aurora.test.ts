import { expect, it } from 'vitest';
import { Box3, Triangle, Vector3 } from 'three';
import { cameraPitch, observatory, scopeAngle, scopePivot, telescope } from '../src/events/observatory';
import { slewScope } from '../src/events/auroraScene';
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

it('points the projected telescope axis at the reticle on both sides of the pivot',()=>{
  for(const dx of [-14,-4,0,2,15]){
    const dy=4.2;
    const angle=scopeAngle(dx,dy);
    expect(Math.atan2(Math.sin(angle)*Math.cos(cameraPitch),Math.cos(angle))).toBeCloseTo(Math.atan2(dy,dx));
  }
});

it('brakes at the requested angle without teleporting or overshooting',()=>{
  let pose={angle:.26,speed:0};
  for(const target of [2.7,.37,Math.PI/2]){
    for(let i=0;i<90;i++){
      const next=slewScope(pose.angle,pose.speed,target,1/60);
      expect(Math.abs(next.angle-pose.angle)).toBeLessThanOrEqual(.071);
      expect(next.angle).toBeGreaterThanOrEqual(Math.min(pose.angle,target));
      expect(next.angle).toBeLessThanOrEqual(Math.max(pose.angle,target));
      pose=next;
    }
    expect(pose.angle).toBe(target);
    expect(pose.speed).toBe(0);
  }
});

it('keeps the eyepiece, finder and objective clear of the fork and building through the sweep',()=>{
  const moving=telescope().getAttribute('position');
  const body=new Box3(), hood=new Box3();
  for(let i=0;i<moving.count;i++){
    const v=new Vector3().fromBufferAttribute(moving,i);
    if(Math.abs(v.z)>.5) continue; // The axle itself seats in the bearings.
    if(v.x<1.85 && Math.abs(v.z)<.3) body.expandByPoint(v);
    if(v.x>1.7) hood.expandByPoint(v);
  }
  const fixed=observatory().geometry.getAttribute('position');
  const pivot=new Vector3(...scopePivot);
  const axis=new Vector3(0,0,1);
  const tri=new Triangle();
  const local=new Triangle();
  const nearby=new Box3(new Vector3(-2.6,-1.32,-.36),new Vector3(2.6,2.6,.36));
  for(let i=0;i<fixed.count;i+=3){
    tri.setFromAttributeAndIndices(fixed,i,i+1,i+2);
    for(const v of [tri.a,tri.b,tri.c]) v.sub(pivot);
    if(!nearby.intersectsTriangle(tri)) continue;
    for(let step=0;step<=90;step++){
      local.copy(tri);
      for(const v of [local.a,local.b,local.c]) v.applyAxisAngle(axis,-step*Math.PI/90);
      if(body.intersectsTriangle(local) || hood.intersectsTriangle(local)){
        throw new Error('Obstructed at '+step*2+'° near '+tri.a.toArray().join(','));
      }
    }
  }
});
