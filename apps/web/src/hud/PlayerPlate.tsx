import { useMe } from '../api/queries';
import { CoinCounter } from '../lab/CoinCounter';

/**
 * Up to two initials of a display name, upper case: the first letter of each of its first two words. Words are split
 * at anything that is not a letter or a digit, and where a small letter meets a capital ("MinhKhoa" -> "MK").
 */
export function initialsOf(name: string): string {
  const words = name
    .split(/[^\p{L}\p{N}]+/u)
    .flatMap((w) => w.split(/(?<=\p{Ll})(?=\p{Lu})/u))
    .filter(Boolean);
  return words.slice(0, 2).map((w) => w[0]!).join('').toUpperCase();
}

/**
 * The player plate, top left: an emblem with the player's initials, the display name (cut with an ellipsis when long)
 * and the Xu balance. It is the page's banner (header) and carries `data-hud`, so the island's start view keeps its
 * buildings out of it.
 */
export function PlayerPlate() {
  const name = useMe().data?.player.displayName ?? '';
  return (
    <header data-hud className="hud-player hud-panel pointer-events-auto font-body text-fg">
      <span aria-hidden="true" className="hud-emblem">
        <svg focusable="false" viewBox="0 0 76 84" className="hud-emblem-hex">
          <path d="M38 3l33 19v40L38 81 5 62V22z" fill="var(--abyss)" stroke="var(--hud)" strokeWidth="2.5" />
          <path d="M38 11l26 15v32L38 73 12 58V26z" fill="none" stroke="var(--hud)" strokeOpacity="0.35" strokeWidth="1.5" />
        </svg>
        <span className="hud-emblem-text font-display">{initialsOf(name)}</span>
      </span>
      <span className="hud-who">
        <span className="hud-name">{name}</span>
        <CoinCounter />
      </span>
    </header>
  );
}
