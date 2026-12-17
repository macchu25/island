import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { advanceMist, chooseMist, completeMist, REVEAL_MS, sealName, startMist, TIDES,
  type MistRun, type Seal } from './iodine';
import './iodine.css';

export function useMist(player:string) {
  const key='chemimon.mist.practice.'+player;
  const [best,setBest]=useState(()=>{
    try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
  });
  const [run,setRun]=useState<MistRun>();
  const finished=!!run && completeMist(run);
  const start=()=>setRun(startMist());
  const reset=()=>setRun(undefined);

  useEffect(()=>{
    if(!run || run.phase==='search') return;
    if(!finished){
      const timer=window.setTimeout(()=>setRun(advanceMist(run)),REVEAL_MS);
      return ()=>clearTimeout(timer);
    }
    if(run.score<=best) return;
    setBest(run.score);
    try { localStorage.setItem(key,String(run.score)); } catch { /* Keep the session record. */ }
  },[run,finished,key,best]);
  const record=finished ? Math.max(best,run.score) : best;
  return {best:record,run,setRun,finished,start,reset,active:!!run && !finished};
}

type Mist=ReturnType<typeof useMist>;

function Mark({seal}:{seal:Seal}) {
  return <svg className="mist-mark" aria-hidden="true" viewBox="0 0 64 64" fill="currentColor">
    <circle cx="32" cy="32" r="23.5" fill="none" stroke="currentColor" strokeWidth="2.5" />
    {seal.rings===2 && <circle cx="32" cy="32" r="30" fill="none" stroke="currentColor" strokeWidth="2.5" />}
    {seal.shape===0 && <path d="M34 16A16 16 0 1 0 48 36A13 13 0 0 1 34 16Z"/>}
    {seal.shape===1 && <path d="M32 14L37 26L50 27L40 36L43 49L32 42L21 49L24 36L14 27L27 26Z"/>}
    {seal.shape===2 && <path d="M32 14C28 22 19 28 19 36a13 13 0 0 0 26 0C45 28 36 22 32 14Z"/>}
    {seal.shape===3 && [0,60,120,180,240,300].map(a=>
      <ellipse key={a} transform={'rotate('+a+' 32 32)'} cx="32" cy="21" rx="4.6" ry="6.5"/>)}
  </svg>;
}

export function MistField({run,setRun}:Mist) {
  const [focus,illuminate]=useState<number>();
  const clock=useRef<HTMLDivElement>(null);
  const deadline=useRef(0);
  const tide=run?.tides[run.index];
  const searching=run?.phase==='search';
  useLayoutEffect(()=>{
    illuminate(undefined);
    if(!searching || !tide) return;
    let frame=0,hiddenAt=document.hidden ? performance.now() : undefined;
    deadline.current=performance.now()+tide.duration;
    const tick=(now:number)=>{
      const left=deadline.current-now;
      if(hiddenAt===undefined) {
        if(left<=0) {
          setRun(r=>r && chooseMist(r,null));
          return;
        }
        clock.current!.style.transform='scaleX('+left/tide.duration+')';
      }
      frame=requestAnimationFrame(tick);
    };
    function visibility(){
      if(document.hidden) hiddenAt=performance.now();
      else if(hiddenAt!==undefined){
        deadline.current+=performance.now()-hiddenAt;
        hiddenAt=undefined;
      }
    }
    document.addEventListener('visibilitychange',visibility);
    frame=requestAnimationFrame(tick);
    return ()=>{
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[searching,tide,setRun]);

  useEffect(()=>{
    if(!tide || !searching) return;
    const keydown=(e:KeyboardEvent)=>{
      if(e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      const list=tide.columns;
      let index=Number(e.key)-1;
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
        const current=list.findIndex(c=>c.site===focus);
        index=e.key==='ArrowRight' ? (current+1)%list.length
          : current<=0 ? list.length-1 : current-1;
      }
      const column=list[index];
      if(!column) return;
      e.preventDefault();
      // Native focus supplies Tab, Enter and Space, also for screen readers.
      clock.current?.parentElement?.querySelectorAll('button')[index]?.focus();
      illuminate(column.site);
    };
    window.addEventListener('keydown',keydown);
    return ()=>window.removeEventListener('keydown',keydown);
  },[searching,tide,focus]);

  if(!run || !tide) return null;
  return <div className="mist-field" key={run.index} data-phase={run.phase}>
    {searching && <div className="mist-time" ref={clock}/>}
    {tide.columns.map(({site,seal},i)=>{
      const lit=searching ? focus===site : site===tide.target.site;
      if(!searching && !lit) return null;
      return <button className="mist-plume" key={site} data-lit-mist={lit} disabled={!searching}
        style={{left:'var(--mist-x'+site+')',top:'var(--mist-y'+site+')'}}
        aria-label={'Cột sương '+(i+1)+(lit?' · '+sealName(seal):'')}
        onPointerEnter={()=>illuminate(site)} onFocus={()=>illuminate(site)}
        onPointerMove={e=>{
          // A new tide can replace the column directly under a resting cursor.
          if(focus!==site) illuminate(site);
          if(document.activeElement?.matches('.mist-plume')) e.currentTarget.focus();
        }}
        onClick={()=>{
          const choice=performance.now()<deadline.current ? site : null;
          setRun(r=>r && chooseMist(r,choice));
        }}>
        <span className="mist-vapour" aria-hidden="true"><b/><b/><b/>
          <svg viewBox="0 0 84 96" fill="none" stroke="#ffeaff" strokeLinecap="round">
            <path d="M28 91C104 65 10 79 19 49C23 36 61 48 64 15"/>
            <path d="M63 83C3 66 53 58 59 52S76 25 34 19"/>
            <path d="M32 14v6m-3 -3h6M12 63v4m-2 -2h4M68 43v6m-3 -3h6" strokeWidth="2"/>
          </svg>
        </span>
        {lit && <Mark seal={seal}/>}
        <span className="mist-number">{i+1}</span>
        {!searching && <strong>{run.phase==='caught'?'+'+run.gain+' · CH₃I':'CH₃I ở đây'}</strong>}
      </button>;
    })}
  </div>;
}

export function MistHUD({run,start,finished}:Mist) {
  const tide=run?.tides[run.index];
  return <>
    {run && <div className="hail-score"><span>Đợt {run.index+1}/{TIDES}</span>
      <b>{run.score} điểm</b><span>Chuỗi {run.streak}</span></div>}
    <footer aria-live="polite">
      {!run || !tide ? <div><strong>Tìm CH₃I trong 7 đợt sương</strong>
        <p>Rê chuột để soi, bấm vào cột có đúng hình và số vòng sáng.</p></div>
        : finished ? <div><strong>Đã thu {run.samples}/{TIDES} mẫu CH₃I · {run.score} điểm</strong>
          <p>Kết quả luyện tập trên vịnh sương</p></div>
        : run.phase==='search' ? <>
          <Mark seal={tide.target.seal}/>
          <div><strong>{sealName(tide.target.seal)}</strong>
            <p>Rê chuột rồi bấm để lấy mẫu · Hoặc dùng ← → và Enter</p></div>
        </> : <strong>{run.phase==='caught'?'Đã thu CH₃I · +'+run.gain+' điểm'
          :run.phase==='timeout'?'Sương đã tan · Mất chuỗi':'Nhầm cột sương · Mất chuỗi'}</strong>}
      {(!run || finished) && <button onClick={start}>{finished?'Chơi lại':'Bắt đầu luyện tập'}</button>}
    </footer>
  </>;
}
