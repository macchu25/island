// Parses an OpenGameArt content page: title, submitter, licences, notice, attached files.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeHtml(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

const text = (html) => decodeHtml(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** The HTML of one Drupal field block, from its class name to the end of its items. */
function field(html, name) {
  const i = html.indexOf(`field-name-${name} `);
  if (i < 0) return '';
  const rest = html.slice(i);
  const next = rest.indexOf('<div class="field field-name-');
  return next > 0 ? rest.slice(0, next) : rest;
}

export function parseOgaPage(html) {
  const title = text((html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').replace(/\s*\|\s*OpenGameArt\.org\s*$/, '');
  const author = text((field(html, 'author-submitter').match(/<span class='username'>([\s\S]*?)<\/span>/) || [])[1] || '');
  const licenses = [...field(html, 'field-art-licenses').matchAll(/license-name'>([^<]+)</g)].map((m) => text(m[1]));
  const tags = [...field(html, 'field-art-tags').matchAll(/datatype="">([^<]+)</g)].map((m) => text(m[1]));
  const noticeBlock = field(html, 'field-copyright-notice');
  const notice = text((noticeBlock.match(/field-item even">([\s\S]*)$/) || [])[1] || '');
  const files = [...field(html, 'field-art-files').matchAll(/<a href="(https:\/\/opengameart\.org\/sites\/default\/files\/[^"]+)"/g)].map((m) => decodeHtml(m[1]));
  return { title, author, licenses, tags, notice, files };
}

const norm = (s) => decodeURIComponent(s).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

/** True when the credited author matches the page's submitter or its notice. */
export function authorMatches(author, page) {
  const a = norm(author);
  const sub = norm(page.author);
  return (sub && (a.includes(sub) || sub.includes(a))) || norm(page.notice).includes(a);
}

export function sameUrl(a, b) {
  return norm(a) === norm(b);
}
