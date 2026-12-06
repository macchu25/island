import { useId, type InputHTMLAttributes } from 'react';

/** An error under a field or a form, in the kit's error style: the magenta-edged notice and the "!" mark. */
export function FormError({ message }: { message: string }) {
  return (
    <div className="auth-err hud-note hud-note--err">
      <span aria-hidden="true" className="hud-mark text-sm">!</span>
      <p role="alert" className="min-w-0 break-words">{message}</p>
    </div>
  );
}

/** A labelled input: the label above, the input in a dark cut-corner well (cyan focus ring), the error below. */
export function Field({
  label,
  error,
  ...props
}: { label: string; error?: string | undefined } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="auth-field">
      <label htmlFor={id} className="auth-label">{label}</label>
      <span className={`auth-well${error ? ' auth-well--err' : ''}`}>
        <input id={id} required aria-invalid={error ? true : undefined} className="auth-input" {...props} />
      </span>
      {error && <FormError message={error} />}
    </div>
  );
}
