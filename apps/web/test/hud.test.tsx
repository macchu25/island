import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../src/api/client', async (orig) => ({ ...(await orig<typeof import('../src/api/client')>()), apiFetch: vi.fn(() => new Promise(() => {})) }));
import { Hud } from '../src/hud/Hud';
import { QUESTS_CLOSED_BELOW, QuestPanel } from '../src/quests/QuestPanel';
import { initialsOf, PlayerPlate } from '../src/hud/PlayerPlate';

function client() {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'Người chơi' }, coins: 200, inventory: [], products: [], extractor: { nextClaimAt: null },
    sessions: [{ id: 's1', status: 'running', inputs: [{ chemicalId: 'h2', count: 2 }], conditions: {}, readyAt: new Date(Date.now() + 60_000).toISOString() }] });
  qc.setQueryData(['catalog'], { chemicals: [{ id: 'h2', formula: 'H2', name: 'Hydrogen' }], monsters: [] });
  qc.setQueryData(['quests'], { quests: [{ id: 'a', title: 'T-a', hint: 'H-a', progress: 0, goal: 1, done: false }] });
  return qc;
}

it('the player plate: the banner, with the initials, the name and "N Xu"; no game name, no buttons', () => {
  render(<QueryClientProvider client={client()}><PlayerPlate /></QueryClientProvider>);
  const plate = screen.getByRole('banner');
  expect(plate).toHaveAttribute('data-hud');
  expect(within(plate).getByText('NC')).toBeInTheDocument();
  expect(within(plate).getByText('Người chơi')).toBeInTheDocument();
  expect(within(plate).getByLabelText('Số Xu')).toHaveTextContent(/^200 Xu$/);
  expect(within(plate).queryByText('CHEMIMON')).toBeNull();
  expect(within(plate).queryAllByRole('button')).toHaveLength(0);
  // The emblem is decoration: the name is read once.
  expect(within(plate).getByText('NC').closest('[aria-hidden="true"]')).not.toBeNull();
});

it.each([
  ['MinhKhoa', 'MK'],
  ['alice', 'A'],
  ['hud_nav_x1', 'HN'],
  ['Người chơi', 'NC'],
  ['bob99', 'B'],
  ['x', 'X'],
  ['', ''],
])('initials of %j: %j', (name, want) => {
  expect(initialsOf(name)).toBe(want);
});

it('the HUD has no game name and no top bar', () => {
  render(<QueryClientProvider client={client()}><Hud room="none" onCollected={() => {}} /></QueryClientProvider>);
  expect(screen.queryByText('CHEMIMON')).toBeNull();
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Đăng xuất' })).toBeNull();
  expect(screen.getAllByRole('banner')).toHaveLength(1);
});

it('every HUD container carries data-hud: the player plate, the extractor, the quest panel, the running lists, the command button', () => {
  const { container } = render(<QueryClientProvider client={client()}><Hud room="none" onCollected={() => {}} /></QueryClientProvider>);
  const hud = [...container.querySelectorAll('[data-hud]')];
  expect(hud.map((el) => el.tagName.toLowerCase() + (el.className.match(/hud-(slot|cmd)-\w+/)?.[0] ?? ''))).toEqual(
    ['header', 'divhud-slot-ext', 'divhud-slot-quests', 'divhud-slot-runs', 'divhud-cmd-slot'],
  );
  expect(hud[1]).toContainElement(screen.getByTestId('extractor'));
  expect(hud[2]).toContainElement(screen.getByRole('region', { name: 'Nhiệm vụ' }));
  expect(hud[3]).toContainElement(screen.getByRole('region', { name: 'Máy đang chạy' }));
  expect(hud[4]).toContainElement(screen.getByRole('button', { name: 'Mở menu' }));
  // The open fan is not a start-view rectangle (the view is computed with the fan closed).
  expect(container.querySelector('.hud-fan')!.closest('[data-hud]')).toBeNull();
  // The layer itself takes no pointer events; only the plates do.
  expect(container.firstElementChild!.className).toContain('pointer-events-none');
});

it('a list hides while its own room is open', () => {
  render(<QueryClientProvider client={client()}><Hud room="breeding" onCollected={() => {}} /></QueryClientProvider>);
  expect(screen.queryByRole('region', { name: 'Máy đang chạy' })).toBeNull();
});

afterEach(() => vi.unstubAllGlobals());

/** A screen as wide as a phone (below 640 px) or a desktop, as matchMedia reports it. */
const screenIs = (phone: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === QUESTS_CLOSED_BELOW && phone, addEventListener() {}, removeEventListener() {} }));

it('on a phone the quest panel starts closed (header and count only); the toggle opens it and it stays open', () => {
  screenIs(true);
  render(<QueryClientProvider client={client()}><QuestPanel /></QueryClientProvider>);
  const toggle = screen.getByRole('button', { name: /Nhiệm vụ/ });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByLabelText('Đã xong')).toHaveTextContent('0/1');
  expect(screen.queryByTestId('quest-a')).toBeNull();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByTestId('quest-a')).toBeInTheDocument();
});

it('from 640 px the quest panel starts open, as before', () => {
  screenIs(false);
  render(<QueryClientProvider client={client()}><QuestPanel /></QueryClientProvider>);
  expect(screen.getByRole('button', { name: /Nhiệm vụ/ })).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByTestId('quest-a')).toBeInTheDocument();
});

it('while the quests load, the quest slot is marked pending and hud.css gives it the first state\'s height', () => {
  const qc = client();
  qc.removeQueries({ queryKey: ['quests'] });
  const { container, unmount } = render(<QueryClientProvider client={qc}><Hud room="none" onCollected={() => {}} /></QueryClientProvider>);
  const slot = container.querySelector('.hud-slot-quests')!;
  expect(slot).toHaveAttribute('data-pending', 'true');
  expect(slot).toBeEmptyDOMElement();
  unmount();
  render(<QueryClientProvider client={client()}><Hud room="none" onCollected={() => {}} /></QueryClientProvider>);
  expect(document.querySelector('.hud-slot-quests')).not.toHaveAttribute('data-pending');
  const css = readFileSync(join(__dirname, '../src/hud/hud.css'), 'utf8');
  expect(css).toMatch(/\.hud-slot-quests\[data-pending\] \{\s*min-height: 18rem;/);
  expect(css).toMatch(/@media \(max-width: 639\.98px\) \{\s*\.hud-slot-quests\[data-pending\] \{\s*min-height: 60px;/);
});

/* ---------- Contrast of the HUD text over the island ---------- */

/** WCAG relative luminance of [r, g, b] (0..255). */
const lum = (c: number[]) => {
  const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const over = (fg: number[], alpha: number, bg: number[]) => fg.map((v, i) => v * alpha + bg[i]! * (1 - alpha));

/* The real values, read from tokens.css: the kit glass panel every HUD plate uses (both stops of its fill) and the
   text colour tokens the HUD paints on it. */
const TOKENS = readFileSync(join(__dirname, '../src/ui/tokens.css'), 'utf8');
const ruleOf = (css: string, selector: string) => {
  const esc = selector.split(',').map((p) => p.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*,\\s*');
  const body = css.match(new RegExp(`(^|\\n)${esc}\\s*\\{([^}]*)\\}`))?.[2];
  if (body === undefined) throw new Error(`no rule ${selector}`);
  return Object.fromEntries([...body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
};
const ROOT = { ...ruleOf(TOKENS, ':root'), ...ruleOf(TOKENS, ':root, .room-frame, .room-accent') };
/** A token's colour as [r, g, b]: resolves var() and rgb(var(--x-rgb)) down to channels or a hex. */
const colour = (value: string): number[] => {
  const v = value.replace(/var\((--[\w-]+)\)/g, (_, n: string) => {
    if (!(n in ROOT)) throw new Error(`unknown token ${n}`);
    return ROOT[n]!;
  });
  if (v !== value) return colour(v);
  if (/^#[0-9a-f]{6}$/i.test(v)) return hex(v);
  const m = v.match(/^rgb\(\s*(\d+) (\d+) (\d+)\s*\)$/) ?? v.match(/^(\d+) (\d+) (\d+)$/);
  if (!m) throw new Error(`cannot read colour ${value}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};
/** The stops of the panel fill, each [r, g, b] with its alpha. */
const PANEL_STOPS = [...ruleOf(TOKENS, '.hud-panel')['--fill']!.replace(/var\((--[\w-]+)\)/g, (_, n: string) => ROOT[n]!)
  .matchAll(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/g)].map((m) => ({ rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: Number(m[4]) }));
const WHITE = [255, 255, 255];
/** The darkest sea colour: the sea material (island/Terrain.tsx). The rendered sea is lighter: its darkest pixel in the
 *  rest shots is rgb(111 179 201) at 1920x1080. A darker background only raises the ratios, so white is the worst case. */
const SEA = hex('#4fb3d9');
/** Each HUD text colour, by the token the HUD uses for it. */
const TEXT: Record<string, string> = {
  'fg (labels, names)': '--fg',
  'fg-soft (hints, quiet labels)': '--fg-soft',
  'accent (icons, count)': '--hud',
  'title (initials, Nhiệm vụ)': '--title',
  'xu (balance)': '--xu',
  'ok (Xong, all done)': '--ok',
};

it('the panel fill is read from tokens.css: two translucent stops', () => {
  expect(PANEL_STOPS).toHaveLength(2);
  for (const s of PANEL_STOPS) expect(s.alpha).toBeGreaterThan(0.5);
});

it.each(Object.entries(TEXT))('%s holds 4.5:1 on the HUD plate over white and over the sea', (_name, token) => {
  const fg = colour(`var(${token})`);
  for (const stop of PANEL_STOPS) {
    for (const bg of [WHITE, SEA]) expect(ratio(fg, over(stop.rgb, stop.alpha, bg))).toBeGreaterThanOrEqual(4.5);
  }
});
