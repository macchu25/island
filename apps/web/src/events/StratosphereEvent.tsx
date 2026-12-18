import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { bandAt, clampHeight, CLOUD_SAMPLES, coverage, ENTRY, EXIT, finishLeg, fly, landed, LEGS, newFlight, nextLeg,
  REPORT_MS, REQUIRED, startFlight, type CloudRun, type Flight } from './stratosphere';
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
      const timer=window.setTimeout(()=>setRun(nextLeg(run)),REPORT_MS);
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
  const altitude=useRef<HTMLElement>(null);
  const collected=useRef<HTMLElement>(null);
  const phase=useRef<HTMLSpanElement>(null);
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
    const update=(now:number)=>{
      const dt=document.hidden?0:Math.min(.1,Math.max(0,(now-last)/1000));
      last=now;
      if(dt>0)fly(flight,leg,dt);
      const amount=coverage(flight,leg);
      const progress=flight.seconds/leg.duration;
      const target=bandAt(leg,progress);
      root.style.setProperty('--cloud-coverage',(amount*100)+'%');
      root.style.setProperty('--time-left',String(1-progress));
      root.dataset.inside=String(Math.abs(flight.y-target)<=leg.radius);
      const display=(el:HTMLElement|null,text:string)=>{
        if(el && el.textContent!==text)el.textContent=text;
      };
      display(collected.current,Math.floor(amount*100+1e-6)+'%');
      display(altitude.current,((1-flight.y)*10+7.5).toFixed(1)+' km');
      display(phase.current,progress<ENTRY?'Tiếp cận':progress>=EXIT?'Đã qua':amount>=REQUIRED?'Đủ mẫu':'Thu mẫu');
      if(meter.current){
        const scale=Math.max(0,meter.current.clientHeight-98)/.552;
        const y=(height:number)=>49+(clampHeight(height)-.215)*scale;
        meter.current.style.setProperty('--pointer-top',y(flight.y)+'px');
        meter.current.style.setProperty('--band-top',y(target-leg.radius)+'px');
        meter.current.style.setProperty('--band-height',(y(target+leg.radius)-y(target-leg.radius))+'px');
      }
      if(flight.seconds>=leg.duration&&!settled){
        settled=true;
        flight.active=false;flight.up=false;flight.down=false;
        (window as Window&{__stratoScene?:StratoScene}).__stratoScene?.updateLeg(leg);
        setRun(finishLeg(stage,flight));
        return;
      }
      frame=requestAnimationFrame(update);
    };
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
  return <div ref={field} className="strato-field" data-inside="false" data-result={run.result||''}>
    {!run.result&&<div className="strato-clock"/>}
    {!run.result&&<div className="strato-guideline" aria-hidden="true"/>}
    {!run.result&&<div className="strato-specimen" data-sample={leg.sample}
      style={{left:'var(--specimen-x)',top:'var(--specimen-y)'}}>
      <b>{CLOUD_SAMPLES[leg.sample]}</b>
    </div>}
    <div ref={meter} className="strato-meter" aria-hidden="true">
      <i className="strato-meter-pointer"/>
      <span>ĐỘ CAO</span><b>CAO</b><b>THẤP</b>
      <small ref={altitude}/>
    </div>
    {run.result&&<div className="strato-result" role="status"
      data-result={run.result}>{run.result==='hit'?'+'+run.gain+' · '+CLOUD_SAMPLES[leg.sample]
        :'Lệch khỏi dải mây · mất chuỗi'}</div>}
    {!run.result&&<div className="strato-coverage">
      <span ref={phase}/><i><b/><em style={{left:REQUIRED*100+'%'}}/></i><strong ref={collected}/>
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
