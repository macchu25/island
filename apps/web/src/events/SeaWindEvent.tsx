import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { bonus, CHANNELS, docked, drift, MARINE_SAMPLES, newHelm, nextPassage,
  PASSAGES, receiveWind, sail, SAMPLE_REPORT_MS, startVoyage, type Channel, type Voyage } from './seaWind';
import './seaWind.css';

export function useSeaWind(player:string) {
  const key='chemimon.wind.practice.'+player;
  const [best,setBest]=useState(()=>{
    try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
  });
  const [run,setRun]=useState<Voyage>();
  const [helm]=useState(newHelm);
  const [lane,select]=useState<Channel>(0);
  const finished=!!run && docked(run);
  const steering=run?.phase==='sailing';
  const steer=useCallback((to:Channel)=>{
    helm.lane=to;
    select(to);
  },[helm]);

  function reset() {
    Object.assign(helm,newHelm());
    select(0);
    setRun(undefined);
  }
  function start() {
    reset();
    setRun(startVoyage());
  }

  useEffect(()=>{
    if(!steering) return;
    function keydown(e:KeyboardEvent) {
      if(e.altKey || e.ctrlKey || e.metaKey) return;
      const to=e.key==='ArrowLeft' ? Math.max(-1,helm.lane-1)
        : e.key==='ArrowRight' ? Math.min(1,helm.lane+1)
        : /^[123]$/.test(e.key) ? Number(e.key)-2 : undefined;
      if(to===undefined) return;
      e.preventDefault();
      if(!e.repeat) steer(to as Channel);
    }
    window.addEventListener('keydown',keydown);
    return ()=>window.removeEventListener('keydown',keydown);
  },[helm,steer,steering]);

  useEffect(()=>{
    if(!run || steering) return;
    if(!finished) {
      const timer=window.setTimeout(()=>setRun(nextPassage(run)),SAMPLE_REPORT_MS);
      return ()=>clearTimeout(timer);
    }
    if(run.score<=best) return;
    setBest(run.score);
    try { localStorage.setItem(key,String(run.score)); } catch { /* Keep the session best. */ }
  },[best,key,run,finished,steering]);

  return {run,setRun,helm,lane,steer,best,reset,start,finished,active:!!run && !finished};
}

type Wind=ReturnType<typeof useSeaWind>;
const channelNames=['trái','giữa','phải'];

export function SeaWindField({run,setRun,helm,lane,steer}:Wind) {
  const field=useRef<HTMLDivElement>(null);
  const wave=run?.waves[run.index];
  useLayoutEffect(()=>{
    if(!run || run.phase!=='sailing' || !wave) return;
    const root=field.current!;
    const markers=root.querySelectorAll<HTMLElement>('.wind-current');
    let elapsed=0,last=performance.now(),frame=0;
    const update=(now:number)=>{
      // Advance wind and hull on the same clock, even if a tab was hidden.
      const dt=document.hidden ? 0 : Math.max(0,Math.min(now-last,120,wave.duration-elapsed));
      last=now;
      elapsed+=dt;
      sail(helm,dt/1000);
      const progress=elapsed/wave.duration;
      root.style.setProperty('--passage',String(progress));
      root.dataset.settled=String(progress>=.49);
      wave.currents.forEach(({from,to},i)=>{
        const {lane,lift}=drift(from,to,progress);
        markers[i]!.style.setProperty('--lane',String(lane));
        markers[i]!.style.setProperty('--lift',String(lift));
      });
      if(progress<1) frame=requestAnimationFrame(update);
      else setRun(receiveWind(run,helm.position));
    };
    update(last);
    return ()=>cancelAnimationFrame(frame);
  },[run,setRun,wave,helm]);

  if(!run || !wave) return null;
  if(run.phase!=='sailing') return <div className="wind-result" role="status"
    data-caught={run.phase==='caught'} data-sample={wave.sample}
    style={{left:'calc(50% + '+wave.lane+' * var(--channel-gap))'}}>
    {run.phase==='caught' ? '+'+run.gain+' · '+MARINE_SAMPLES[wave.sample] : 'Lỡ luồng '+MARINE_SAMPLES[wave.sample]}
  </div>;

  return <div className="wind-field" ref={field} key={run.index}>
    <div className="wind-time" />
    {wave.currents.map(({sample,to})=>
      <div key={sample} className="wind-current" data-sample={sample} data-channel={to}>
        <strong>{MARINE_SAMPLES[sample]}</strong>
        <svg aria-hidden="true" viewBox="0 0 160 80" fill="none" stroke="currentColor" strokeLinecap="round">
          <path strokeWidth="4" d="M15 38 Q64 22 105 33 C162 48 139 0 117 17 Q112 22 120 25"/>
          <path strokeWidth="3" d="M2 49 Q55 34 96 46 T158 43 M39 55 C88 39 117 72 92 72 Q79 71 82 64"/>
          <path strokeWidth="2" d="M41 25 C85 18 93 11 83 6 Q74 2 70 11 M16 56 l9 -2 M119 59 l12 -1"/>
        </svg>
      </div>)}
    {CHANNELS.map((to,i)=>
      <button key={to} className="wind-course" data-channel={to} aria-pressed={lane===to}
        style={{left:'calc(50% + '+to+' * var(--channel-gap))'}}
        aria-label={'Luồng '+(i+1)+' '+channelNames[i]} onClick={()=>steer(to)}>
        <b>{i+1}</b>
      </button>)}
  </div>;
}

export function SeaWindHUD({run,start,finished}:Wind) {
  const wave=run?.waves[run.index];
  return <>
    {run && <div className="hail-score"><span>Đợt {run.index+1}/{PASSAGES}</span>
      <b>{run.score} điểm</b><span>Chuỗi {run.streak} · ×{bonus(run.streak)}</span></div>}
    <footer aria-live="polite">
      {!run || !wave ? <div><strong>Lái thuyền đón đúng mẫu qua 8 đợt gió</strong>
        <p>Chọn luồng bằng chuột hoặc phím 1, 2, 3. Gió đổi hướng từ đợt 3.</p></div>
        : finished ? <div><strong>Đã cập bến · {run.score} điểm luyện tập</strong>
          <p>{MARINE_SAMPLES.map((s,i)=>s+' × '+run.counts[i]).join('   ·   ')}</p></div>
        : <div><strong>Đón luồng <em data-sample={wave.sample}>{MARINE_SAMPLES[wave.sample]}</em></strong>
          <p>{wave.swap ? 'Theo dõi gió đổi hướng' : 'Gió thổi thẳng'} · Nhấn 1, 2, 3 hoặc chọn luồng trên biển</p></div>}
      {(!run || finished) && <button onClick={start}>{finished ? 'Chơi lại' : 'Bắt đầu luyện tập'}</button>}
    </footer>
  </>;
}
