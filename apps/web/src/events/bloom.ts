export const ALGAE=['CHBr₃','CH₂Br₂'] as const;
const bag=[0,0,0,0,0,1,1,1] as const;
export const BLOOMS=bag.length;
export const RESULT_MS=1420;
export type Outcome='caught'|'early'|'overflow'|'escaped';
export type Harvest={
  species:typeof bag[number]; x:number; y:number; flow:number; driftMs:number;
  fillMs:number; start:number; end:number;
};

export function startBloom(random=Math.random) {
  const pool=[...bag];
  const left=random()<.5;
  const blooms=bag.map((_,i):Harvest=>{
    const start=.235+random()*.345;
    const width=.336-.017*i;
    return {
      species:pool.splice(Math.floor(random()*pool.length),1)[0]!,
      x:(left===(i%2===0)?29:71)+random()*7-3.5,
      y:33+random()*27,flow:.721+.094*i,driftMs:6620-370*i,
      fillMs:3260-i*106,start,end:start+width,
    };
  });
  return {blooms,index:0,score:0,gain:0,streak:0,counts:[0,0],outcome:null as Outcome|null};
}
export type BloomRun=ReturnType<typeof startBloom>;
export const finishedBloom=(r:BloomRun)=>!!r.outcome && r.index===BLOOMS-1;
export const multiplier=(streak:number)=>Math.min(2.5,1+.5*Math.floor(streak/2));

export function driftPoint(b:Harvest,seconds:number){
  const a=seconds*b.flow;
  return {x:b.x+4.96*Math.sin(a),y:b.y+4.04*Math.sin(a*1.657)};
}

// The drift clock only gates the start of sampling. Once the pump has
// latched on, it always gets the full travel of the gauge.
export function resolveBloom(r:BloomRun,heldMs:number|null):BloomRun {
  if(r.outcome) return r;
  const b=r.blooms[r.index]!;
  const outcome=heldMs===null?'escaped':heldMs<b.start*b.fillMs?'early':
    heldMs>b.end*b.fillMs?'overflow':'caught';
  if(outcome!=='caught') return {...r,outcome,streak:0,gain:0};
  const gain=(b.species===1?100:10)*multiplier(r.streak);
  return {...r,outcome,score:r.score+gain,gain,streak:r.streak+1,
    counts:r.counts.map((n,i)=>n+Number(i===b.species))};
}

export function nextBloom(r:BloomRun):BloomRun {
  if(!r.outcome || finishedBloom(r)) return r;
  return {...r,index:r.index+1,gain:0,outcome:null};
}
