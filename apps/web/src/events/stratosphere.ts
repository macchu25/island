export const CLOUD_SAMPLES=['HNO₃','HNO₃·3H₂O'] as const;
const bag=[0,0,0,0,0,1,1,1] as const;
export const LEGS=bag.length;
export const REPORT_MS=1350;
export const REQUIRED=.60;
export const PLANE_X=.278;
export const ENTRY=.45, EXIT=.91;
export const clampHeight=(y:number)=>Math.max(.215,Math.min(.767,y));

// Height is measured down from the top of the viewport. Both the view and
// the sampler follow the actual position of the airframe, not the pointer.
export function newFlight(){
  return {y:.472,aim:.472,velocity:0,up:false,down:false,active:false,seconds:0,inside:0};
}
export type Flight=ReturnType<typeof newFlight>;

export function startFlight(random=Math.random){
  const pool=[...bag];
  const highFirst=random()<.5;
  const legs=bag.map((_,i)=>({
    sample:pool.splice(Math.floor(random()*pool.length),1)[0]!,
    height:((i%2===0)===highFirst?.315:.648)+.064*(random()-.5),
    lift:(random()<.5?1:-1)*(.022+i*.008),
    radius:.101-i*.006,
    duration:6.7-i*.32,
  }));
  return {legs,index:0,score:0,streak:0,gain:0,counts:[0,0],result:null as 'hit'|'miss'|null};
}
export type CloudRun=ReturnType<typeof startFlight>;
export type Leg=CloudRun['legs'][number];
export const landed=(r:CloudRun)=>r.index===LEGS-1 && !!r.result;

export function bandAt(leg:Leg,progress:number){
  const u=Math.max(0,Math.min(1,(progress-ENTRY)/(EXIT-ENTRY)));
  return leg.height+leg.lift*(2*u*u*(3-2*u)-1);
}

export function steer(f:Flight,dt:number){
  if(f.up!==f.down) f.aim=clampHeight(f.aim+(f.down?1:-1)*dt*.405);
  const speed=Math.max(-.486,Math.min(.486,(f.aim-f.y)*6.6));
  f.velocity+=(speed-f.velocity)*(1-Math.exp(-13*dt));
  f.y=clampHeight(f.y+f.velocity*dt);
}

// Split at the collection boundaries and use small steps for a consistent
// flight path on slower renderers. Dropped frames must not skip a cloud.
export function fly(f:Flight,leg:Leg,delta:number){
  let remaining=Math.min(.15,delta);
  while(remaining>1e-8 && f.seconds<leg.duration){
    const edge=f.seconds<leg.duration*ENTRY?leg.duration*ENTRY:
      f.seconds<leg.duration*EXIT?leg.duration*EXIT:leg.duration;
    const step=Math.min(remaining,1/90,edge-f.seconds);
    const p=(f.seconds+step*.5)/leg.duration;
    steer(f,step);
    if(p>=ENTRY && p<EXIT && Math.abs(f.y-bandAt(leg,p))<=leg.radius) f.inside+=step;
    f.seconds+=step;
    remaining-=step;
  }
}
export const coverage=(f:Flight,l:Leg)=>Math.min(1,f.inside/(l.duration*(EXIT-ENTRY)));

export function finishLeg(r:CloudRun,f:Flight):CloudRun {
  const leg=r.legs[r.index]!;
  if(r.result || f.seconds<leg.duration) return r;
  if(coverage(f,leg)<REQUIRED) return {...r,result:'miss',gain:0,streak:0};
  const gain=(leg.sample===1?100:10)*Math.min(2.5,1+.5*Math.floor(r.streak/2));
  return {...r,result:'hit',gain,score:r.score+gain,streak:r.streak+1,
    counts:r.counts.map((n,i)=>n+Number(i===leg.sample))};
}

export function nextLeg(r:CloudRun):CloudRun {
  if(!r.result||landed(r)) return r;
  return {...r,index:r.index+1,gain:0,result:null};
}
