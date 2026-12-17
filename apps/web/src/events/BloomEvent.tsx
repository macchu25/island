import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ALGAE, BLOOMS, driftPoint, finishedBloom, multiplier, nextBloom,
  resolveBloom, RESULT_MS, startBloom, type BloomRun, type Harvest } from './bloom';
import './bloom.css';

export function useBloom(player:string){
  const key='chemimon.bloom.practice.'+player;
  const [run,setRun]=useState<BloomRun>();
  const [best,save]=useState(()=>{
    try { return Number(localStorage.getItem(key))||0; } catch { return 0; }
  });
  const finished=!!run && finishedBloom(run);
  useEffect(()=>{
    if(!run?.outcome) return;
    if(!finished) {
      const timer=window.setTimeout(()=>setRun(nextBloom(run)),RESULT_MS);
      return ()=>clearTimeout(timer);
    }
    if(run.score<=best) return;
    save(run.score);
    try { localStorage.setItem(key,String(run.score)); } catch { /* Keep this session's record. */ }
  },[run,finished,key,best]);
  return {run,setRun,finished,active:!!run && !finished,best:finished?Math.max(best,run.score):best,
    start:()=>setRun(startBloom()),reset:()=>setRun(undefined)};
}

type Bloom=ReturnType<typeof useBloom>;

function Colony({sample}:{sample:Harvest}){
  return <svg viewBox="0 0 160 160" className="bloom-colony" aria-hidden="true">
    <g className="bloom-cells" fill="currentColor" stroke="#fcffcf">
      {Array.from({length:16},(_,i)=><g key={i} transform={'rotate('+i*22.5+' 80 80)'}>
        <ellipse cx="80" cy={i%2?51:47} rx={i%2?5:7} ry={i%2?9:14} opacity={i%2?.65:.91}/>
        <circle cx="80" cy={i%2?49:40} r="2.7" fill="#ffffbd" stroke="none"/>
        <circle cx="80" cy={i%2?30:26} r={i%2?1.5:2.3} stroke="none"/>
      </g>)}
      <circle cx="80" cy="80" r="22" strokeWidth="2"/>
      {Array.from({length:7},(_,i)=><circle key={i} cx="80" cy="66" r="5.3" stroke="none"
        fill="#134a55" opacity=".48" transform={'rotate('+i*360/7+' 80 80)'}/>)}
      <circle cx="80" cy="80" r="8" fill="#ffffd6"/>
    </g>
    <g transform="rotate(138 80 80)" fill="none">
      <circle cx="80" cy="80" r="67" pathLength="360" stroke="#062c3d" strokeWidth="17" strokeDasharray="264 360" strokeLinecap="round"/>
      <circle cx="80" cy="80" r="67" pathLength="360" stroke="#80b6bc" strokeWidth="2" strokeDasharray="264 360"/>
      <circle cx="80" cy="80" r="67" pathLength="360" stroke="#97ff78" strokeWidth="11"
        strokeDasharray={264*(sample.end-sample.start)+' 360'} strokeDashoffset={-264*sample.start}/>
      <g className="bloom-dial">
        <circle cx="147" cy="80" r="9.2" fill="#ffc355" stroke="#542e18" strokeWidth="2"/>
        <circle cx="147" cy="80" r="4.8" fill="#fffbd8"/>
      </g>
    </g>
  </svg>;
}

export function BloomField({run,setRun}:Bloom){
  const control=useRef<HTMLButtonElement>(null);
  const time=useRef<HTMLDivElement>(null);
  const sample=run?.blooms[run.index];
  useLayoutEffect(()=>{
    if(!run||!sample||run.outcome) return;
    const button=control.current!,clock=time.current!;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    let entered=performance.now(),hiddenAt=document.hidden?entered:undefined;
    let input:number|string|null=null,pressed=0,frame=0,done=false;
    const finish=(held:number|null)=>{
      if(done) return;
      done=true;
      cancelAnimationFrame(frame);
      setRun(resolveBloom(run,held));
    };
    const start=(id:number|string)=>{
      if(input!==null||done||document.hidden) return;
      const now=performance.now();
      if(now-entered>=sample.driftMs){ finish(null); return; }
      pressed=now;
      input=id;
      button.dataset.state='filling';
      clock.style.transform='scaleX(1)';
    };
    function release(id:number|string){
      if(input===id) finish(performance.now()-pressed);
    }
    function down(e:PointerEvent){
      if(e.button!==0 || !e.isPrimary || input!==null) return;
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      start(e.pointerId);
    }
    function up(e:PointerEvent){ release(e.pointerId); }
    function key(e:KeyboardEvent) {
      if(e.ctrlKey||e.metaKey||e.altKey||e.code!=='Space') return;
      e.preventDefault();
      if(e.type==='keyup') release(e.code);
      else if(!e.repeat) start(e.code);
    }
    function interrupt(){ if(input!==null) finish(0); }
    function cancel(e:PointerEvent){ if(input===e.pointerId) interrupt(); }
    function visibility(){
      if(document.hidden) {
        hiddenAt=performance.now();
        interrupt();
      } else if(hiddenAt!==undefined) {
        entered+=performance.now()-hiddenAt;
        hiddenAt=undefined;
      }
    }
    const tick=(now:number)=>{
      if(done) return;
      if(hiddenAt===undefined && input===null){
        const elapsed=Math.max(0,now-entered);
        if(elapsed>=sample.driftMs){finish(null);return;}
        const {x,y}=driftPoint(sample,reduced.matches?0:elapsed/1000);
        button.style.left=x+'%';
        button.style.top=y+'%';
        clock.style.transform='scaleX('+(1-elapsed/sample.driftMs)+')';
      } else if(input!==null){
        const elapsed=Math.max(0,now-pressed);
        const f=elapsed/sample.fillMs;
        if(f>sample.end){finish(elapsed);return;}
        button.style.setProperty('--sweep',f*264+'deg');
        button.dataset.state=f>=sample.start?'ready':'filling';
        clock.style.transform='scaleX('+(1-f/sample.end)+')';
      }
      frame=requestAnimationFrame(tick);
    };
    button.addEventListener('pointerdown',down);
    button.addEventListener('pointerup',up);
    button.addEventListener('pointercancel',cancel);
    window.addEventListener('keydown',key);
    window.addEventListener('keyup',key);
    window.addEventListener('blur',interrupt);
    document.addEventListener('visibilitychange',visibility);
    tick(entered);
    return ()=>{
      cancelAnimationFrame(frame);
      button.removeEventListener('pointerdown',down);
      button.removeEventListener('pointerup',up);
      button.removeEventListener('pointercancel',cancel);
      window.removeEventListener('keydown',key);
      window.removeEventListener('keyup',key);
      window.removeEventListener('blur',interrupt);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[run,sample,setRun]);

  if(!sample||!run) return null;
  const result=run.outcome;
  const feedback=result==='caught'?'+'+run.gain+' · '+ALGAE[sample.species]:
    result==='escaped'?'Tảo đã trôi xa':result==='early'?'Thả quá sớm':'Bình đã tràn';
  return <div className="bloom-field" key={run.index} data-result={result}>
    {!result && <div className="bloom-clock" ref={time}/>}
    <button ref={control} className="bloom-target" aria-label={'Giữ để lấy mẫu '+ALGAE[sample.species]}
      aria-keyshortcuts="Space" disabled={!!result} data-species={sample.species} data-state="drifting">
      {!result ? <>
        <Colony sample={sample}/>
        <span className="bloom-label"><b>Giữ để hút</b><b>Đang hút</b><b>Thả ngay!</b></span>
      </> : <strong role="status">{feedback}</strong>}
    </button>
  </div>;
}

export function BloomHUD({run,finished,start}:Bloom){
  const sample=run?.blooms[run.index];
  return <>
    {run && <div className="hail-score"><span>Đợt {run.index+1}/{BLOOMS}</span>
      <b>{run.score} điểm</b><span>Chuỗi {run.streak} · ×{multiplier(run.streak)}</span></div>}
    <footer aria-live="polite">
      {!run || !sample ? <div><strong>Lấy mẫu từ 8 cụm tảo trôi</strong>
        <p>Giữ chuột trên tảo hoặc giữ phím cách. Thả khi kim vào cung xanh.</p></div>
        :finished ? <div><strong>Hoàn thành luyện tập · {run.score} điểm</strong>
          <p>{ALGAE.map((s,i)=>s+' × '+run.counts[i]).join(' · ')}</p></div>
        :<div><strong>{ALGAE[sample.species]} · {sample.species?100:10} điểm cơ bản</strong>
          <p>Giữ chuột hoặc phím cách, thả khi kim vào cung xanh.</p></div>}
      {(!run||finished) && <button onClick={start}>{finished?'Chơi lại':'Bắt đầu luyện tập'}</button>}
    </footer>
  </>;
}
