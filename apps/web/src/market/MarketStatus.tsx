import { CoinIcon } from '../ui';

export interface MarketNote {
  text: string;
  ok: boolean;
}

/**
 * The result of the last sale or delivery, pinned at the top of the scrolling body so it stays in view after a tap
 * low in the list. The status role holds only the sentence (e2e reads it word for word).
 */
export function MarketStatus({ note }: { note: MarketNote | null }) {
  if (!note) return null;
  return (
    <div className="sticky top-0 z-30 -mt-1 mb-3 flex justify-center">
      <div className={`flex max-w-full items-center gap-2 rounded-2xl border-2 px-4 py-2 shadow-card ${
        note.ok ? 'border-[var(--grass-base)] bg-[#e6f7da]' : 'border-coral bg-[#ffe4dc]'}`}>
        {note.ok
          ? <CoinIcon size={22} />
          : <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-coral font-display text-base leading-none text-white">!</span>}
        <p role="status" className="min-w-0 break-words font-bold text-ink">{note.text}</p>
      </div>
    </div>
  );
}
