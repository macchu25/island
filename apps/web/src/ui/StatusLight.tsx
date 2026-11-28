const TONES = {
  ok: 'hud-light hud-light--ok',
  standby: 'hud-light hud-light--standby',
  off: 'hud-light',
} as const;

export type StatusLightTone = keyof typeof TONES;

/**
 * A small round indicator lamp on a machine or a rack slot. Decorative: the state it shows is always written next to it
 * as text, so it is hidden from assistive tech.
 * Tones: ok (mint and glowing: owned, ready), standby (a dim ring in the room accent), off (an unlit steel ring).
 * No motion.
 */
export function StatusLight({ tone, className = '' }: { tone: StatusLightTone; className?: string }) {
  return <span aria-hidden="true" data-tone={tone} className={`${TONES[tone]} ${className}`.trim()} />;
}
