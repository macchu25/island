import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ROOM_ACCENTS } from '../../src/ui';

/**
 * The accent must come from tokens, so a room can change it (RoomShell sets --hud-rgb and friends on the room frame).
 * A literal accent, lime or magenta colour in a style file or a component would stay cyan in every room.
 */
const SRC = join(__dirname, '../../src/');
const read = (p: string) => readFileSync(SRC + p, 'utf8');
const files = ['ui', 'market', 'workshop', 'labs', 'breeding', 'codex', 'hud'].flatMap((d) => readdirSync(SRC + d).filter((f) => /\.(css|tsx?)$/.test(f)).map((f) => `${d}/${f}`));
const LITERALS = /\b(34 227 245|125 242 252|160 248 255|182 242 58|74 222 128|245 46 156)\b|#(22e3f5|7df2fc|b6f23a|4ade80|f52e9c)\b|rgb_?\(\s*34[ _]227/gi;

it('no accent, lime, mint or magenta literal outside the channel definitions', () => {
  const found: string[] = [];
  for (const f of files) {
    read(f).split('\n').forEach((line, i) => {
      if (!line.match(LITERALS)) return;
      const definesChannel = f === 'ui/tokens.css' && /^\s*--[a-z-]+-rgb:/.test(line);
      const definesPalette = f === 'ui/RoomShell.tsx' && /^const (CYAN|AMBER|INDIGO|VIOLET|SILVER): AccentPalette =/.test(line);
      if (!definesChannel && !definesPalette) found.push(`${f}:${i + 1}: ${line.trim()}`);
    });
  }
  expect(found).toEqual([]);
});

it('the accent colours are declared again on the room frame, where RoomShell sets the channels', () => {
  const block = read('ui/tokens.css').match(/:root,\s*\.room-frame,\s*\.room-accent\s*\{([^}]*)\}/)?.[1] ?? '';
  for (const token of ['--hud:', '--hud-bright:', '--line:', '--line-strong:']) expect(block).toContain(token);
});

it('the market keeps cyan, and the CSS default matches it', () => {
  expect(ROOM_ACCENTS.market.rgb).toBe('34 227 245');
  expect(read('ui/tokens.css')).toContain(`--hud-rgb: ${ROOM_ACCENTS.market.rgb};`);
});

/** WCAG relative luminance of "R G B" or #rrggbb. */
function lum(c: string): number {
  const ch = c.startsWith('#') ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : c.split(' ').map(Number);
  const [r, g, b] = ch.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
const HULL = '#1b2330';

it.each(Object.entries(ROOM_ACCENTS))('%s: label on the accent plate, the accent and the title on hull hold 4.5:1', (_room, p) => {
  expect(ratio(p.ink, p.rgb)).toBeGreaterThanOrEqual(4.5);
  expect(ratio(p.rgb, HULL)).toBeGreaterThanOrEqual(4.5);
  expect(ratio(p.title, HULL)).toBeGreaterThanOrEqual(4.5);
});

it('the workshop has its own accent, distinct from the market', () => {
  expect(ROOM_ACCENTS.workshop.rgb).not.toBe(ROOM_ACCENTS.market.rgb);
});

/* ---------- Colours read from tokens.css, resolved for a room's palette ---------- */

const CSS = read('ui/tokens.css');
/** The body of the rule for `selector` (a selector list may be written with any spacing or line breaks). */
const ruleBody = (selector: string) => {
  const esc = selector.split(',').map((part) => part.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*,\\s*');
  const body = CSS.match(new RegExp(`(^|\\n)${esc}\\s*\\{([^}]*)\\}`))?.[2];
  if (body === undefined) throw new Error(`no rule ${selector} in tokens.css`);
  return body;
};
const decls = (body: string) => Object.fromEntries([...body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
/** The tokens a room frame sees: the :root tokens, the room's five accent channels, then the accent tokens built from them. */
function roomTokens(p: (typeof ROOM_ACCENTS)[keyof typeof ROOM_ACCENTS]): Record<string, string> {
  return {
    ...decls(ruleBody(':root')),
    '--hud-rgb': p.rgb, '--hud-bright-rgb': p.bright, '--hud-pale-rgb': p.pale, '--hud-ink': p.ink, '--title': p.title,
    ...decls(ruleBody(':root, .room-frame, .room-accent')),
  };
}
const resolve = (v: string, t: Record<string, string>): string => {
  const next = v.replace(/var\((--[\w-]+)\)/g, (_, name: string) => {
    if (!(name in t)) throw new Error(`unknown token ${name}`);
    return t[name]!;
  });
  return next === v ? v : resolve(next, t);
};
type Rgba = [number, number, number, number];
const parse = (c: string): Rgba => {
  const hex = c.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1]!.slice(i, i + 2), 16)).concat(1) as Rgba;
  const m = c.match(/^rgb\(\s*([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\s*\)$/);
  if (!m) throw new Error(`cannot read colour ${c}`);
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
};
const over = (top: Rgba, base: Rgba): string =>
  [0, 1, 2].map((i) => Math.round(top[i]! * top[3] + base[i]! * (1 - top[3]))).join(' ');

/*
 * A disabled button is a hatched plate on an opaque deep-sea base, with a grey label. Nothing in it may come from the
 * room accent, so it reads the same in every room: label on both stripes at 4.5:1 or more.
 */
it.each(Object.entries(ROOM_ACCENTS))('%s: a disabled button label holds 4.5:1 on both hatch stripes', (_room, p) => {
  const label = ruleBody('.hud-btn:disabled');
  const plate = ruleBody('.hud-btn:disabled::before');
  expect(label + plate, 'disabled styles use no accent or variant colour').not.toMatch(/--hud|--btn-|--title/);
  const t = roomTokens(p);
  const fg = parse(resolve(decls(label).color!, t));
  expect(fg[3]).toBe(1);
  const bg = resolve(decls(plate).background!, t);
  // The last layer is the base: it must be one opaque colour, so nothing behind the button shows through.
  const base = parse(bg.match(/,\s*(rgb\([^()]*\)|#[0-9a-f]{6})\s*$/i)?.[1] ?? 'none');
  expect(base[3]).toBe(1);
  const stripes = [...bg.slice(0, bg.lastIndexOf(',')).matchAll(/rgb\([^()]*\)/g)].map((m) => parse(m[0]));
  expect(stripes.length).toBeGreaterThanOrEqual(2);
  const fgRgb = fg.slice(0, 3).join(' ');
  for (const s of stripes) expect(ratio(fgRgb, over(s, base))).toBeGreaterThanOrEqual(4.5);
});

/** Hue in degrees of "R G B". */
function hue(c: string): number {
  const [r, g, b] = c.split(' ').map((v) => Number(v) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
const hueGap = (a: string, b: string) => { const d = Math.abs(hue(a) - hue(b)); return Math.min(d, 360 - d); };

it('"enough" has its own colour: 4.5:1 on the well and on hull, and at least 30° of hue from the Xu lime and every accent', () => {
  const t = decls(ruleBody(':root'));
  const ok = t['--ok-rgb']!;
  const well = t['--well-rgb']!;
  expect(ratio(ok, well)).toBeGreaterThanOrEqual(4.5);
  expect(ratio(ok, HULL)).toBeGreaterThanOrEqual(4.5);
  expect(hueGap(ok, t['--xu-rgb']!)).toBeGreaterThanOrEqual(30);
  for (const p of Object.values(ROOM_ACCENTS)) expect(hueGap(ok, p.rgb)).toBeGreaterThanOrEqual(30);
});

/*
 * The price inside a disabled buy button: the lime number on its own dark chip, which lies on the hatch. Nothing in the
 * disabled styles dims it, so it must hold 4.5:1 on the chip over both stripes.
 */
it.each(Object.entries(ROOM_ACCENTS))('%s: the lime price chip inside a disabled buy button holds 4.5:1 on both stripes', (_room, p) => {
  const t = roomTokens(p);
  const plate = resolve(decls(ruleBody('.hud-btn:disabled::before')).background!, t);
  const base = parse(plate.match(/,\s*(rgb\([^()]*\)|#[0-9a-f]{6})\s*$/i)![1]!);
  const stripes = [...plate.slice(0, plate.lastIndexOf(',')).matchAll(/rgb\([^()]*\)/g)].map((m) => parse(m[0]));
  const text = parse(resolve(decls(ruleBody('.hud-tag')).color!, t));
  expect(decls(ruleBody('.hud-tag--chip')).color, 'the chip keeps the price tag colour').toBeUndefined();
  expect(text.slice(0, 3).join(' ')).toBe(decls(ruleBody(':root'))['--xu-rgb']);
  const chip = parse(resolve(decls(ruleBody('.hud-tag--chip')).background!, t));
  for (const s of stripes) {
    const under = parse(`rgb(${over(s, base)})`);
    expect(ratio(text.slice(0, 3).join(' '), over(chip, under))).toBeGreaterThanOrEqual(4.5);
  }
});

/* Colour meaning: lime is Xu (prices, rewards, the buy action); mint is enough / ready / done / success. */
it('status marks use mint, Xu marks keep lime', () => {
  const market = read('market/market.css');
  const workshop = read('workshop/workshop.css');
  const ready = market.match(/\.market-dot--ready\s*\{([^}]*)\}/)![1]!;
  expect(ready).toContain('var(--ok)');
  expect(ready).not.toContain('--xu');
  expect(workshop.match(/\.ws-chamber\[data-state='done'\]\s*\{([^}]*)\}/)![1]).toContain('--pad-rgb: var(--ok-rgb)');
  expect(decls(ruleBody('.hud-note--ok'))['--note-rgb']).toBe('var(--ok-rgb)');
  expect(read('workshop/FabricatorBays.tsx')).toMatch(/d="M3 9\.5l4 4 8-9"[^>]*stroke: 'var\(--ok\)'/);
  // A finished fabricator bay has the mint edge and brackets, as a finished incubator does; not the accent edge.
  const doneBay = workshop.match(/\.ws-bay\[data-bay='done'\]\s*\{([^}]*)\}/)![1]!;
  expect(decls(doneBay)['--edge']).toBe(decls(ruleBody('.hud-incub--done'))['--edge']);
  expect(decls(doneBay)['--bracket']).toBe('var(--ok)');
  expect(doneBay).not.toMatch(/--hud|--xu/);
  // Lime stays: price tag, buy button, coin, reward text.
  expect(decls(ruleBody('.hud-tag')).color).toBe('var(--xu)');
  expect(decls(ruleBody('.hud-btn--buy'))['--btn-face']).toBe('var(--xu)');
  expect(read('ui/Coin.tsx')).toMatch(/fill: 'var\(--xu\)'/);
  expect(read('market/StallCard.tsx')).toMatch(/text-xu hud-xu-glow">\s*<CoinIcon/);
});

/* Lime is Xu only (a price, a reward, pay or buy, the focus ring). A mark that means none of these takes the room accent
   or steel: the core of the room title icon, the idle radar's blip, the wash on every room frame. */
it('no lime outside Xu: the room title icon, the idle radar and the room frame wash use the accent or steel', () => {
  const XU = /--xu|text-xu/;
  expect(read('ui/RoomShell.tsx'), 'RoomShell (title icon)').not.toMatch(XU);
  const idle = read('market/StallCard.tsx').match(/function IdleNote\(\)[\s\S]*?\n\}/)![0];
  expect(idle, 'idle radar').not.toMatch(XU);
  expect(idle).toContain("fill: 'var(--hud-bright)'");
  const frame = ruleBody('.room-frame');
  expect(frame, 'room frame wash').not.toMatch(XU);
  expect(frame).toContain('rgb(var(--steel-rgb) / 0.06)');
});

it('mint text ("(bạn có N)" on an order card) holds 4.5:1 on the accent panel fill, even over a white pixel', () => {
  const t = roomTokens(ROOM_ACCENTS.market);
  const ok = decls(ruleBody(':root'))['--ok-rgb']!;
  const fill = resolve(decls(ruleBody('.hud-panel--accent'))['--fill']!, t);
  const layers = [...fill.matchAll(/rgb\([^()]*\)/g)].map((m) => parse(m[0]));
  expect(layers.length).toBeGreaterThanOrEqual(2);
  for (const l of layers) {
    expect(ratio(ok, over(l, [255, 255, 255, 1]))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(ok, over(l, [0, 0, 0, 1]))).toBeGreaterThanOrEqual(4.5);
  }
});

/* The labs room has its own accent: told apart from Chợ (cyan) and Xưởng (amber) at a glance, and never read as mint
   (owned), lime (Xu) or the magenta of errors. A cold blue, not a pink or a pastel. */
it('the labs accent is its own cold indigo, at least 30° of hue from cyan, amber, mint, lime and magenta', () => {
  const t = decls(ruleBody(':root'));
  const labs = ROOM_ACCENTS.labs.rgb;
  for (const other of [ROOM_ACCENTS.market.rgb, ROOM_ACCENTS.workshop.rgb, t['--ok-rgb']!, t['--xu-rgb']!, t['--alert-rgb']!]) {
    expect(hueGap(labs, other), other).toBeGreaterThanOrEqual(30);
  }
  // Blue, not violet or pink: hue between 220° and 240°.
  expect(hue(labs)).toBeGreaterThanOrEqual(220);
  expect(hue(labs)).toBeLessThanOrEqual(240);
  // Not a pastel: the weakest channel is at most half the strongest.
  const ch = labs.split(' ').map(Number);
  expect(Math.min(...ch) / Math.max(...ch)).toBeLessThanOrEqual(0.5);
});

it('labs: owned marks use mint; the buy button keeps lime', () => {
  const labs = read('labs/labs.css');
  expect(labs.match(/\.lab-state--ok\s*\{([^}]*)\}/)![1]).toContain('var(--ok)');
  expect(ruleBody('.hud-light--ok')).toContain('var(--ok)');
  expect(ruleBody('.hud-light--ok')).not.toContain('--xu');
  expect(read('labs/LabFoot.tsx')).toContain('<Button variant="buy"');
});

/* The breeding room has its own accent: an ultraviolet told apart from Chợ (cyan), Xưởng (amber) and Thí nghiệm (indigo)
   at a glance, never read as mint (ready), lime (Xu) or the magenta of errors. Violet, not pink, not a pastel. */
it('the breeding accent is its own ultraviolet, at least 30° of hue from cyan, amber, indigo, mint, lime and magenta', () => {
  const t = decls(ruleBody(':root'));
  const breeding = ROOM_ACCENTS.breeding.rgb;
  const others = [ROOM_ACCENTS.market.rgb, ROOM_ACCENTS.workshop.rgb, ROOM_ACCENTS.labs.rgb, t['--ok-rgb']!, t['--xu-rgb']!, t['--alert-rgb']!];
  for (const other of others) expect(hueGap(breeding, other), other).toBeGreaterThanOrEqual(30);
  // Violet, not blue and not pink: hue between 262° and 290°.
  expect(hue(breeding)).toBeGreaterThanOrEqual(262);
  expect(hue(breeding)).toBeLessThanOrEqual(290);
  // Not a pastel: the weakest channel is at most half the strongest.
  const ch = breeding.split(' ').map(Number);
  expect(Math.min(...ch) / Math.max(...ch)).toBeLessThanOrEqual(0.5);
});

/* A locked option chip looks like a disabled kit button: the same opaque hatch plate and the same grey label (5.9:1). */
it('a locked option chip uses the disabled button plate and label colour; a picked one uses the accent and its ink', () => {
  expect(decls(ruleBody('.hud-opt:disabled::before')).background).toBe(decls(ruleBody('.hud-btn:disabled::before')).background);
  expect(decls(ruleBody('.hud-opt:disabled')).color).toBe(decls(ruleBody('.hud-btn:disabled')).color);
  expect(decls(ruleBody(".hud-opt[aria-pressed='true']")).color).toBe('var(--hud-ink)');
  expect(decls(ruleBody(".hud-opt[aria-pressed='true']::before")).background).toBe('var(--hud)');
  expect(decls(ruleBody('.hud-opt'))['min-height']).toBe('48px');
  // A price on a plain chip is lime (Xu); on a picked or locked chip it takes the label colour.
  expect(decls(ruleBody('.hud-opt-price')).color).toBe('var(--xu)');
  expect(ruleBody(".hud-opt[aria-pressed='true'] .hud-opt-price, .hud-opt:disabled .hud-opt-price")).toContain('color: inherit');
});

it('breeding: ready marks use mint; the first-discoverer badge is a lime reward; "Bắt đầu" is the room accent', () => {
  const breeding = read('breeding/breeding.css');
  expect(breeding.match(/\.brd-incub-time--done\s*\{([^}]*)\}/)![1]).toContain('var(--ok)');
  expect(ruleBody('.hud-incub--done')).toContain('var(--ok)');
  expect(breeding.match(/\.brd-badge--first\s*\{([^}]*)\}/)![1]).toContain('background: var(--xu)');
  expect(read('breeding/BreedingPanel.tsx')).toContain('<Button variant="primary"');
});

/* ---------- The archive (Codex and Bảng tuần hoàn) ---------- */

/** HSV saturation of "R G B": 0 for a grey, 1 for a pure colour. */
function saturation(c: string): number {
  const ch = c.split(' ').map(Number);
  const max = Math.max(...ch);
  return max === 0 ? 0 : (max - Math.min(...ch)) / max;
}
/*
 * Two colours read as different at a glance when their hues are 30° apart, OR when one is a near-neutral and the other a
 * clear colour (saturations 0.35 apart). The hue of a near-grey says little, so a hue gap alone would be the wrong test
 * for a low-saturation accent.
 */
const distinct = (a: string, b: string) => hueGap(a, b) >= 30 || Math.abs(saturation(a) - saturation(b)) >= 0.35;

it('the archive accent is an ice silver: a near-neutral, told apart from every other accent, mint, lime and magenta', () => {
  const t = decls(ruleBody(':root'));
  const codex = ROOM_ACCENTS.codex.rgb;
  const others = [ROOM_ACCENTS.market.rgb, ROOM_ACCENTS.workshop.rgb, ROOM_ACCENTS.labs.rgb, ROOM_ACCENTS.breeding.rgb, t['--ok-rgb']!, t['--xu-rgb']!, t['--alert-rgb']!];
  for (const other of others) expect(distinct(codex, other), other).toBe(true);
  // Near-neutral, not a pastel tint: saturation at most 0.15, and light (its brightest channel at least 200).
  expect(saturation(codex)).toBeLessThanOrEqual(0.15);
  expect(Math.max(...codex.split(' ').map(Number))).toBeGreaterThanOrEqual(200);
  // The coloured accents it is told apart from by saturation stay clear colours (0.5 or more).
  for (const room of ['market', 'workshop', 'labs', 'breeding'] as const) expect(saturation(ROOM_ACCENTS[room].rgb), room).toBeGreaterThanOrEqual(0.5);
  // The predicate is not vacuous: indigo and cyan are within 30° of the silver's hue, so saturation is what parts them.
  expect(hueGap(codex, ROOM_ACCENTS.labs.rgb)).toBeLessThan(30);
  expect(hueGap(codex, ROOM_ACCENTS.market.rgb)).toBeLessThan(30);
  // A pastel tint of the indigo would fail: hue 232°, saturation 0.3.
  expect(distinct('170 183 245', ROOM_ACCENTS.labs.rgb)).toBe(false);
});

/*
 * Periodic table cells: the block tint over the opaque well. A lit (owned) cell's label is --fg, also on hover; a dim
 * cell's label is --fg-soft. Each holds 4.5:1 on every block colour.
 */
it('every periodic table cell label holds 4.5:1 on its block-coloured fill, lit, hovered and dim', () => {
  const css = read('codex/codex.css');
  const rule = (sel: string) => {
    const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const body = css.match(new RegExp(`(^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`))?.[2];
    if (body === undefined) throw new Error(`no rule ${sel} in codex.css`);
    return decls(body);
  };
  const t = decls(ruleBody(':root'));
  const well = parse(`rgb(${t['--well-rgb']})`);
  const alphaOf = (bg: string) => Number(bg.match(/rgb\(var\(--cell-rgb\) \/ ([\d.]+)\)/)![1]);
  const dim = rule('.cdx-cell');
  const lit = rule('.cdx-cell--live');
  const hover = rule('.cdx-cell--live:hover');
  expect(dim.background).toMatch(/, var\(--well\)$/);
  expect(lit.background).toMatch(/, var\(--well\)$/);
  const blocks = ['s', 'p', 'd', 'f'].map((b) => rule(`.cdx-cell[data-block='${b}']`)['--cell-rgb']!);
  expect(new Set(blocks).size).toBe(4);
  const fg = parse(resolve(lit.color!, t)).slice(0, 3).join(' ');
  const soft = parse(resolve(dim.color!, t)).slice(0, 3).join(' ');
  for (const cell of blocks) {
    const [r, g, b] = cell.split(' ').map(Number) as [number, number, number];
    for (const [label, bg, text] of [['lit', lit.background!, fg], ['hover', hover.background!, fg], ['dim', dim.background!, soft]] as const) {
      expect(ratio(text, over([r, g, b, alphaOf(bg)], well)), `${cell} ${label}`).toBeGreaterThanOrEqual(4.5);
    }
    // A block colour is never Xu lime, "enough" mint or the magenta of errors.
    for (const reserved of [t['--xu-rgb']!, t['--ok-rgb']!, t['--alert-rgb']!]) expect(hueGap(cell, reserved), `${cell} vs ${reserved}`).toBeGreaterThanOrEqual(30);
  }
});
