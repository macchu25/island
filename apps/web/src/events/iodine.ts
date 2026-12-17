export const GLYPHS=['Trăng khuyết','Sao','Giọt nước','Hoa'] as const;
export const TIDES=7;
export const REVEAL_MS=1450;
export type Seal={shape:number; rings:number};
export const sealName=(s:Seal)=>GLYPHS[s.shape]+' · '+s.rings+' vòng';

// Locations in the water plane, in keyboard order (far bank, then near).
export const vents=[
  [-2.81,-8.9],[.35,-10.2],[3.61,-8.5],
  [-4.9,.24],[-1.68,1.31],[1.71,1.31],[4.87,.24],
] as const;
const patterns=[[1,3,6],[0,1,2,4,5],[0,1,2,3,4,5,6]] as const;

export function startMist(random=Math.random) {
  let previous=-1;
  const tides=Array.from({length:TIDES},(_,i)=>{
    const sites=patterns[i<2?0:i<4?1:2];
    const pool=Array.from({length:i<2?4:8},(_,j)=>({shape:j%4,rings:1+Math.floor(j/4)}));
    const columns=sites.map(site=>({site,seal:pool.splice(Math.floor(random()*pool.length),1)[0]!}));
    // With five or seven unique seals and only four shapes, at least one
    // pair always exists. Pick from a pair so counting rings matters.
    const options=columns.filter(c=>c.site!==previous && (i<2 ||
      columns.some(other=>other.site!==c.site && other.seal.shape===c.seal.shape)));
    const target=options[Math.floor(random()*options.length)]!;
    previous=target.site;
    return {columns,target,duration:12000-900*i};
  });
  return {tides,index:0,score:0,streak:0,samples:0,gain:0,
    phase:'search' as 'search'|'caught'|'wrong'|'timeout'};
}

export type MistRun=ReturnType<typeof startMist>;
export const completeMist=(r:MistRun)=>r.index===TIDES-1 && r.phase!=='search';

export function chooseMist(r:MistRun,site:number|null):MistRun {
  if(r.phase!=='search') return r;
  const tide=r.tides[r.index]!;
  if(site!==null && !tide.columns.some(c=>c.site===site)) return r;
  if(site!==tide.target.site) return {...r,phase:site===null?'timeout':'wrong',streak:0,gain:0};
  const gain=100*Math.min(2.5,1+.5*Math.floor(r.streak/2));
  return {...r,phase:'caught',gain,score:r.score+gain,samples:r.samples+1,streak:r.streak+1};
}
export function advanceMist(r:MistRun):MistRun {
  if(r.phase==='search'||completeMist(r)) return r;
  return {...r,index:r.index+1,gain:0,phase:'search'};
}
