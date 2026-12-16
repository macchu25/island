import { useEffect, useRef, useState } from 'react';
import { SAMPLE_MS, SCAN_MS, SITES, WAVES, sample, startWave, type Round } from './hail';
import './hail.css';

const instructions = {
  scan: 'Ghi nhớ vị trí ba lõi sáng',
  collect: 'Chạm vào ba vị trí vừa sáng',
  clear: 'Đã lấy đủ ba mẫu',
  storm: 'Trúng mưa đá · Chuỗi bị ngắt',
  timeout: 'Băng đã tan · Chuỗi bị ngắt',
};

export function HailEvent({ player }: { player: string }) {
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

  return <>
    <button className="hail-launch" onClick={() => dialog.current?.showModal()}>❄ Mưa đá</button>
    <dialog ref={dialog} className="hail" aria-labelledby="hail-title" onClose={() => setRound(undefined)}>
      <header><div><small>LUYỆN TẬP · KỶ LỤC {best}</small><h2 id="hail-title">Mưa Đá Toàn Cầu</h2></div>
        <button aria-label="Đóng sự kiện" onClick={() => dialog.current?.close()}>×</button>
      </header>
      {round && <div className="hail-score"><span>Đợt {round.wave}/{WAVES}</span><b>{round.score} điểm</b><span>Chuỗi {round.streak}</span></div>}
      <div className="hail-field">
        {Array.from({ length: SITES }, (_, i) => {
          const targets = round?.targets ?? [2, 4, 9];
          const hit = round?.hits.includes(i);
          const lit = targets.includes(i) && (phase !== 'collect' || hit);
          const rare = lit && i === targets[0];
          const label = rare ? 'H₂O₂' : lit ? 'H₂O' : '';
          return <button key={i} disabled={phase !== 'collect' || hit} data-lit={lit} data-rare={rare}
            aria-label={('Ô ' + (i + 1) + ' ' + label).trim()} onClick={() => {
              if (performance.now() < deadline.current) setRound(r => r && sample(r, i));
            }}>
            <i aria-hidden="true" /><span>{hit ? '✓ ' : ''}{label}</span>
          </button>;
        })}
      </div>
      {active && <div key={phase} className="hail-time" style={{ animationDuration: duration + 'ms' }} />}
      <footer aria-live="polite">
        <strong>{round ? instructions[round.phase] : 'Ghi nhớ ba lõi băng rồi tìm lại khi chúng tắt.'}</strong>
        <p>{finished ? 'Kết quả luyện tập · ' + round.samples + ' mẫu H₂O₂ trong ' + WAVES + ' đợt' :
          'H₂O +1 · H₂O₂ +10 · Chọn sai hoặc quá 5 giây sẽ mất chuỗi.'}</p>
        {!active && <button onClick={advance}>{!round ? 'Bắt đầu luyện tập' : finished ? 'Chơi lại' : 'Đợt tiếp theo'}</button>}
      </footer>
    </dialog>
  </>;
}
