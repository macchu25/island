export const BUOYS = [[-4,.4],[0,2.35],[4,.4]] as const;
export const LENS_HEIGHT = .83;
export const WATCHES = 5;
export const NIGHT_SAMPLES = ['N₂O₅', 'NO₃•'] as const;
export const streakFactor = (streak:number) => Math.min(2.5, 1 + .5 * Math.floor(streak / 2));

// The searchlight scans a curved line through the three sampling lenses.
// Distances, including the width of the light at the lens, are in lake units.
const edge = 8.6;
const radius = 1.05;
export function sweepAt(watch:number, elapsed:number) {
  const direction = watch % 2 ? -1 : 1;
  const speed = 2.04 + .39 * watch;
  const x = direction * Math.min(edge, speed * elapsed - edge);
  const z = BUOYS[1][1] - (BUOYS[1][1] - BUOYS[0][1]) * Math.min(1, (x / 4) ** 2);
  const window = 1.54 - .18 * watch;
  return { x, z, direction, speed, window, done:elapsed >= 2 * edge / speed + .73 };
}
export type Sweep = ReturnType<typeof sweepAt>;
export type Beacon = { sweep:Sweep | null };

export function signal(s:Sweep, site:number) {
  const distance = (s.x - BUOYS[site]![0]) * s.direction;
  const left = 1 - (distance - radius) / (s.speed * s.window);
  const phase = distance < -radius ? 'waiting' : distance < radius ? 'lit'
    : left > 0 ? 'ready' : 'late';
  return {phase, left:Math.min(1,Math.max(0,left))} as const;
}

type Reading = 'early'|'lit'|'late'|number|null;
const empty = ():Reading[] => BUOYS.map(()=>null);
export function startNight(random=Math.random) {
  // One rare sample per pass. It always moves to a different buoy.
  let last = -1;
  const rare = Array.from({length:WATCHES},()=>{
    const candidates = BUOYS.map((_,i)=>i).filter(i=>i!==last);
    last = candidates[Math.floor(random()*candidates.length)]!;
    return last;
  });
  return {rare,watch:0,readings:empty(),score:0,streak:0,counts:[0,0],finished:false};
}
export type NightRun = ReturnType<typeof startNight>;

// Expire missed samples in sweep order before resolving an input, including
// clicks between frames. Each buoy can be resolved only once per pass.
export function sampleNight(run:NightRun, sweep:Sweep, press?:number):NightRun {
  if (run.finished) return run;
  let next = run;
  for (let j=0;j<BUOYS.length;j++) {
    const i = sweep.direction===1 ? j : BUOYS.length-1-j;
    if (next.readings[i]!==null) continue;
    const {phase} = signal(sweep,i);
    if (phase!=='late' && press!==i) continue;
    if (next===run) next = {...run,readings:[...run.readings],counts:[...run.counts]};
    if (phase==='ready') {
      const rare = i===run.rare[run.watch];
      const gain = (rare ? 100 : 10) * streakFactor(next.streak);
      next.readings[i] = gain;
      next.score += gain;
      next.streak++;
      const species = rare ? 1 : 0;
      next.counts[species] = next.counts[species]! + 1;
    } else {
      next.streak = 0;
      next.readings[i] = phase==='waiting' ? 'early' : phase;
    }
  }
  if (!sweep.done) return next;
  if (next.watch===WATCHES-1) return {...next,finished:true};
  return {...next,watch:next.watch+1,readings:empty()};
}
