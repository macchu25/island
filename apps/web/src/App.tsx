import { lazy, Suspense, useEffect } from 'react';
import { useMe } from './api/queries';
import { AuthScreen } from './auth/AuthScreen';

/**
 * The game screen and everything 3D under it (three, react-three-fiber, drei) is its own chunk: the title screen never
 * waits for it. One shared promise, so the background prefetch and the render after login load it once.
 */
let labChunk: Promise<typeof import('./lab/LabScreen')> | null = null;
export const loadLabScreen = () => (labChunk ??= import('./lab/LabScreen'));
const LabScreen = lazy(() => loadLabScreen().then((m) => ({ default: m.LabScreen })));

/** The loading state (also while the game chunk loads): the wordmark alone on the deep-sea colour. */
const Loading = () => (
  <main className="auth-loading">
    <h1 className="auth-title font-display">CHEMIMON</h1>
  </main>
);

/** The title screen; once it has painted, the game chunk starts loading in the background. */
function TitleScreen() {
  useEffect(() => {
    const start = () => void loadLabScreen().catch(() => {
      // A failed prefetch is forgotten: the render after login asks for the chunk again.
      labChunk = null;
    });
    // After the first paint: two animation frames, then idle time when the browser offers it.
    let raf2: number | undefined;
    let idle: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const raf = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(start, { timeout: 2000 });
        else timer = setTimeout(start, 0);
      });
    });
    return () => {
      cancelAnimationFrame(raf);
      if (raf2 !== undefined) cancelAnimationFrame(raf2);
      if (idle !== undefined) cancelIdleCallback(idle);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, []);
  return <AuthScreen />;
}

export function App() {
  const me = useMe();
  if (me.isPending) return <Loading />;
  // useMe maps 401 to null; any other failure (server down, 5xx) is not "logged out".
  // Only without data: a failed background refetch keeps the lab (and its result overlay) on screen.
  if (me.isError && me.data === undefined) {
    return (
      <main className="screen-safe mx-auto max-w-sm">
        <h1 className="mb-4 text-2xl font-bold">CHEMIMON</h1>
        <p role="alert" className="mb-2">Không kết nối được máy chủ.</p>
        <button type="button" disabled={me.isFetching} onClick={() => void me.refetch()} className="rounded bg-black px-3 py-1 text-white">
          Thử lại
        </button>
      </main>
    );
  }
  if (me.data === null || me.data === undefined) return <TitleScreen />;
  return (
    <Suspense fallback={<Loading />}>
      <LabScreen />
    </Suspense>
  );
}
