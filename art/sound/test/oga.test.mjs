import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseOgaPage, authorMatches, sameUrl, decodeHtml } from '../lib/oga.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const page = (slug) => parseOgaPage(readFileSync(join(here, 'fixtures', `oga-${slug}.html`), 'utf8'));

describe('parseOgaPage', () => {
  it('reads title, submitter, every licence, the notice and the attached files of a multi-licence page', () => {
    const p = page('glass-bell-sounds');
    expect(p.title).toBe('Glass Bell Sounds');
    expect(p.author).toBe('Varkalandar');
    expect(p.licenses).toEqual(['CC-BY 3.0', 'CC-BY-SA 3.0', 'OGA-BY 3.0']);
    expect(p.notice).toContain('Hansjörg Malthaner');
    expect(p.files).toHaveLength(7);
    expect(p.files[0]).toBe('https://opengameart.org/sites/default/files/hjm-glass_bell_1.wav');
  });

  it('lists only the File(s) field, not the preview image', () => {
    const p = page('coins-sounds');
    expect(p.licenses).toEqual(['CC-BY 3.0']);
    expect(p.files).toEqual(['https://opengameart.org/sites/default/files/Coins%20sounds%20%5BOGG%5D.zip']);
  });
});

describe('licence gate helpers', () => {
  it('matches the credited author against the submitter or the notice', () => {
    const glass = page('glass-bell-sounds');
    expect(authorMatches('Hansjörg Malthaner', glass)).toBe(true); // in the notice
    expect(authorMatches('Varkalandar', glass)).toBe(true); // the submitter
    expect(authorMatches('Someone Else', glass)).toBe(false);
    const coins = page('coins-sounds');
    expect(authorMatches('Jesús Lastra (jalastram)', coins)).toBe(true); // contains the submitter
  });

  it('treats a percent-encoded URL and its decoded form as the same file', () => {
    expect(sameUrl(
      'https://opengameart.org/sites/default/files/Coins%20sounds%20%5BOGG%5D.zip',
      'https://opengameart.org/sites/default/files/Coins sounds [OGG].zip',
    )).toBe(true);
    expect(sameUrl(
      'https://opengameart.org/sites/default/files/1_Coins.ogg',
      'https://opengameart.org/sites/default/files/2_Coins.ogg',
    )).toBe(false);
  });

  it('decodes HTML entities', () => {
    expect(decodeHtml('Blacksmith&#039;s Hammer &amp; Anvil')).toBe("Blacksmith's Hammer & Anvil");
  });
});
