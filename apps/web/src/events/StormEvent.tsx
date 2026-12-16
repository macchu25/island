import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { at, randomSequence, type Point } from '../cloud/geometry';
import { stations, beacon, buoy, crossings, rodHeight } from './stormCoast';
import { canTap, finishedStorm, multiplier, phaseMs, samples, startStorm, stepStorm, STRIKES,
  tapStation, type Storm } from './storm';
import './storm.css';

export function useStorm(player:string) {
  const key = 'chemimon.storm.practice.' + player;
  const [best, setBest] = useState(() => {
    try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
  });
  const [run, setRun] = useState<Storm>();
  const deadline = useRef(0);
  const finished = run && finishedStorm(run);
  const tap = useCallback((station:number) => {
    const expired = performance.now() >= deadline.current;
    setRun(r => r && tapStation(r,station,expired));
  }, []);

  useLayoutEffect(() => {
    if (!run || finished) return;
    const ms = phaseMs(run);
    deadline.current = performance.now() + ms;
    const timer = window.setTimeout(() => setRun(r => r===run ? stepStorm(run) : r),ms);
    return () => window.clearTimeout(timer);
  }, [run, finished]);

  useEffect(() => {
    if (!run || !finished || run.score <= best) return;
    setBest(run.score);
    try { localStorage.setItem(key, String(run.score)); } catch { /* Keep the session record. */ }
  }, [best, key, run, finished]);

  const active = !!run && !finished;
  useEffect(() => {
    if (!active) return;
    function onKey(e:KeyboardEvent) {
      if (!e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey && /^[123]$/.test(e.key)) tap(Number(e.key)-1);
    }
    window.addEventListener('keydown',onKey);
    return () => window.removeEventListener('keydown',onKey);
  }, [active,tap]);

  return { run, active, best, tap, start:()=>setRun(startStorm()), reset:()=>setRun(undefined) };
}

type Game = ReturnType<typeof useStorm>;
const projection = ([x,y,z]:Point) => ({
  left: `calc(50% + ${x} * var(--map-unit))`,
  top: `calc(50% + ${(z-y)/Math.SQRT2} * var(--map-unit))`,
});

// Subdivide the main channel and its forks independently. The end always meets the metal tip.
function lightning([x,y,z]:Point, seed:number) {
  const random = randomSequence(seed);
  type V = [number,number];
  const tip:V = [x*100,100*(z-y-rodHeight)/Math.SQRT2];
  function split(a:V,b:V,spread:number,depth:number):V[] {
    if (!depth) return [b];
    const mid:V = [(a[0]+b[0])*.5+spread*(random()-.5),(a[1]+b[1])*.5+spread*.6*(random()-.5)];
    return [...split(a,mid,spread*.58,depth-1),...split(mid,b,spread*.58,depth-1)];
  }
  const start:V = [tip[0]+(x>0 ? -450 : 450),-1080];
  const elbow:V = x===0 ? [282,-623] : [x*65,-555];
  const line = [start,...split(start,elbow,290,5),...split(elbow,tip,173,5)];
  const path = (points:V[])=>'M'+points.join(' L');
  let forks = '';
  for (const i of [33,41,45,52,58,61]) {
    const a = line[i]!;
    const end:V = [a[0]+(i%2 ? -1:1)*(70+random()*146), a[1]+25+random()*97];
    const branch = [a,...split(a,end,95,4)];
    const p = branch[7]!;
    forks += path(branch)+path([p,...split(p,[p[0]+63,p[1]+51],33,3)]);
  }
  return { main:path(line), forks };
}

const bolts = stations.map((p,i)=>lightning(p,789+i*731));
const bulbs = [
  at(beacon,0,3.32,.38), at(buoy,0,.68,0),
  [8.25,-.05,6.33], [8.99,1.6,-3.85], [10.11,1.6,-3.85],
  ...crossings.flatMap(({point})=>[0,1].flatMap(t=>[-.51,.51].map(side=>point(t,side,1.05)))),
] as Point[];

export function StormField({run,tap}:Game) {
  const turn = run?.turns[run.index];
  const target = turn?.target ?? 1;
  const bolt = bolts[target]!;
  return <div className="storm-field" data-phase={run?.phase ?? 'idle'}>
    <div className="storm-beam" style={projection(bulbs[0]!)} />
    {bulbs.map((p,i)=><i className="storm-lamp" key={i} style={projection(p)} />)}
    {(!run || run.phase==='strike' || run.phase==='collect') &&
      <svg aria-hidden="true" className="storm-bolt" viewBox="-1100 -1100 2200 1200" fill="none" strokeLinejoin="round">
        <path d={bolt.forks} stroke="#afcdff" strokeWidth="1.9" />
        <path d={bolt.main} stroke="#85bbff" strokeWidth="9" />
        <path d={bolt.main} stroke="white" strokeWidth="4.1" />
      </svg>}
    {stations.map((base,i)=>{
      const focus = i===target;
      const phase = focus ? run?.phase : undefined;
      const label = phase==='collect' ? 'Thu ' + samples[turn!.sample] :
        phase==='charge' || phase==='strike' ? 'Chờ' :
        phase==='caught' ? '+' + run!.gain + ' · ' + samples[turn!.sample] : '';
      return <button key={i} type="button" disabled={!run || !canTap(run)}
        className="storm-rod" style={projection(at(base,0,1.46,0))}
        data-state={phase ?? (focus && !run ? 'idle' : 'off')} aria-keyshortcuts={String(i+1)}
        aria-label={('Trạm ' + (i+1) + ' ' + label).trim()} onClick={()=>tap(i)}>
        <span className="storm-core" />
        <span className="storm-tip" />
        <span className="storm-badge"><b>{i+1}</b>{label}</span>
      </button>;
    })}
  </div>;
}

const message = {
  charge:'Đợi sét đánh vào trạm sáng vàng',
  strike:'Sét đang đánh, chưa lấy mẫu!',
  collect:'Chạm vào trạm xanh để lấy mẫu',
  caught:'Đã thu mẫu',
  early:'Quá sớm · Đứt chuỗi',
  wrong:'Nhầm trạm · Đứt chuỗi',
  late:'Mẫu đã tan · Đứt chuỗi',
};

export function StormHUD({run,active,start}:Game) {
  const current = run?.turns[run.index];
  const finished = !!run && !active;
  const hint = run?.phase==='caught' ? 'Đã thu ' + samples[current!.sample] + ' · +' + run.gain + ' điểm'
    : run ? message[run.phase] : 'Đợi sét đánh, rồi chạm trạm xanh để thu mẫu.';
  return <>
    {run && <div className="hail-score">
      <span>Đợt {run.index+1}/{STRIKES}</span><b>{run.score} điểm</b>
      <span>Chuỗi {run.streak} · ×{multiplier(run.streak)}</span>
    </div>}
    <footer aria-live="polite">
      <div>
        {run && <div className="storm-steps" aria-hidden="true">
          {run.turns.map((_,i)=><span key={i} data-result={run.results[i]}>
            {i===run.index && run.phase==='collect' && <i style={{animationDuration:phaseMs(run)+'ms'}} />}
          </span>)}
        </div>}
        <strong>{finished ? 'Kết thúc luyện tập · ' + run.score + ' điểm' : hint}</strong>
        <p>{finished ? samples.map((s,i)=>s+' × '+run.counts[i]).join('   ·   ') :
          active ? 'Chọn trạm bằng chuột hoặc phím 1, 2, 3' :
            STRIKES+' đợt   ·   NO +1   ·   NO₂ +10   ·   O₃ +100'}</p>
      </div>
      {!active && <button onClick={start}>{finished ? 'Chơi lại' : 'Bắt đầu luyện tập'}</button>}
    </footer>
  </>;
}
