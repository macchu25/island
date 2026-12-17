import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Point } from '../cloud/geometry';
import { decks, vent } from './sulfurTerrain';
import { advanceSulfur, bonus, ended, gases, rain, RAIN_MS, ROOFS, shield, SHOWERS,
  startSulfur, type Sulfur } from './sulfur';
import './sulfur.css';

const preview = [1,3];
const projection = ([x,y,z]:Point, height=0) => ({
  left: `calc(50% + ${x} * var(--map-unit))`,
  top: `calc(50% + ${(z-y-height)/Math.SQRT2} * var(--map-unit))`,
});

export function useSulfur(player:string) {
  const key = 'chemimon.sulfur.practice.'+player;
  const [run,setRun] = useState<Sulfur>();
  const [best,setBest] = useState(()=>{
    try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
  });
  const finished = !!run && ended(run);
  const active = !!run && !finished;
  const deadline = useRef(0);
  const forecast = run?.forecasts[run.index];
  const phase = run?.phase;
  const toggle = useCallback((id:number)=>{
    if (performance.now()<deadline.current) setRun(r=>r && shield(r,id));
  },[]);

  // A roof change keeps the same forecast object and never restarts the countdown.
  useLayoutEffect(()=>{
    if(!active || !forecast) return;
    const ms = phase==='prepare' ? forecast.duration : RAIN_MS;
    deadline.current = performance.now()+ms;
    const timer = window.setTimeout(()=>{
      setRun(r=>{
        if(!r || r.phase!==phase || r.forecasts[r.index]!==forecast) return r;
        return phase==='prepare' ? rain(r) : advanceSulfur(r);
      });
    },ms);
    return ()=>window.clearTimeout(timer);
  },[active,phase,forecast]);

  useEffect(()=>{
    if(!run || !finished || run.score<=best) return;
    setBest(run.score);
    try { localStorage.setItem(key,String(run.score)); } catch { /* Keep the in-memory record. */ }
  },[run,finished,best,key]);

  useEffect(()=>{
    if(phase!=='prepare') return;
    function onKey(e:KeyboardEvent) {
      if(!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && /^[1-5]$/.test(e.key)) toggle(Number(e.key)-1);
    }
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[phase,toggle]);

  const record=finished ? Math.max(best,run.score) : best;
  return {run,forecast,active,best:record,toggle,covered:run?.covers ?? preview,
    start:()=>setRun(startSulfur()), reset:()=>setRun(undefined),
    confirm:()=>setRun(r=>r && r.covers.length===ROOFS ? rain(r) : r)};
}

type Game = ReturnType<typeof useSulfur>;

function Cloud({from,target,wind,falling,onRoof}:{
  from:number; target:number; wind:number; falling:boolean; onRoof:boolean;
}) {
  return <div className="sulfur-cloud" style={projection(decks[falling ? target : from]!,4.23)}
    data-from={from+1} data-wind={wind} data-falling={falling} data-roof={onRoof}
    role="img" aria-label={falling ? 'Mưa tại trạm '+(target+1) : 'Mây trên trạm '+(from+1)}>
    <svg viewBox="0 0 116 80" fill="none">
      <path d="M25 56C0 57 0 21 24 20Q34 -2 55 7Q72 0 83 19C112 12 120 53 94 56Z"
        fill="#be7019" stroke="#432428" strokeWidth="5" strokeLinejoin="round"/>
      <path d="M23 48C2 44 8 21 26 22Q35 1 55 10Q74 5 80 22C110 15 114 47 94 48Z" fill="#ffd348"/>
      <path d="M16 36Q17 26 30 27Q36 9 52 14M66 14Q73 16 76 23"
        stroke="#fff6b3" strokeWidth="5" strokeLinecap="round"/>
      <path d="M28 60l-5 11m33-11-5 11m33-11-5 11" stroke="#46202a" strokeWidth="10" strokeLinecap="round"/>
      <path d="M28 60l-5 11m33-11-5 11m33-11-5 11" stroke="#ffe451" strokeWidth="6" strokeLinecap="round"/>
      {!falling && wind!==0 && <path d="M40 34H73M62 24l12 10-12 10" stroke="#673015" strokeWidth="6"
        strokeLinecap="round" strokeLinejoin="round" transform={wind<0 ? 'translate(115 0) scale(-1 1)' : undefined}/>}
    </svg>
    {falling && Array.from({length:17},(_,i)=><i key={i} style={{
      left:(10+i*23%83)+'%',animationDelay:(.32+i%7*.063)+'s',
    }}/>)}
  </div>;
}

export function SulfurField({run,forecast,covered,toggle}:Game) {
  const falling = run?.phase==='rain';
  const clouds = forecast?.clouds ?? preview.map(from=>({from,target:from,sample:0}));
  return <div className="sulfur-field">
    <div aria-hidden="true" className="sulfur-vent" style={projection(vent)}>
      {Array.from({length:22},(_,i)=><i key={i} style={{
        left:(28+((i*17)%45))+'%',animationDelay:-(i*.36)+'s',animationDuration:(2.2+i%6*.49)+'s',
      }}/>)}
    </div>
    {clouds.map(c=><Cloud key={(run?.index ?? -1)+'-'+c.from} {...c}
      wind={forecast?.wind ?? 0} falling={falling} onRoof={covered.includes(c.target)}/>)}
    {decks.map((p,i)=>{
      const on = covered.includes(i);
      const hit = falling && clouds.find(c=>c.target===i);
      const label = hit ? (on ? '✓ ' : '× ')+gases[hit.sample] : on ? 'Đã che' : '';
      return <button key={i} className="sulfur-site" style={projection(p,.75)}
        disabled={run?.phase!=='prepare' || (!on && covered.length===ROOFS)}
        data-outcome={hit ? (on ? 'saved':'lost') : undefined}
        aria-pressed={on} aria-keyshortcuts={String(i+1)}
        aria-label={('Trạm '+(i+1)+' '+label).trim()} onClick={()=>toggle(i)}>
        {hit && on && <em className="sulfur-splash" aria-hidden="true"/>}
        <span><b>{i+1}</b>{label}</span>
      </button>;
    })}
  </div>;
}

export function SulfurHUD({run,active,start,confirm,forecast,covered}:Game) {
  const ready = covered.length===ROOFS;
  const wind = forecast?.wind ?? 0;
  const falling = run?.phase==='rain';
  const weather = wind===0 ? '↓  Mưa thẳng dưới hai đám mây' :
    wind<0 ? '←  Mưa lệch sang trái 1 trạm' : 'Mưa lệch sang phải 1 trạm  →';
  const hint = !run ? 'Dựng 2 mái chắn trước khi mưa rơi.' :
    !active ? 'Kết thúc luyện tập · '+run.score+' điểm' :
    falling ? 'Giữ được '+run.saved+'/2 mẫu · +'+run.gain+' điểm' : weather;
  return <>
    {run && <div className="hail-score"><span>Đợt {run.index+1}/{SHOWERS}</span>
      <b>{run.score} điểm</b><span>Chuỗi {run.streak} · ×{bonus(run.streak)}</span></div>}
    {active && !falling && <div key={run?.index} className="hail-time" style={{animationDuration:forecast!.duration+'ms'}}/>}
    <footer aria-live="polite">
      <div><strong>{hint}</strong>
        <p>{!run ? '6 đợt · SO₂ +1 · H₂S +10 · H₂SO₄ +100' :
          !active ? gases.map((s,i)=>s+' × '+run.counts[i]).join('   ·   ') :
          falling ? run.saved===ROOFS ? 'Cả hai trạm đều an toàn' : 'Mẫu dính mưa làm đứt chuỗi' :
          ready ? 'Bấm lại trạm đã che để đổi mái' : 'Mái chắn '+covered.length+'/2 · Chọn trạm bằng chuột hoặc phím 1–5'}</p>
      </div>
      {!active ? <button onClick={start}>{run ? 'Chơi lại' : 'Bắt đầu luyện tập'}</button>
        : !falling && <button disabled={!ready} onClick={confirm}>Đón mưa</button>}
    </footer>
  </>;
}
