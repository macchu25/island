export const samples = ['NO','NO₂','O₃'] as const;
export const values = [1,10,100] as const;
const deck = [0,0,0,0,0,1,1,1,2] as const;
export const STRIKES = deck.length;
type Phase = 'charge' | 'strike' | 'collect' | 'caught' | 'early' | 'wrong' | 'late';

export function startStorm(random = Math.random) {
  // Every practice run offers the same mix of samples in a different order.
  const bag = [...deck];
  let previous = -1;
  const turns = deck.map((_, i) => {
    const choices = ([0,1,2] as const).filter(s=>s !== previous);
    const target = choices[Math.floor(random()*choices.length)]!;
    previous = target;
    const sample = bag.splice(Math.floor(random()*bag.length),1)[0]!;
    return {target, sample, chargeMs:1150 + Math.floor(random()*800), collectMs:2200 - i*100};
  });
  return {
    turns, index:0, phase:'charge' as Phase, score:0, streak:0, gain:0,
    counts:[0,0,0], results:[] as boolean[],
  };
}
export type Storm = ReturnType<typeof startStorm>;

export const finishedStorm = (run:Storm) => run.results.length === run.turns.length;
export const canTap = (run:Storm) => run.phase==='charge' || run.phase==='strike' || run.phase==='collect';
export const multiplier = (streak:number) => Math.min(2.5,1+Math.floor(streak/2)*.5);

export function phaseMs(run:Storm) {
  const turn = run.turns[run.index]!;
  switch (run.phase) {
    case 'charge': return turn.chargeMs;
    case 'strike': return 360;
    case 'collect': return turn.collectMs;
    default: return 1050;
  }
}

function resolve(run:Storm, phase:'caught'|'early'|'wrong'|'late') {
  const sample = run.turns[run.index]!.sample;
  const hit = phase==='caught';
  const gain = hit ? Math.floor(values[sample]*multiplier(run.streak)) : 0;
  return { ...run, phase, gain, score:run.score+gain, streak:hit ? run.streak+1 : 0,
    results:[...run.results,hit], counts:run.counts.map((n,i)=> n+Number(hit && i===sample)) };
}

export function stepStorm(run:Storm):Storm {
  if (finishedStorm(run)) return run;
  switch (run.phase) {
    case 'charge': return { ...run, phase:'strike' };
    case 'strike': return { ...run, phase:'collect' };
    case 'collect': return resolve(run,'late');
    default: return { ...run, phase:'charge', index:run.index+1, gain:0 };
  }
}

export function tapStation(run:Storm, station:number, expired=false):Storm {
  if (!canTap(run) || !Number.isInteger(station) || station<0 || station>2) return run;
  if (run.phase!=='collect') return resolve(run,'early');
  if (expired) return resolve(run,'late');
  return resolve(run,station===run.turns[run.index]!.target ? 'caught':'wrong');
}
