import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BUOYS, NIGHT_SAMPLES, sampleNight, signal, startNight, streakFactor, sweepAt, WATCHES,
  type Beacon, type NightRun } from './moonless';
import './moonless.css';

export function useMoonless(player:string) {
  const key = 'chemimon.moonless.practice.' + player;
  const [run,setRun] = useState<NightRun>();
  const beacon = useRef<Beacon>({sweep:null}).current;
  const [best,save] = useState(()=>{
    try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
  });
  useEffect(()=>{
    if (!run?.finished || run.score<=best) return;
    save(run.score);
    try { localStorage.setItem(key,String(run.score)); } catch { /* Keep this session's record. */ }
  },[run,best,key]);
  return {run,setRun,beacon,active:!!run&&!run.finished,best:run?.finished ? Math.max(run.score,best) : best,
    start:()=>setRun(startNight()),reset:()=>setRun(undefined)};
}
type Night = ReturnType<typeof useMoonless>;

export function MoonlessField({run,setRun,active,beacon}:Night) {
  const field = useRef<HTMLDivElement>(null);
  const watch = run?.watch;
  useLayoutEffect(()=>{
    if (!active || watch===undefined) return;
    const root = field.current!;
    const targets = Array.from(root.querySelectorAll('button'));
    let start = performance.now(), frame = 0, hidden = document.hidden ? start : null;
    let expired = 0, ended = false;

    const update = (press?:number)=>{
      if (hidden!==null || ended) return;
      const sweep = sweepAt(watch, (performance.now()-start)/1000);
      beacon.sweep = sweep;
      let misses = 0;
      targets.forEach((target,i)=>{
        const {phase,left} = signal(sweep,i);
        if (phase==='late') misses++;
        if (phase!==target.dataset.phase) target.dataset.phase = phase;
        if (phase==='ready') target.style.setProperty('--remaining',String(left));
      });
      if (press!==undefined || misses!==expired || sweep.done) {
        expired = misses;
        ended = sweep.done;
        setRun(prev=>prev && prev.watch===watch ? sampleNight(prev,sweep,press) : prev);
      }
    };
    const tick = ()=>{
      update();
      if (!ended) frame=requestAnimationFrame(tick);
    };
    function visibility() {
      if (document.hidden) hidden=performance.now();
      else if (hidden!==null) {
        start+=performance.now()-hidden;
        hidden=null;
      }
    }
    const select = targets.map((_,i)=>()=>update(i));
    const key = (event:KeyboardEvent)=>{
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      const i = Number(event.key)-1;
      if (!select[i]) return;
      event.preventDefault();
      update(i);
    };
    targets.forEach((button,i)=>button.addEventListener('click',select[i]!));
    window.addEventListener('keydown',key);
    document.addEventListener('visibilitychange',visibility);
    tick();
    return ()=>{
      cancelAnimationFrame(frame);
      beacon.sweep=null;
      targets.forEach((button,i)=>button.removeEventListener('click',select[i]!));
      window.removeEventListener('keydown',key);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[watch,active,setRun,beacon]);

  if (!run || !active) return null;
  return <div className="night-field" key={run.watch} ref={field}>
    {BUOYS.map((_,i)=>{
      const reading = run.readings[i] ?? null;
      const rare = run.rare[run.watch]===i;
      const formula = NIGHT_SAMPLES[rare?1:0];
      const hit = typeof reading==='number';
      return <button key={i} className="night-buoy" data-rare-night={rare} disabled={reading!==null}
        aria-keyshortcuts={String(i+1)} style={{left:'var(--buoy-x'+i+')',top:'var(--buoy-y'+i+')'}}>
        {reading===null ? <>
          <span className="night-name">{formula}</span>
          <svg aria-hidden="true" viewBox="0 0 100 100" fill="none">
            <circle cx="50" cy="50" r="42" stroke="#06192c" strokeWidth="5" opacity=".64"/>
            <circle cx="50" cy="50" r="42" stroke="currentColor" strokeWidth="2" strokeDasharray="3 5"/>
            <circle className="night-ring" cx="50" cy="50" r="42" stroke="currentColor" strokeWidth="6"
              pathLength="1" transform="rotate(-90 50 50)"/>
          </svg>
          <span className="night-cue"><b>{i+1}</b><span>Chờ đèn</span><span>Đang chiếu</span><span>Thu ngay</span></span>
        </> : <strong data-hit={hit} role="status">{hit ? '+'+reading+' · '+formula :
          reading==='early'?'Quá sớm':reading==='lit'?'Còn sáng':'Quá muộn'}</strong>}
      </button>;
    })}
  </div>;
}

export function MoonlessHUD({run,start}:Night) {
  return <>
    {run && <div className="hail-score">
      <span>Lượt {run.watch+1}/{WATCHES}</span><b>{run.score} điểm</b>
      <span>Chuỗi {run.streak} · ×{streakFactor(run.streak)}</span>
    </div>}
    <footer aria-live="polite">
      {!run ? <div><strong>Thu mẫu khi đèn biển vừa quét qua</strong>
        <p>Bấm phao hoặc phím 1–3 khi vòng chuyển xanh. Có 5 lượt quét.</p></div>
        :run.finished ? <div><strong>Đã thu {run.counts[0]!+run.counts[1]!}/{WATCHES*BUOYS.length} mẫu · {run.score} điểm luyện tập</strong>
          <p>{NIGHT_SAMPLES.map((s,i)=>s+' × '+run.counts[i]).join(' · ')}</p></div>
        :<div><strong>{run.watch%2?'← Quét sang trái':'Quét sang phải →'} · Bấm phao xanh hoặc phím 1–3</strong>
          <p>N₂O₅ +10 · NO₃• +100 · Bấm sai lúc hoặc bỏ lỡ sẽ mất chuỗi.</p></div>}
      {(!run || run.finished) && <button onClick={start}>{run?'Chơi lại':'Bắt đầu luyện tập'}</button>}
    </footer>
  </>;
}
