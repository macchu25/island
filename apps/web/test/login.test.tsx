import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { AuthScreen, LINEUP, LOGIN_BACKDROP } from '../src/auth/AuthScreen';

afterEach(() => vi.unstubAllGlobals());

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The title screen alone, with every API call answered by `handler`. */
function show(handler: (path: string) => Response = () => json(401, { error: { code: 'UNAUTHORIZED', message: 'x' } })) {
  vi.stubGlobal('fetch', vi.fn(async (path: string) => handler(path)));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><AuthScreen /></QueryClientProvider>);
}

const labels = () => [...document.querySelectorAll('form label')].map((l) => l.textContent);

it('the title screen: the wordmark once, the island backdrop, two tabs, the log-in form with its old labels and button', () => {
  show();
  expect(screen.getAllByText('CHEMIMON')).toHaveLength(1);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('CHEMIMON');
  expect(screen.getByRole('main').style.backgroundImage).toContain(LOGIN_BACKDROP);
  const tabs = screen.getAllByRole('tab');
  expect(tabs.map((t) => t.textContent)).toEqual(['Đăng nhập', 'Đăng ký']);
  expect(screen.getByRole('tab', { name: 'Đăng nhập' })).toHaveAttribute('aria-selected', 'true');
  expect(labels()).toEqual(['Email', 'Mật khẩu']);
  expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
  expect(screen.getByLabelText('Mật khẩu')).toHaveAttribute('type', 'password');
  const submit = screen.getByRole('button', { name: 'Đăng nhập' });
  expect(submit).toHaveAttribute('type', 'submit');
  // The kit's primary button.
  expect(submit.className).toContain('hud-btn--primary');
});

it('five monsters on pedestals: decoration only (hidden, lazy, fixed size, no alt text)', () => {
  show();
  const imgs = [...document.querySelectorAll<HTMLImageElement>('.auth-lineup img')];
  expect(imgs.map((i) => i.getAttribute('src'))).toEqual(LINEUP.map((id) => `/assets/monsters/thumbs/${id}.png`));
  for (const img of imgs) {
    expect(img.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('width', '180');
    expect(img).toHaveAttribute('height', '180');
  }
  expect(screen.queryAllByRole('img')).toHaveLength(0);
});

it('the register tab: the three old fields with their limits, and the old button', async () => {
  show();
  await userEvent.setup().click(screen.getByRole('tab', { name: 'Đăng ký' }));
  expect(screen.getByRole('tab', { name: 'Đăng ký' })).toHaveAttribute('aria-selected', 'true');
  expect(labels()).toEqual(['Email', 'Tên hiển thị', 'Mật khẩu']);
  const name = screen.getByLabelText('Tên hiển thị');
  expect(name).toHaveAttribute('minlength', '3');
  expect(name).toHaveAttribute('maxlength', '20');
  expect(name).toHaveAttribute('pattern', '[A-Za-z0-9_]+');
  expect(screen.getByLabelText('Mật khẩu')).toHaveAttribute('minlength', '8');
  for (const input of screen.getAllByRole('textbox')) expect(input).toBeRequired();
  expect(screen.getByRole('button', { name: 'Đăng ký' })).toHaveAttribute('type', 'submit');
});

it.each([
  ['INVALID_CREDENTIALS', 401, 'Email hoặc mật khẩu không đúng'],
  ['INTERNAL', 500, 'Đăng nhập thất bại, thử lại'],
])('a failed log-in (%s) shows the old sentence in the kit error style', async (code, status, text) => {
  show((path) => (path === '/api/auth/login' ? json(status, { error: { code, message: 'x' } }) : json(401, { error: { code: 'UNAUTHORIZED', message: 'x' } })));
  const u = userEvent.setup();
  await u.type(screen.getByLabelText('Email'), 'a@b.co');
  await u.type(screen.getByLabelText('Mật khẩu'), 'password1');
  await u.click(screen.getByRole('button', { name: 'Đăng nhập' }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(text);
  const note = alert.closest('.hud-note')!;
  expect(note.className).toContain('hud-note--err');
  expect(within(note as HTMLElement).getByText('!')).toHaveAttribute('aria-hidden', 'true');
});

it.each([
  ['EMAIL_TAKEN', 'Email', 'Email đã được đăng ký'],
  ['DISPLAY_NAME_TAKEN', 'Tên hiển thị', 'Tên hiển thị đã có người dùng'],
])('register %s: the old sentence under its field, the field marked invalid with a magenta well', async (code, field, text) => {
  show((path) => (path === '/api/auth/register' ? json(409, { error: { code, message: 'x' } }) : json(401, { error: { code: 'UNAUTHORIZED', message: 'x' } })));
  const u = userEvent.setup();
  await u.click(screen.getByRole('tab', { name: 'Đăng ký' }));
  await u.type(screen.getByLabelText('Email'), 'a@b.co');
  await u.type(screen.getByLabelText('Tên hiển thị'), 'alice');
  await u.type(screen.getByLabelText('Mật khẩu'), 'password1');
  await u.click(screen.getByRole('button', { name: 'Đăng ký' }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(text));
  const input = screen.getByLabelText(field);
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(input.parentElement!.className).toContain('auth-well--err');
  expect(input.closest('.auth-field')).toContainElement(screen.getByRole('alert'));
  expect(screen.queryByText('Đăng ký thất bại, thử lại')).toBeNull();
});

it('any other register failure: the old form-level sentence', async () => {
  show((path) => (path === '/api/auth/register' ? json(500, { error: { code: 'INTERNAL', message: 'x' } }) : json(401, { error: { code: 'UNAUTHORIZED', message: 'x' } })));
  const u = userEvent.setup();
  await u.click(screen.getByRole('tab', { name: 'Đăng ký' }));
  await u.type(screen.getByLabelText('Email'), 'a@b.co');
  await u.type(screen.getByLabelText('Tên hiển thị'), 'alice');
  await u.type(screen.getByLabelText('Mật khẩu'), 'password1');
  await u.click(screen.getByRole('button', { name: 'Đăng ký' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Đăng ký thất bại, thử lại');
});

/**
 * The static import graph from `file`: relative imports and the workspace packages, followed recursively. Dynamic
 * `import()` and `import type` / `export type` are not followed (they put nothing in the chunk). Returns every file
 * reached and the bare module names each one imports.
 */
function staticGraph(file: string): Map<string, string[]> {
  const root = join(__dirname, '../../..');
  const resolve = (from: string, raw: string): string | null => {
    const spec = raw.replace(/\?.*$/, ''); // Vite's ?raw, ?url
    let base: string;
    if (spec.startsWith('.')) base = join(dirname(from), spec);
    else if (spec.startsWith('@chemimon/')) {
      const [, pkg, ...rest] = spec.split('/');
      base = join(root, 'packages', pkg!, 'src', rest.length ? rest.join('/') : 'index');
    } else return null;
    for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
      if (existsSync(c) && statSync(c).isFile()) return c;
    }
    throw new Error(`unresolved import '${spec}' in ${from}`);
  };
  const graph = new Map<string, string[]>();
  const queue = [file];
  while (queue.length) {
    const f = queue.pop()!;
    if (graph.has(f)) continue;
    const bare: string[] = [];
    graph.set(f, bare);
    if (!/\.tsx?$/.test(f)) continue;
    const src = readFileSync(f, 'utf8');
    const specs = [
      ...[...src.matchAll(/^\s*(?:import|export)\s+(?!type\b)[^;]*?\sfrom\s*['"]([^'"]+)['"]/gms)].map((m) => m[1]!),
      ...[...src.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm)].map((m) => m[1]!),
    ];
    for (const spec of specs) {
      const next = resolve(f, spec);
      if (next) queue.push(next);
      else bare.push(spec);
    }
  }
  return graph;
}

const THREE_D = /^(three|@react-three\/[\w-]+)(\/|$)/;
const threeImporters = (g: Map<string, string[]>) => [...g].filter(([, bare]) => bare.some((b) => THREE_D.test(b))).map(([f]) => f);

it('the static import graph from the entry reaches the title screen and nothing 3D; the game screen is a dynamic import', () => {
  const src = join(__dirname, '../src');
  const g = staticGraph(join(src, 'main.tsx'));
  expect(g.has(join(src, 'auth/AuthScreen.tsx'))).toBe(true);
  expect(g.has(join(src, 'App.tsx'))).toBe(true);
  expect(g.has(join(src, 'lab/LabScreen.tsx'))).toBe(false);
  expect(threeImporters(g)).toEqual([]);
  expect(readFileSync(join(src, 'App.tsx'), 'utf8')).toContain("import('./lab/LabScreen')");
  // The control: the same walk from the game screen does find three.
  expect(threeImporters(staticGraph(join(src, 'lab/LabScreen.tsx'))).length).toBeGreaterThan(0);
});

describe('the background prefetch of the game chunk', () => {
  /**
   * App with no session: the title screen. Animation frames are held, then run by `frames()` (the second one is
   * asked for inside the first); the idle callback or the timeout is never reached before the unmount.
   */
  async function titleScreen() {
    vi.stubGlobal('fetch', vi.fn(async () => json(401, { error: { code: 'UNAUTHORIZED', message: 'x' } })));
    const held: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => held.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const r = render(<QueryClientProvider client={qc}><App /></QueryClientProvider>);
    await screen.findByRole('tab', { name: 'Đăng nhập' });
    const frames = () => {
      while (held.length) held.shift()!(0);
    };
    return { r, frames };
  }

  it('leaving the title screen before idle time cancels the idle callback', async () => {
    const cancel = vi.fn();
    vi.stubGlobal('requestIdleCallback', vi.fn(() => 77));
    vi.stubGlobal('cancelIdleCallback', cancel);
    const { r, frames } = await titleScreen();
    frames();
    expect(requestIdleCallback).toHaveBeenCalledTimes(1);
    r.unmount();
    expect(cancel).toHaveBeenCalledWith(77);
  });

  it('without requestIdleCallback: the timeout is cleared', async () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    const { r, frames } = await titleScreen();
    const set = vi.spyOn(globalThis, 'setTimeout');
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    frames();
    const call = set.mock.calls.findIndex(([, ms]) => ms === 0);
    expect(call).toBeGreaterThanOrEqual(0);
    const id = set.mock.results[call]!.value;
    r.unmount();
    expect(clear).toHaveBeenCalledWith(id);
    set.mockRestore();
    clear.mockRestore();
  });
});
