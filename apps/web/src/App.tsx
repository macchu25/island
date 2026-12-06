import { Component, lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { useMe } from './api/queries';
import { AuthScreen } from './auth/AuthScreen';

type LabModule = { LabScreen: ComponentType };

/**
 * The game screen and everything 3D under it (three, react-three-fiber, drei) is its own chunk: the title screen never
 * waits for it. One shared promise, so the background prefetch and the render after login load it once. A failed load
 * is forgotten, so the next ask (the render after login, or "Thử lại") imports again.
 */
let labChunk: Promise<LabModule> | null = null;
export const loadLabScreen = (): Promise<LabModule> =>
  (labChunk ??= import('./lab/LabScreen').catch((e: unknown) => {
    labChunk = null;
    throw e;
  }));

/** The game chunk could not be loaded (network error, or a deploy removed the old chunk). */
class ChunkError extends Error {}

const lazyLab = (load: () => Promise<LabModule>) =>
  lazy(() => load().then(
    (m) => ({ default: m.LabScreen }),
    (e: unknown) => {
      throw new ChunkError(String(e));
    },
  ));

/** The server or the game chunk cannot be reached: the old sentence and its "Thử lại". */
function ConnectionError({ busy = false, onRetry }: { busy?: boolean; onRetry(): void }) {
  return (
    <main className="screen-safe mx-auto max-w-sm">
      <h1 className="mb-4 text-2xl font-bold">CHEMIMON</h1>
      <p role="alert" className="mb-2">Không kết nối được máy chủ.</p>
      <button type="button" disabled={busy} onClick={onRetry} className="rounded bg-black px-3 py-1 text-white">
        Thử lại
      </button>
    </main>
  );
}

/** Catches a failed game chunk only; any other error goes on up, as before. */
class ChunkBoundary extends Component<{ children: ReactNode; onRetry(): void }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    if (!(error instanceof ChunkError)) throw error;
    return <ConnectionError onRetry={this.props.onRetry} />;
  }
}

/**
 * The game screen after login. React.lazy keeps a failed import for good, so "Thử lại" makes a new lazy component
 * (and the shared promise was already dropped): a new import. If that one fails too (a browser may keep the failed
 * module, or the chunk is gone after a deploy), the next "Thử lại" reloads the page.
 */
export function GameScreen({
  load = loadLabScreen,
  reload = () => window.location.reload(),
}: { load?: () => Promise<LabModule>; reload?: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [Lab, setLab] = useState(() => lazyLab(load));
  const retry = () => {
    if (attempt > 0) return reload();
    setAttempt(attempt + 1);
    setLab(() => lazyLab(load));
  };
  return (
    <ChunkBoundary key={attempt} onRetry={retry}>
      <Suspense fallback={<Loading />}>
        <Lab />
      </Suspense>
    </ChunkBoundary>
  );
}

/** The loading state (also while the game chunk loads): the wordmark alone on the deep-sea colour. */
const Loading = () => (
  <main className="auth-loading">
    <h1 className="auth-title font-display">CHEMIMON</h1>
  </main>
);

/** The title screen; once it has painted, the game chunk starts loading in the background. */
function TitleScreen() {
  useEffect(() => {
    // A failed prefetch is forgotten (loadLabScreen): the render after login asks for the chunk again.
    const start = () => void loadLabScreen().catch(() => {});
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
  if (me.isError && me.data === undefined) return <ConnectionError busy={me.isFetching} onRetry={() => void me.refetch()} />;
  if (me.data === null || me.data === undefined) return <TitleScreen />;
  return <GameScreen />;
}
