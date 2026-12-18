import { useEffect, useRef, useState } from 'react';
import { SAMPLE_MS, SCAN_MS, SITES, WAVES, sample, startWave, type Round } from './hail';
import { maps, floes } from './maps';
import { EventMap } from './EventMap';
import './hail.css';
import { StormField, StormHUD, useStorm } from './StormEvent';
import { SulfurField, SulfurHUD, useSulfur } from './SulfurEvent';
import { AuroraField, AuroraHUD, useAurora } from './AuroraEvent';
import { SeaWindField, SeaWindHUD, useSeaWind } from './SeaWindEvent';
import { MistField, MistHUD, useMist } from './IodineEvent';
import { BloomField, BloomHUD, useBloom } from './BloomEvent';
import { StratosphereField, StratosphereHUD, useStratosphere } from './StratosphereEvent';
import { MoonlessField, MoonlessHUD, useMoonless } from './MoonlessEvent';

const instructions = {
  scan: 'Ghi nhớ vị trí ba lõi sáng',
  collect: 'Chạm vào ba vị trí vừa sáng',
  clear: 'Đã lấy đủ ba mẫu',
  storm: 'Trúng mưa đá · Chuỗi bị ngắt',
  timeout: 'Băng đã tan · Chuỗi bị ngắt',
};

export function HailEvent({ player }: { player: string }) {
  const [index, select] = useState(0);
  const storm = useStorm(player);
  const sulfur = useSulfur(player);
  const aurora = useAurora(player);
  const wind = useSeaWind(player);
  const mist = useMist(player);
  const bloom = useBloom(player);
  const strato = useStratosphere(player);
  const night = useMoonless(player);
  const [opened, show] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [round, setRound] = useState<Round>();
  const key = 'chemimon.hail.practice.' + player;
  const [best, setBest] = useState(() => {
    try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
  });
  const phase = round?.phase;
  const active = phase === 'scan' || phase === 'collect';
  const finished = round?.wave === WAVES && !active;
  const duration = phase === 'scan' ? SCAN_MS : SAMPLE_MS;
  const deadline = useRef(0);

  useEffect(() => {
    if (!active) return;
    deadline.current = performance.now() + duration;
    const timer = window.setTimeout(() => {
      setRound(r => {
        if (!r || r.phase !== phase) return r;
        return phase === 'scan' ? { ...r, phase: 'collect' } : { ...r, phase: 'timeout', streak: 0 };
      });
    }, duration);
    return () => window.clearTimeout(timer);
  }, [phase, active, duration]);

  useEffect(() => {
    if (!finished || !round || round.score <= best) return;
    setBest(round.score);
    try { localStorage.setItem(key, String(round.score)); } catch { /* Session best remains visible. */ }
  }, [best, finished, key, round]);

  function advance() {
    if (!round || finished) setRound(startWave());
    else setRound(startWave(round.wave + 1, round.score, round.streak, round.samples));
  }

  function openMap(i:number) {
    select(i);
    show(true);
    dialog.current?.showModal();
  }

  function switchMap(id:number) {
    select(id);
    setRound(undefined);
    storm.reset();
    sulfur.reset();
    aurora.reset();
    wind.reset();
    mist.reset();
    bloom.reset();
    strato.reset();
    night.reset();
  }

  const events = [storm,sulfur,aurora,wind,mist,bloom,strato,night];
  const record = index===0 ? best : events[index-1]?.best;
  const playing = (!!round && !finished) || events.some(event=>event.active);

  return <>
    <div className="event-launchers" role="group" aria-label="Luyện tập sự kiện">
      <button className="hail-launch" onClick={() => openMap(0)}>❄ Mưa đá</button>
      <button className="hail-launch" onClick={() => openMap(1)}>⚡ Siêu bão điện</button>
      <button className="hail-launch" onClick={() => openMap(2)}>🌋 Mưa lưu huỳnh</button>
      <button className="hail-launch" onClick={() => openMap(3)}>✦ Cực quang đỏ</button>
      <button className="hail-launch" onClick={() => openMap(4)}>≈ Gió biển sâu</button>
      <button className="hail-launch" onClick={() => openMap(5)}>☾ Sương Iodine</button>
      <button className="hail-launch" onClick={() => openMap(6)}>✿ Mùa tảo nở hoa</button>
      <button className="hail-launch" onClick={() => openMap(7)}>☁ Mây Tầng Bình Lưu</button>
      <button className="hail-launch" onClick={() => openMap(8)}>✧ Đêm không trăng</button>
    </div>
    <dialog ref={dialog} className="hail" data-winter={index === 0} data-storm={index === 1} data-sulfur={index === 2}
      data-aurora={index===3} data-wind={index===4} data-mist={index===5} data-bloom={index===6}
      data-strato={index===7} data-night={index===8} aria-labelledby="hail-title"
      onClose={() => { show(false); switchMap(0); }}>
      <header><div>
        <button aria-label="Về đảo" title="Về đảo (Esc)" onClick={() => dialog.current?.close()}>←</button>
        <small>{record===undefined ? 'XEM TRƯỚC' : 'Kỷ lục · ' + record}</small>
        <h2 id="hail-title">{maps[index]![0]}</h2></div>
        <select aria-label="Bản đồ sự kiện" value={index} disabled={playing}
          onChange={e => switchMap(Number(e.target.value))}>
          {maps.map(([name], i) => <option key={name} value={i}>{i === index ? 'Chọn sự kiện · ' + maps.length : name}</option>)}
        </select>
      </header>
      {round && <div className="hail-score"><span>Đợt {round.wave}/{WAVES}</span><b>{round.score} điểm</b><span>Chuỗi {round.streak}</span></div>}
      <div className="hail-field">
        {opened && <EventMap index={index} covered={index===2 ? sulfur.covered : undefined}
          aim={aurora.aim} helm={wind.helm} flight={strato.flight} beacon={night.beacon} />}
        {index === 4 && <SeaWindField {...wind} />}
        {index === 5 && <MistField {...mist} />}
        {index === 6 && <BloomField {...bloom} />}
        {index === 7 && <StratosphereField {...strato} />}
        {index === 8 && <MoonlessField {...night} />}
        {index === 3 && <AuroraField {...aurora} />}
        {index === 1 && <StormField {...storm} />}
        {index === 2 && <SulfurField {...sulfur} />}
        {index === 0 && Array.from({ length: SITES }, (_, i) => {
          const targets = round?.targets ?? [2, 4, 9];
          const hit = round?.hits.includes(i);
          const lit = targets.includes(i) && (phase !== 'collect' || hit);
          const rare = lit && i === targets[0];
          const label = rare ? 'H₂O₂' : lit ? 'H₂O' : '';
          const [x,y,z] = floes[i]!;
          return <button key={i} style={{ left: `calc(50% + ${x} * var(--map-unit))`, top: `calc(50% + ${(z-y)/Math.SQRT2} * var(--map-unit))` }} disabled={phase !== 'collect' || hit} data-lit={lit} data-rare={rare}
            aria-label={('Ô ' + (i + 1) + ' ' + label).trim()} onClick={() => {
              if (performance.now() < deadline.current) setRound(r => r && sample(r, i));
            }}>
            <i aria-hidden="true" /><span>{hit ? '✓ ' : ''}{label}</span>
          </button>;
        })}
      </div>
      {active && <div key={phase} className="hail-time" style={{ animationDuration: duration + 'ms' }} />}
      {index === 8 ? <MoonlessHUD {...night} /> :
        index === 7 ? <StratosphereHUD {...strato} /> :
        index === 6 ? <BloomHUD {...bloom} /> :
        index === 5 ? <MistHUD {...mist} /> :
        index === 4 ? <SeaWindHUD {...wind} /> :
        index === 3 ? <AuroraHUD {...aurora} /> :
        index === 2 ? <SulfurHUD {...sulfur} /> :
        index === 1 ? <StormHUD {...storm} /> : index ? <footer><strong>{maps[index]![1]}</strong>
        <button onClick={() => select((index + 1) % maps.length)}>Bản đồ tiếp theo →</button></footer> :
      <footer aria-live="polite">
        <div><strong>{round ? instructions[round.phase] : 'Ghi nhớ 3 lõi sáng, rồi tìm lại trong 5 giây.'}</strong>
        <p>{finished ? 'Kết quả luyện tập · ' + round.samples + ' mẫu H₂O₂ trong ' + WAVES + ' đợt' :
          'H₂O +1 điểm   ·   H₂O₂ +10 điểm   ·   Chọn sai sẽ mất chuỗi.'}</p></div>
        {!active && <button onClick={advance}>{!round ? 'Bắt đầu luyện tập' : finished ? 'Chơi lại' : 'Đợt tiếp theo'}</button>}
      </footer>}
    </dialog>
  </>;
}
