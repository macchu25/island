import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { bandAt, CLOUD_SAMPLES, coverage, finishLeg, fly, landed, LEGS, newFlight, nextLeg,
  REQUIRED, startFlight, type CloudRun, type Flight } from './stratosphere';
import type { StratoScene } from './stratosphereScene';
import './stratosphere.css';

export function useStratosphere(player:string){
  const key='chemimon.stratosphere.practice.'+player;
  const [run,setRun]=useState<CloudRun>();
  const [best,setBest]=useState(()=>{
    try{return Number(localStorage.getItem(key))||0;}catch{return 0;}
  });
  const flight=useRef<Flight>(newFlight()).current;
  const finished=!!run&&landed(run);
  const record=finished?Math.max(best,run.score):best;
  const start=()=>{
    Object.assign(flight,newFlight(),{active:true});
    setRun(startFlight());
  };
  const reset=()=>{
    Object.assign(flight,newFlight());
    setRun(undefined);
  };
  useEffect(()=>{
    if(!run?.result)return;
    if(!finished){
      const timer=window.setTimeout(()=>setRun(nextLeg(run)),1350);
      return ()=>clearTimeout(timer);
    }
    if(run.score<=best)return;
    setBest(run.score);
    try{localStorage.setItem(key,String(run.score));}catch{/* Keep the session record. */}
  },[run,finished,best,key]);
  return {run,setRun,flight,finished,active:!!run&&!finished,best:record,start,reset};
}

type Event=ReturnType<typeof useStratosphere>;

export function StratosphereField({run,setRun,flight}:Event){
  const field=useRef<HTMLDivElement>(null);
  const meter=useRef<HTMLDivElement>(null);
  const leg=run?.legs[run.index];
  useLayoutEffect(()=>{
    if(!run||!leg||run.result)return;
    const root=field.current!;
    const stage=run;
    let last=performance.now(),frame=0,settled=false;
    flight.active=true;
    flight.seconds=0;
    flight.inside=0;
    const mount=()=> (window as Window&{__stratoScene?:StratoScene}).__stratoScene;
    function keydown(e:KeyboardEvent){
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      if(e.code==='ArrowUp'||e.code==='KeyW'){e.preventDefault();flight.up=true;flight.active=true;}
      if(e.code==='ArrowDown'||e.code==='KeyS'){e.preventDefault();flight.down=true;flight.active=true;}
    }
    function keyup(e:KeyboardEvent){
      if(e.code==='ArrowUp'||e.code==='KeyW')flight.up=false;
      if(e.code==='ArrowDown'||e.code==='KeyS')flight.down=false;
    }
    function pointer(e:PointerEvent){
      const target=e.target;
      if(target instanceof Element&&target.closest('button,select,header,footer'))return;
      const h=Math.max(1,window.innerHeight);
      flight.aim=Math.max(.215,Math.min(.767,.215+e.clientY/h*.552));
      flight.active=true;
    }
    function visibility(){
      last=performance.now();
      if(document.hidden){flight.up=false;flight.down=false;}
    }
    function update(now:number){
      const dt=document.hidden?0:Math.min(.1,Math.max(0,(now-last)/1000));
      last=now;
      if(dt>0)fly(flight,leg,dt);
      const amount=coverage(flight,leg);
      root.style.setProperty('--cloud-coverage',(amount/REQUIRED*100)+'%');
      root.dataset.inside=String(Math.abs(flight.y-bandAt(leg,flight.seconds/leg.duration))<=leg.radius);
      if(meter.current){
        const travel=(flight.y-.215)/.552;
        meter.current.style.setProperty('--pointer-top',(49+travel*Math.max(0,meter.current.clientHeight-98))+'px');
      }
      if(flight.seconds>=leg.duration&&!settled){
        settled=true;
        flight.active=false;flight.up=false;flight.down=false;
        (window as Window&{__stratoScene?:StratoScene}).__stratoScene?.updateLeg(leg);
        setRun(finishLeg(stage,flight));
        return;
      }
      frame=requestAnimationFrame(update);
    }
    window.addEventListener('keydown',keydown);
    window.addEventListener('keyup',keyup);
    window.addEventListener('pointermove',pointer);
    document.addEventListener('visibilitychange',visibility);
    mount()?.updateLeg(leg);
    frame=requestAnimationFrame(update);
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown',keydown);
      window.removeEventListener('keyup',keyup);
      window.removeEventListener('pointermove',pointer);
      document.removeEventListener('visibilitychange',visibility);
      mount()?.updateLeg(leg);
    };
  },[run,leg,setRun,flight]);

  useEffect(()=>{
    const w=window as Window&{__stratoScene?:StratoScene};
    if(run&&leg)w.__stratoScene?.updateLeg(leg);
    else w.__stratoScene?.updateLeg(null);
  },[run,leg]);

  if(!run||!leg)return null;
  const percent=Math.round(coverage(flight,leg)*100);
  return <div ref={field} className="strato-field" data-inside="false" data-result={run.result||''}>
    {!run.result&&<div className="strato-clock" style={{animationDuration:leg.duration+'s'}}/>}
    {!run.result&&<div className="strato-guideline" aria-hidden="true"/>}
    {!run.result&&<div className="strato-specimen" data-sample={leg.sample}
      style={{left:'var(--specimen-x)',top:'var(--specimen-y)'}}>
      <svg aria-hidden="true" viewBox="0 0 64 64">
        <path d="M32 4 54 21 45 52 32 60 18 51 9 22Z"/>
        <path d="m32 4 2 29-16 18M34 33l20-12m-20 12 11 19M9 22l25 11"/>
        <circle cx="32" cy="33" r="5"/>
      </svg>
      <b>{CLOUD_SAMPLES[leg.sample]}</b>
    </div>}
    <div ref={meter} className="strato-meter" aria-hidden="true">
      <i className="strato-meter-pointer"/>
      <span>ĐỘ CAO</span><b>CAO</b><em>TẦNG MÂY</em><b>THẤP</b>
      <small>{Math.round((1-flight.y)*10+7.5)} km</small>
    </div>
    {run.result&&<div className="strato-result" role="status"
      data-result={run.result}>{run.result==='hit'?'+'+run.gain+' · '+CLOUD_SAMPLES[leg.sample]
        :'Lệch khỏi dải mây · mất chuỗi'}</div>}
    {!run.result&&<div className="strato-coverage" aria-label={'Thời gian trong dải mây '+percent+'%'}>
      <span>Thu mẫu</span><i><b/></i><strong>{percent}%</strong>
    </div>}
  </div>;
}

export function StratosphereHUD({run,start,finished}:Event){
  const leg=run?.legs[run.index];
  return <>
    {run&&<div className="hail-score"><span>Chặng {run.index+1}/{LEGS}</span>
      <b>{run.score} điểm</b><span>Chuỗi {run.streak} · ×{Math.min(2.5,1+.5*Math.floor(run.streak/2))}</span></div>}
    <footer aria-live="polite">
      {!run||!leg?<div><strong>Giữ máy bay trong lớp mây để lấy mẫu</strong>
        <p>Di chuột lên hoặc xuống, hoặc giữ ↑ ↓. Cần ở trong dải mây ít nhất 60% thời gian.</p></div>
        :finished?<div><strong>Hạ cánh thành công · {run.score} điểm luyện tập</strong>
          <p>{CLOUD_SAMPLES.map((s,i)=>s+' × '+run.counts[i]).join(' · ')}</p></div>
        :<div><strong>Mục tiêu · {CLOUD_SAMPLES[leg.sample]} · {leg.sample?100:10} điểm</strong>
          <p>Giữ kim độ cao trong dải sáng · Mỗi chặng có thời gian giới hạn</p></div>}
      {(!run||finished)&&<button onClick={start}>{finished?'Bay lại':'Bắt đầu bay'}</button>}
    </footer>
  </>;
}
