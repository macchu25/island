import { CoinIcon } from './Coin';

export interface StatusNote {
  text: string;
  ok: boolean;
}

/**
 * The result of the player's last action (a sale, a delivery), pinned at the top of the room's scrolling body so it
 * stays in view after a tap low in the list. Mint edge (success) and a coin (Xu) when it worked, magenta edge and "!" when it did not.
 * The status role holds only the sentence (e2e reads it word for word).
 */
export function StatusLine({ note }: { note: StatusNote | null }) {
  if (!note) return null;
  return (
    <div className="sticky top-0 z-30 -mt-1 mb-3 flex justify-center">
      <div className={`hud-note ${note.ok ? 'hud-note--ok' : 'hud-note--err'} flex max-w-full items-center gap-2.5 px-4 py-2.5`}>
        {note.ok
          ? <CoinIcon size={18} />
          : <span aria-hidden="true" className="hud-mark text-sm">!</span>}
        <p role="status" className="min-w-0 break-words font-semibold text-fg">{note.text}</p>
      </div>
    </div>
  );
}
