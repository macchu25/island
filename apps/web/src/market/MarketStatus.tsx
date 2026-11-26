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
      <div className={`market-note ${note.ok ? 'market-note--ok' : 'market-note--err'} flex max-w-full items-center gap-2.5 px-4 py-2.5`}>
        {note.ok
          ? <CoinIcon size={18} />
          : <span aria-hidden="true" className="hud-mark text-sm">!</span>}
        <p role="status" className="min-w-0 break-words font-semibold text-fg">{note.text}</p>
      </div>
    </div>
  );
}
