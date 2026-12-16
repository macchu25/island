import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { bandY, clampAim, complete, inFocus, multiplier, nextScan, READING_MS, recordScan, scanRadius, SCANS,
  scanProgress, SPECIES, startAurora, targetX, type Aurora } from './aurora';
import './aurora.css';

export function useAurora(player:string) {
  const key='chemimon.aurora.practice.'+player;
  const [run,setRun]=useState<Aurora>();
  const [best,setBest]=useState(()=>{
    try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
  });
  const [aim]=useState(()=>({x:.5,y:.3,active:false}));
  const finished=!!run && complete(run);
  const active=!!run && !finished;

  useEffect(()=>{
    if(!run || !finished || run.score<=best) return;
    setBest(run.score);
    try { localStorage.setItem(key,String(run.score)); } catch { /* Keep the session record. */ }
  },[run,best,finished,key]);

  useEffect(()=>{
    if(!run || !active || run.state==='tracking') return;
    const timer=window.setTimeout(()=>setRun(r=>r===run ? nextScan(run) : r),READING_MS);
    return ()=>window.clearTimeout(timer);
  },[run,active]);

  return {run,aim,best,active,setRun,reset:()=>setRun(undefined),start:()=>{
    aim.x=.5;
    setRun(startAurora());
  }};
}
type Game = ReturnType<typeof useAurora>;

export function AuroraField({run,aim,setRun}:Game) {
  const layer=useRef<HTMLDivElement>(null);
  const target=useRef<HTMLDivElement>(null);
  const crosshair=useRef<HTMLDivElement>(null);
  const ring=useRef<SVGCircleElement>(null);
  const timer=useRef<HTMLDivElement>(null);

  useLayoutEffect(()=>{
    aim.active=!!run;
    return ()=>{ aim.active=false; };
  },[run,aim]);

  useLayoutEffect(()=>{
    if(!run || run.state!=='tracking') return;
    const surface=layer.current!;
    const turn=run.turns[run.index]!;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame=0, last=performance.now(), elapsed=0, progress=0;
    let direction=0, moved=false;
    let width=0, height=0, radius=0;
    function measure() {
      width=surface.clientWidth;
      height=surface.clientHeight;
      radius=scanRadius(turn,width);
      // The stroke centre is 38 units from the centre of a 100-unit SVG.
      crosshair.current!.style.width=(radius/.38)+'px';
    }
    const resize=new ResizeObserver(measure);
    resize.observe(surface);
    measure();
    function point(e:PointerEvent) {
      const r=surface.getBoundingClientRect();
      aim.x=clampAim((e.clientX-r.left)/r.width);
      direction=0;
      moved=true;
    }
    function key(e:KeyboardEvent) {
      if(!['ArrowLeft','ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      if(e.repeat) return;
      direction=e.type==='keyup' ? 0 : e.key==='ArrowLeft' ? -1:1;
      aim.x=clampAim(aim.x+direction*.012);
      moved=true;
    }
    function refocus() {
      direction=0;
      last=performance.now();
    }
    function place(node:HTMLDivElement,x:number,y:number) {
      node.style.left=x*100+'%';
      node.style.top=y*100+'%';
    }
    function update(now:number) {
      const dt=Math.max(0,now-last);
      last=now;
      if(!document.hidden) {
        elapsed+=dt;
        aim.x=clampAim(aim.x+direction*Math.min(dt,100)*.00049);
        const x=targetX(turn,elapsed,reduced.matches);
        const t=reduced.matches ? 0 : now*.001;
        const y=bandY(x,t);
        const dx=(aim.x-x)*width;
        const assist=Math.min(1,Math.abs(dx)/(radius*2.5));
        const focusY=y+(bandY(aim.x,t)-y)*assist;
        aim.y=focusY;
        const aligned=moved && inFocus(dx,(focusY-y)*height,radius);
        place(target.current!,x,y);
        place(crosshair.current!,aim.x,focusY);
        progress=scanProgress(progress,aligned,dt);
        surface.dataset.aligned=String(aligned);
        ring.current!.style.strokeDashoffset=String(100-progress*100);
        timer.current!.style.transform='scaleX('+Math.max(0,1-elapsed/turn.duration)+')';
        if(elapsed>=turn.duration || progress>=1){
          setRun(r=>r && r===run ? recordScan(r,progress>=1 && elapsed<=turn.duration) : r);
          return;
        }
      }
      frame=requestAnimationFrame(update);
    }
    surface.addEventListener('pointermove',point);
    surface.addEventListener('pointerdown',point);
    window.addEventListener('keydown',key);
    window.addEventListener('keyup',key);
    window.addEventListener('blur',refocus);
    document.addEventListener('visibilitychange',refocus);
    update(last);
    return ()=>{
      cancelAnimationFrame(frame);
      resize.disconnect();
      surface.removeEventListener('pointermove',point);
      surface.removeEventListener('pointerdown',point);
      window.removeEventListener('keydown',key);
      window.removeEventListener('keyup',key);
      window.removeEventListener('blur',refocus);
      document.removeEventListener('visibilitychange',refocus);
    };
  },[run,aim,setRun]);

  if(!run) return null;
  const name=SPECIES[run.turns[run.index]!.species];
  return <div className="aurora-field" ref={layer} data-phase={run.state}>
    <div ref={timer} className="exposure-time" />
    <div className="aurora-target" ref={target} aria-label={'Vệt sáng '+name}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 2 Q35 29 61 32 Q35 35 32 62 Q29 35 3 32 Q29 29 32 2" fill="#ffda76" stroke="#fff7d9" strokeWidth="2.5"/>
        <circle cx="32" cy="32" r="5" fill="white"/>
      </svg>
      <span>{run.state==='missed' ? 'Đã trượt' : (run.state==='caught' ? '✓ ' : '')+name}</span>
    </div>
    <div className="aurora-focus" ref={crosshair}>
      <svg viewBox="0 0 100 100" aria-hidden="true" fill="none">
        <circle cx="50" cy="50" r="38" stroke="#102442ab" strokeWidth="6"/>
        <circle cx="50" cy="50" r="38" stroke="#e0faff" strokeWidth="1.7"/>
        <circle ref={ring} cx="50" cy="50" r="38" pathLength="100" strokeDasharray="100"
          strokeDashoffset="100" stroke="#5dffbe" strokeWidth="5" transform="rotate(-90 50 50)"/>
        <path d="M50 2V19M50 81V98M2 50H19M81 50H98" stroke="currentColor" strokeWidth="3"/>
      </svg>
    </div>
  </div>;
}

export function AuroraHUD({run,active,start}:Game) {
  const name=run && SPECIES[run.turns[run.index]!.species];
  const title=!run ? 'Bám theo sao vàng để quét dải cực quang.' :
    !active ? 'Kết thúc luyện tập · '+run.score+' điểm' :
    run.state==='caught' ? 'Đã ghi nhận '+name+' · +'+run.gain+' điểm' :
    run.state==='missed' ? 'Mất tín hiệu · Đứt chuỗi' :
    'Giữ sao vàng trong tâm ngắm đến khi đầy vòng xanh.';
  return <>
    {run && <div className="hail-score"><span>Lượt {run.index+1}/{SCANS}</span><b>{run.score} điểm</b>
      <span>Chuỗi {run.streak} · ×{multiplier(run.streak)}</span></div>}
    <footer aria-live="polite">
      <div><strong>{title}</strong>
        <p>{!run ? '7 lượt · O +1 · N₂* +10 · N₂⁺ +100' :
          active ? 'Rê chuột ngang hoặc dùng phím ← → để xoay kính' :
          SPECIES.map((s,i)=>s+' × '+run.counts[i]).join('   ·   ')}</p>
      </div>
      {!active && <button onClick={start}>{run ? 'Chơi lại' : 'Bắt đầu luyện tập'}</button>}
    </footer>
  </>;
}
