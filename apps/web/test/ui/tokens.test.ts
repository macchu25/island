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
const files = ['ui', 'market'].flatMap((d) => readdirSync(SRC + d).filter((f) => /\.(css|tsx?)$/.test(f)).map((f) => `${d}/${f}`));
const LITERALS = /\b(34 227 245|125 242 252|160 248 255|182 242 58|245 46 156)\b|#(22e3f5|7df2fc|b6f23a|f52e9c)\b|rgb_?\(\s*34[ _]227/gi;

it('no accent, lime or magenta literal outside the channel definitions', () => {
  const found: string[] = [];
  for (const f of files) {
    read(f).split('\n').forEach((line, i) => {
      if (!line.match(LITERALS)) return;
      const definesChannel = f === 'ui/tokens.css' && /^\s*--[a-z-]+-rgb:/.test(line);
      const definesPalette = f === 'ui/RoomShell.tsx' && /^const CYAN: AccentPalette =/.test(line);
      if (!definesChannel && !definesPalette) found.push(`${f}:${i + 1}: ${line.trim()}`);
    });
  }
  expect(found).toEqual([]);
});

it('the accent colours are declared again on the room frame, where RoomShell sets the channels', () => {
  const block = read('ui/tokens.css').match(/:root,\s*\.room-frame\s*\{([^}]*)\}/)?.[1] ?? '';
  for (const token of ['--hud:', '--hud-bright:', '--line:', '--line-strong:']) expect(block).toContain(token);
});

it('the market keeps cyan, and the CSS default matches it', () => {
  expect(ROOM_ACCENTS.market.rgb).toBe('34 227 245');
  expect(read('ui/tokens.css')).toContain(`--hud-rgb: ${ROOM_ACCENTS.market.rgb};`);
});
