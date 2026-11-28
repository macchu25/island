import type { QuestView } from '@chemimon/shared';
import { useEffect, useRef, useState } from 'react';
import { useQuests } from '../api/queries';
import { Chevron } from '../hud/icons';
import { StatusLight } from '../ui';

/** How many unfinished quests the panel lists at once. */
export const QUESTS_SHOWN = 3;
/** How long the "quest done" line stays after a quest completes. */
export const QUEST_DONE_MS = 4000;
/** Below this width the panel starts closed (open it would cover a third of a phone's screen); the toggle opens it. */
export const QUESTS_CLOSED_BELOW = '(max-width: 639.98px)';

/** Open on first render from 640 px; closed on a phone. Once the player toggles it, it stays as they left it. */
const startsOpen = () => typeof window === 'undefined' || typeof window.matchMedia !== 'function' || !window.matchMedia(QUESTS_CLOSED_BELOW).matches;

/** `current` is the next thing to do: only it shows its hint, on a faint accent sub-plate, so the panel stays short. */
function QuestRow({ q, current }: { q: QuestView; current: boolean }) {
  const pct = Math.round((q.progress / q.goal) * 100);
  return (
    <li data-testid={`quest-${q.id}`} className={current ? 'hud-quest--current p-3' : 'px-3 py-1.5'}>
      <p className={`break-words font-semibold ${current ? 'text-sm' : 'text-xs'}`}>{q.title}</p>
      {current && <p className="mt-0.5 break-words text-xs text-fg-soft">{q.hint}</p>}
      <div className="mt-2 flex items-center gap-2.5">
        <div className="hud-meter flex-1" role="progressbar"
          aria-label={`Tiến độ ${q.title}`} aria-valuemin={0} aria-valuemax={q.goal} aria-valuenow={q.progress}>
          <div className="hud-meter-fill" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-xs tabular-nums text-fg-soft">{q.progress}/{q.goal}</span>
      </div>
    </li>
  );
}

/** Small side panel that tells the player what to do next. */
export function QuestPanel() {
  const quests = useQuests().data?.quests;
  const [open, setOpen] = useState(startsOpen);
  const [justDone, setJustDone] = useState<string | null>(null);
  const seenDone = useRef<Set<string> | null>(null);

  // Announce a quest that became done since the last fetch (not the ones already done on first load).
  useEffect(() => {
    if (!quests) return;
    const done = new Set(quests.filter((q) => q.done).map((q) => q.id));
    const prev = seenDone.current;
    seenDone.current = done;
    if (!prev) return;
    const fresh = quests.find((q) => q.done && !prev.has(q.id));
    if (!fresh) return;
    setJustDone(fresh.title);
    const t = setTimeout(() => setJustDone(null), QUEST_DONE_MS);
    return () => clearTimeout(t);
  }, [quests]);

  if (!quests) return null;
  const doneCount = quests.filter((q) => q.done).length;
  const active = quests.filter((q) => !q.done).slice(0, QUESTS_SHOWN);
  return (
    <section aria-label="Nhiệm vụ" className="hud-panel px-4 py-1.5 font-body text-fg">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="hud-quest-toggle flex min-h-12 w-full items-center gap-3 text-left">
        <span className="hud-brand flex-1 font-display text-sm font-semibold uppercase">Nhiệm vụ</span>
        <span className="text-sm font-semibold tabular-nums text-hud" aria-label="Đã xong">{doneCount}/{quests.length}</span>
        <span aria-hidden data-chevron className="text-hud"><Chevron /></span>
      </button>
      {justDone && (
        <div className="hud-note hud-note--ok mb-2 flex items-center gap-2.5 px-3 py-3">
          <StatusLight tone="ok" />
          <p role="status" className="min-w-0 break-words text-sm font-semibold">✓ Hoàn thành: {justDone}</p>
        </div>
      )}
      {open && (
        active.length === 0 ? (
          <p className="mb-2.5 flex items-center gap-2.5 text-sm font-semibold text-ok"><StatusLight tone="ok" />Bạn đã xong mọi nhiệm vụ!</p>
        ) : (
          <ul className="mb-2.5 flex flex-col gap-1">
            {active.map((q, i) => <QuestRow key={q.id} q={q} current={i === 0} />)}
          </ul>
        )
      )}
    </section>
  );
}
