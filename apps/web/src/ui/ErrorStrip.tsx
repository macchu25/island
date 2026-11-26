/** The coral notice at the head of a room. Opaque, so it stays readable over a scene; the text stays ink (coral fails 4.5:1). */
export function ErrorStrip({ message, className = '' }: { message: string; className?: string }) {
  return (
    <div role="alert" className={`flex items-start gap-3 rounded-2xl border-2 border-coral bg-[#ffe4dc] px-3 py-2 font-body font-bold text-ink shadow-card ${className}`}>
      <span aria-hidden="true" className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-coral font-display text-base leading-none text-white">!</span>
      <span className="min-w-0 break-words">{message}</span>
    </div>
  );
}
