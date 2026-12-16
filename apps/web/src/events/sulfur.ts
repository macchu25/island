export const gases = ['SO₂','H₂S','H₂SO₄'] as const;
const worth = [1,10,100] as const;
const winds = [0,0,1,-1,1,-1] as const;
export const SHOWERS = winds.length;
export const STATIONS = 5;
export const ROOFS = 2;
export const RAIN_MS = 2150;

export function startSulfur(random = Math.random) {
  // Only forecast clouds whose drift keeps them on the board.
  const direction = random()<.5 ? 1 : -1;
  const bag = [0,0,0,0,0,0,0,1,1,1,1,2];
  const forecasts = winds.map((w,i)=>{
    const wind = w===0 ? 0 : w*direction;
    const sources = Array.from({length:STATIONS},(_,n)=>n).filter(n=>n+wind>=0 && n+wind<STATIONS);
    const clouds = Array.from({length:ROOFS},()=>{
      const from = sources.splice(Math.floor(random()*sources.length),1)[0]!;
      const sample = bag.splice(Math.floor(random()*bag.length),1)[0]!;
      return {from, target:from+wind, sample};
    });
    return {wind, clouds, duration:8500-i*800};
  });
  return {
    forecasts, index:0, phase:'prepare' as 'prepare'|'rain', covers:[] as number[],
    streak:0, score:0, gain:0, counts:[0,0,0], saved:0,
  };
}
export type Sulfur = ReturnType<typeof startSulfur>;

export const ended = (r:Sulfur) => r.phase==='rain' && r.index===SHOWERS-1;
export const bonus = (streak:number) => Math.min(2.5,1+streak*.5);

export function shield(r:Sulfur,id:number):Sulfur {
  if (r.phase!=='prepare' || id<0 || id>=STATIONS || !Number.isInteger(id)) return r;
  if (r.covers.includes(id)) return {...r,covers:r.covers.filter(x=>x!==id)};
  if (r.covers.length===ROOFS) return r;
  return {...r,covers:[...r.covers,id]};
}

export function rain(r:Sulfur):Sulfur {
  if (r.phase!=='prepare') return r;
  const safe = r.forecasts[r.index]!.clouds.filter(c=>r.covers.includes(c.target));
  const counts = [...r.counts];
  let gain=0;
  for (const c of safe) {
    counts[c.sample] = counts[c.sample]!+1;
    gain += Math.floor(worth[c.sample]!*bonus(r.streak));
  }
  return {...r, phase:'rain', score:r.score+gain, gain, counts, saved:safe.length,
    streak:safe.length===ROOFS ? r.streak+1 : 0};
}

export function advanceSulfur(r:Sulfur):Sulfur {
  if(r.phase!=='rain' || ended(r)) return r;
  return {...r, phase:'prepare', index:r.index+1, covers:[], saved:0, gain:0};
}
