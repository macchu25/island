import { useState } from 'react';
import { LoginForm } from './LoginForm';
import { RegisterForm } from './RegisterForm';

/** The monsters on the lit pedestals, left to right (their static thumbnails). */
export const LINEUP = ['h2', 'h2o', 'co2', 'nacl', 'au'] as const;
/** The island at golden hour behind the title screen. */
export const LOGIN_BACKDROP = '/assets/login/backdrop.webp';

/** The game's hex emblem with a flask inside: the wordmark's mark. Decorative. */
function Emblem() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 76 84" className="auth-emblem">
      <path d="M38 3l33 19v40L38 81 5 62V22z" fill="rgb(14 22 34 / 0.9)" stroke="var(--hud)" strokeWidth="2.5" />
      <path d="M38 11l26 15v32L38 73 12 58V26z" fill="none" stroke="var(--hud)" strokeOpacity="0.35" strokeWidth="1.5" />
      <path d="M33 28h10M35 28v12l-9 16a2 2 0 002 3h20a2 2 0 002-3l-9-16V28" fill="none" stroke="var(--hud-bright)" strokeWidth="2.6"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A lit pedestal: two rings and a glowing top. Decorative. */
function Pedestal() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 150 52" className="auth-base">
      <ellipse cx="75" cy="30" rx="72" ry="20" fill="#0a1019" stroke="var(--hud)" strokeOpacity="0.5" strokeWidth="2" />
      <ellipse cx="75" cy="22" rx="64" ry="16" fill="#1b2330" stroke="var(--hud-bright)" strokeWidth="2" />
      <ellipse cx="75" cy="22" rx="40" ry="9" fill="var(--hud)" fillOpacity="0.35" />
    </svg>
  );
}

/**
 * The title screen: the island at golden hour, darkened by a vignette and a slate gradient; the wordmark with the hex
 * flask; five monsters on lit pedestals (decoration, hidden from assistive tech); and the log-in / register card in
 * dark glass with cut corners. The forms keep their fields, texts and behaviour; only the look is new (auth.css).
 */
export function AuthScreen() {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  return (
    <main className="map-ui auth-screen font-body text-fg" style={{ backgroundImage: `url("${LOGIN_BACKDROP}")` }}>
      <div aria-hidden="true" className="auth-shade" />
      <div className="auth-mark">
        <Emblem />
        <h1 className="auth-title font-display">CHEMIMON</h1>
      </div>
      <div aria-hidden="true" className="auth-lineup">
        {LINEUP.map((id, i) => (
          <div key={id} className="auth-pod" style={{ animationDelay: `${-i * 0.6}s` }}>
            <span className="auth-beam" />
            <Pedestal />
            <img src={`/assets/monsters/thumbs/${id}.png`} alt="" width={180} height={180} loading="lazy" decoding="async"
              className="auth-mon" style={{ animationDelay: `${-i * 0.6}s` }} />
          </div>
        ))}
      </div>
      {/* The card's own layer: centred on the right; a window shorter than the card scrolls it here. */}
      <div className="auth-scroll">
        <section className="auth-card hud-panel">
          <div role="tablist" className="auth-tabs">
            <button type="button" role="tab" aria-selected={tab === 'login'} onClick={() => setTab('login')} className="auth-tab">Đăng nhập</button>
            <button type="button" role="tab" aria-selected={tab === 'register'} onClick={() => setTab('register')} className="auth-tab">Đăng ký</button>
          </div>
          {tab === 'login' ? <LoginForm /> : <RegisterForm />}
        </section>
      </div>
    </main>
  );
}
