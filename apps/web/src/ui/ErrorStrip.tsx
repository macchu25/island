/** The error notice at the head of a room: an opaque dark strip outlined in magenta, so it stays readable over a scene. */
export function ErrorStrip({ message, className = '' }: { message: string; className?: string }) {
  return (
    <div role="alert" className={`hud-note hud-note--err flex items-center gap-3 px-3 py-2.5 font-body font-semibold text-fg ${className}`}>
      <span aria-hidden="true" className="hud-mark text-sm">!</span>
      <span className="min-w-0 break-words">{message}</span>
    </div>
  );
}
