export const MARINE_SAMPLES = ['DMS','CS₂','OCS'] as const;
const points = [1,10,100] as const;
const bag = [0,0,0,0,0,1,1,2] as const;
export const PASSAGES=bag.length;
export const SAMPLE_REPORT_MS=1600;
export const CHANNELS=[-1,0,1] as const;
export type Channel = typeof CHANNELS[number];
export type Helm = { lane:Channel; position:number; heading:number; speed:number };
export function newHelm():Helm {
  return {lane:0,position:0,heading:.49,speed:0};
}

// Distances are in channel widths. Turn the bow before taking up speed on the
// opposite tack. Brake as the boat gets close to the chosen course.
export function sail(helm:Helm,seconds:number) {
  let dt=Math.min(.12,seconds);
  while(dt>0) {
    const step=Math.min(dt,1/90);
    const distance=helm.lane-helm.position;
    const direction=Math.sign(distance);
    if(Math.abs(distance)>.005) {
      const yaw=direction>0 ? .49 : Math.PI-.49;
      helm.heading+=(yaw-helm.heading)*(1-Math.exp(-8*step));
    }
    const drive=Math.max(0,Math.cos(helm.heading)*direction);
    const velocity=direction*drive*Math.min(2.04,Math.abs(distance)*7.6);
    helm.speed+=(velocity-helm.speed)*(1-Math.exp(-13*step));
    if(Math.abs(distance)<.001 || (distance-helm.speed*step)*direction<=0) {
      helm.position=helm.lane;
      helm.speed=0;
    } else {
      helm.position=Math.max(-1,Math.min(1,helm.position+helm.speed*step));
    }
    dt-=step;
  }
}

export function startVoyage(random=Math.random) {
  const pool=[...bag];
  let last=0;
  const waves=bag.map((_,i)=>{
    const sample=pool.splice(Math.floor(random()*pool.length),1)[0]!;
    const options=CHANNELS.filter(x=>x!==last);
    const lane=options[Math.floor(random()*options.length)]!;
    last=lane;
    const other=CHANNELS.filter(x=>x!==lane);
    const first=i<2 ? lane : other[Math.floor(random()*other.length)]!;
    const swap=first!==lane;
    const rest=([0,1,2] as const).filter(s=>s!==sample);
    if(random()<.5) rest.reverse();
    const currents=CHANNELS.map(to=>({
      to, from: to===lane ? first : to===first ? lane : to,
      sample: to===lane ? sample : rest.pop()!,
    }));
    return {sample,lane,swap,currents,duration:7100-i*340};
  });
  return {
    waves, index:0, phase:'sailing' as 'sailing'|'caught'|'missed',
    score:0, gain:0, streak:0, counts:[0,0,0],
  };
}

export type Voyage=ReturnType<typeof startVoyage>;
export const docked=(v:Voyage)=>v.index===PASSAGES-1 && v.phase!=='sailing';
export const bonus=(streak:number)=>Math.min(2.5,1+.5*Math.floor(streak/2));

// Both marker and foam trail use this same course. Leave the final half of
// each passage for steering after the crosswind, including on the last wave.
export function drift(from:number,to:number,progress:number) {
  const u=Math.max(0,Math.min(1,(progress-.19)/.3));
  const ease=u*u*(3-2*u);
  return {lane:from+(to-from)*ease, lift:(to-from)*Math.sin(u*Math.PI)};
}

export function receiveWind(v:Voyage,position:number):Voyage {
  if(v.phase!=='sailing') return v;
  const {sample,lane}=v.waves[v.index]!;
  if(Math.abs(lane-position)>.29) return {...v,phase:'missed',gain:0,streak:0};
  const gain=Math.floor(points[sample]*bonus(v.streak));
  return {...v,phase:'caught',gain,score:v.score+gain,streak:v.streak+1,
    counts:v.counts.map((count,i)=>count+Number(i===sample))};
}

export function nextPassage(v:Voyage):Voyage {
  if(docked(v) || v.phase==='sailing') return v;
  return {...v,index:v.index+1,phase:'sailing',gain:0};
}
