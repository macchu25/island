import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { randomSequence } from '../src/cloud/geometry';
import { advanceMist, chooseMist, completeMist, sealName, startMist, vents } from '../src/events/iodine';
import { mistCoast } from '../src/events/mistCoast';
import { inletCamera } from '../src/events/mistScene';

it('gives each tide exactly one answer and uses both ring counts after the tutorial',()=>{
  for(const random of [()=>0,()=>.99999,randomSequence(7413),randomSequence(120)]){
    const {tides}=startMist(random);
    expect(tides.map(t=>t.columns.length)).toEqual([3,3,5,5,7,7,7]);
    for(const [i,{target,columns,duration}] of tides.entries()){
      expect(new Set(columns.map(c=>c.site)).size).toBe(columns.length);
      expect(columns.filter(c=>sealName(c.seal)===sealName(target.seal))).toEqual([target]);
      expect(target.site).not.toBe(tides[i-1]?.target.site);
      expect(duration).toBe(12000-900*i);
      if(i<2) expect(columns.every(c=>c.seal.rings===1)).toBe(true);
      else expect(columns.some(c=>c.seal.shape===target.seal.shape && c.seal.rings!==target.seal.rings)).toBe(true);
    }
  }
});

it('ignores absent sites and duplicate inputs and caps the streak bonus',()=>{
  let run=startMist();
  expect(chooseMist(run,-1)).toBe(run);
  expect(advanceMist(run)).toBe(run);
  for(const gain of [100,100,150,150,200,200,250]){
    const hit=chooseMist(run,run.tides[run.index]!.target.site);
    expect(hit.gain).toBe(gain);
    expect(chooseMist(hit,null)).toBe(hit);
    run=advanceMist(hit);
  }
  expect(completeMist(run)).toBe(true);
  expect(run).toMatchObject({score:1150,samples:7,streak:7});
  expect(advanceMist(run)).toBe(run);
});

it('distinguishes a wrong seal from timeout and keeps prior catches in either case',()=>{
  const run={...startMist(),index:6,score:200,samples:2,streak:2};
  const {columns,target}=run.tides[6]!;
  const twin=columns.find(c=>c.seal.shape===target.seal.shape && c.site!==target.site)!;
  const wrong=chooseMist(run,twin.site),timeout=chooseMist(run,null);
  expect(wrong.phase).toBe('wrong');
  expect(timeout.phase).toBe('timeout');
  for(const outcome of [wrong,timeout]){
    expect(completeMist(outcome)).toBe(true);
    expect(outcome).toMatchObject({score:200,samples:2,gain:0,streak:0});
  }
});

it('keeps each projected search area clear of its neighbours and the footer',()=>{
  for(const [width,height] of [[1024,768],[1280,720],[1440,900],[1680,800],[1920,1080]] as const){
    const camera=inletCamera(width/height);
    const size=Math.min(height*.13,width*.1);
    const points=vents.map(([x,z])=>{
      const p=new Vector3(x,0,z).project(camera);
      return {x:(1+p.x)*width/2,y:(1-p.y)*height/2};
    });
    for(const [i,p] of points.entries()){
      expect(p.y+.13*size*1.27).toBeLessThan(height*.98-76);
      expect(p.x).toBeGreaterThan(size/2);
      expect(p.x).toBeLessThan(width-size/2);
      for(const q of points.slice(i+1)){
        expect(Math.abs(p.x-q.x)>size || Math.abs(p.y-q.y)>size*1.27).toBe(true);
      }
    }
  }
});

it('leaves every mist source visible from the camera with no rocks or buildings in front',()=>{
  const {geometry,glow}=mistCoast();
  const material=new MeshBasicMaterial({side:DoubleSide});
  const landscape=new Mesh(geometry,material);
  const eye=inletCamera(16/9).position;
  for(const [x,z] of vents){
    const dir=new Vector3(x,0,z).sub(eye);
    const ray=new Raycaster(eye,dir.clone().normalize(),0,dir.length());
    expect(ray.intersectObject(landscape)).toHaveLength(0);
  }
  geometry.dispose();
  glow.dispose();
  material.dispose();
});
