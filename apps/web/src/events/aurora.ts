export const SPECIES = ['O','N₂*','N₂⁺'] as const;
export const SCANS = 7;
export const READING_MS = 1400;
const points = [1,10,100] as const;

// Normalised screen coordinates measured from the top left. The sky shader
// consumes the same wave coefficients as the scope and the moving target.
export const waves = [
  [.069, 6.6, .29, .15],
  [.048, 11.2, .7, -.21],
  [.022, 18.3, 2.2, .28],
] as const;
export const bandBase = .317;
export function bandY(x:number, seconds:number) {
  return waves.reduce<number>((h,[amp,k,phase,speed])=>h+amp*Math.sin(x*k+phase+seconds*speed),bandBase);
}

export function startAurora(random=Math.random) {
  const bag = [0,0,0,0,1,1,2] as const;
  const pool = [...bag];
  const turns = Array.from({length:SCANS},(_,i)=>({
    species:pool.splice(Math.floor(random()*pool.length),1)[0]!,
    phase:(random()<.5 ? 1 : -1)*(.7+random()*.89),
    speed:.49+i*.082,
    duration:9200-i*520,
    radius:.036-i*.0016,
  }));
  return {
    turns, index:0, state:'tracking' as 'tracking'|'caught'|'missed',
    score:0, gain:0, streak:0, counts:[0,0,0],
  };
}
export type Aurora = ReturnType<typeof startAurora>;
export type Exposure = Aurora['turns'][number];
export const complete = (r:Aurora)=>r.index===SCANS-1 && r.state!=='tracking';
export const multiplier = (streak:number)=>Math.min(2.5,1+Math.floor(streak/2)*.5);
export const clampAim = (x:number)=>Math.max(.04,Math.min(.96,x));

export function targetX(turn:Exposure,ms:number,reduce=false) {
  return .5+.317*Math.sin(turn.phase + ms*.001*turn.speed*(reduce ? .46 : 1));
}

export function scanRadius(turn:Exposure,width:number) {
  return Math.max(30,Math.min(54,width*turn.radius));
}

// Match the projected centre of the star against the actual circle, in pixels.
export function inFocus(dx:number,dy:number,radius:number) {
  return Math.hypot(dx,dy)<=radius;
}

export function scanProgress(value:number, aligned:boolean, dt:number) {
  // Do not credit time spent in a background tab or a long stalled frame.
  const elapsed = Math.max(0,Math.min(dt,100));
  return Math.min(1, Math.max(0,value + elapsed*(aligned ? 1/840 : -1/550)));
}

export function recordScan(run:Aurora,locked:boolean):Aurora {
  if (run.state!=='tracking') return run;
  if (!locked) return {...run,state:'missed',gain:0,streak:0};
  const {species} = run.turns[run.index]!;
  const gain = Math.floor(points[species]*multiplier(run.streak));
  const counts = run.counts.map((n,i)=>n+Number(i===species));
  return {...run,counts,state:'caught',streak:run.streak+1,score:run.score+gain,gain};
}

export function nextScan(run:Aurora):Aurora {
  if (complete(run) || run.state==='tracking') return run;
  return {...run,index:run.index+1,state:'tracking',gain:0};
}
