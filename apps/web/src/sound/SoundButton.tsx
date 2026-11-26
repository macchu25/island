import { useEffect, useRef, useState } from 'react';
import { loadCredits, type SoundCredit } from './credits';
import { setBusVolume, setMuted } from './engine';
import type { Bus } from './ids';
import { useSoundSettings } from './useSoundSettings';

const SLIDERS: { bus: Bus; label: string }[] = [
  { bus: 'music', label: 'Nhạc' },
  { bus: 'ambience', label: 'Tiếng nền' },
  { bus: 'sfx', label: 'Hiệu ứng' },
];

export function SoundButton() {
  const s = useSoundSettings();
  const [open, setOpen] = useState(false);
  const [credits, setCredits] = useState<SoundCredit[]>([]);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    void loadCredits().then((c) => live && setCredits(c));
    const onDown = (e: Event) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      live = false;
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button aria-label="Âm thanh" onClick={() => setMuted(!s.muted)}>{s.muted ? '🔇' : '🔊'}</button>
      <button aria-label="Mở cài đặt âm thanh" aria-expanded={open} onClick={() => setOpen((o) => !o)}>▾</button>
      {open && (
        <div role="dialog" aria-label="Cài đặt âm thanh" className="absolute right-0 top-full z-10 mt-2 flex w-64 flex-col gap-2 rounded bg-black/80 p-3">
          <button onClick={() => setMuted(!s.muted)}>{s.muted ? 'Bật tiếng' : 'Tắt tiếng'}</button>
          {SLIDERS.map(({ bus, label }) => (
            <label key={bus} className="flex items-center justify-between gap-2">
              {label}
              <input
                type="range" min={0} max={1} step={0.05} value={s[bus]}
                onChange={(e) => setBusVolume(bus, Number(e.target.value))}
              />
            </label>
          ))}
          {credits.length > 0 && (
            <section>
              <h2 className="font-bold">Âm thanh</h2>
              <ul className="max-h-40 overflow-auto text-xs">
                {credits.map((c) => (
                  <li key={c.id}>
                    <a href={c.url} target="_blank" rel="noreferrer noopener">{c.title}</a> · {c.author} · {c.license}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
