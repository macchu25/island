// Draws the Chợ night-market scene (style 4, sci-fi) as two SVG files, no image editor involved:
//   apps/web/public/assets/rooms/market/backdrop.svg  1600 x 900, behind the room from 640 px wide
//   apps/web/public/assets/rooms/market/band.svg       800 x 330, the strip at the top of the room on a phone
// Run: node art/svg/market-scene.mjs   (seeded, so the output is the same on every run)
// The centre stays dark and calm: the stalls and crates sit there. No text in the picture.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../apps/web/public/assets/rooms/market/', import.meta.url));
const CY = '#22E3F5';
const LIME = '#B6F23A';
const MG = '#F52E9C';
const f = (n) => Math.round(n * 10) / 10;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function stars(r, n, w, h) {
  return Array.from({ length: n }, () => {
    const s = r();
    return `<circle cx="${f(r() * w)}" cy="${f(r() * h)}" r="${f(0.5 + s * 1.3)}" fill="#DDF6FF" opacity="${f(0.25 + s * 0.65)}"/>`;
  }).join('');
}

/** Distant towers along the horizon with lit windows. Taller towards the sides, so the middle stays quiet. */
function skyline(r, w, horizon, maxH, { fill = '#0E1828', windows = true, step = 6 } = {}) {
  const out = [];
  let x = -10;
  while (x < w + 10) {
    const tw = 22 + r() * 46;
    const edge = Math.abs(x + tw / 2 - w / 2) / (w / 2); // 0 centre .. 1 side
    const h = maxH * (0.22 + 0.78 * edge ** 1.4) * (0.55 + r() * 0.45);
    out.push(`<rect x="${f(x)}" y="${f(horizon - h)}" width="${f(tw)}" height="${f(h + 2)}" fill="${fill}"/>`);
    if (windows) {
      for (let wy = horizon - h + 6; wy < horizon - 5; wy += step + 1) {
        for (let wx = x + 4; wx < x + tw - 5; wx += step) {
          if (r() > 0.72) out.push(`<rect x="${f(wx)}" y="${f(wy)}" width="2.6" height="1.8" fill="${r() > 0.86 ? LIME : CY}" opacity="${f(0.45 + r() * 0.5)}"/>`);
        }
      }
    }
    if (h > maxH * 0.8 && r() > 0.55) {
      // Antenna with a beacon.
      const ax = x + tw / 2;
      out.push(`<path d="M${f(ax)} ${f(horizon - h)}v-${f(18 + r() * 22)}" stroke="#3A4A5E" stroke-width="1.5"/>`);
    }
    x += tw + 2 + r() * 8;
  }
  return out.join('');
}

/** Perspective grid floor from the horizon to the bottom edge, vanishing at (vx, horizon). */
function grid(w, h, horizon, vx, cols, rows, opacity) {
  const out = [];
  const depth = h - horizon;
  for (let i = -cols; i <= cols; i++) {
    const bx = vx + i * (w / cols) * 1.4;
    out.push(`M${f(vx + (bx - vx) * 0.04)} ${f(horizon + depth * 0.04)}L${f(bx)} ${h}`);
  }
  for (let j = 1; j <= rows; j++) {
    const y = horizon + depth * (j / rows) ** 1.9;
    out.push(`M0 ${f(y)}H${w}`);
  }
  return `<path d="${out.join('')}" stroke="${CY}" stroke-width="1" opacity="${opacity}" fill="none"/>`;
}

/** A neon edge: a wide faint stroke under a thin bright one (a glow without an SVG filter). */
const neon = (d, color = CY, width = 2, glow = 0.16) =>
  `<path d="${d}" stroke="${color}" stroke-width="${width * 5}" opacity="${glow}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<path d="${d}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

const hex = (cx, cy, r) => {
  const p = [0, 1, 2, 3, 4, 5].map((i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`;
  });
  return `M${p.join('L')}Z`;
};

/** A side stall: a dark box with a lit roof edge and a row of display cells. */
function stall(x, y, w, h, depth, accent) {
  const roof = `M${x - 8} ${y}H${x + w + 8}L${x + w + 8 + depth} ${y - depth * 0.5}H${x - 8 + depth}Z`;
  const cells = Array.from({ length: Math.floor((w - 20) / 26) }, (_, i) =>
    `<rect x="${x + 12 + i * 26}" y="${y + 20}" width="18" height="18" fill="none" stroke="${i % 3 === 1 ? LIME : CY}" stroke-width="1.5" opacity=".7"/>` +
    `<rect x="${x + 17 + i * 26}" y="${y + 25}" width="8" height="8" fill="${i % 3 === 1 ? LIME : CY}" opacity=".45"/>`).join('');
  return `<g>
<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#body)"/>
<path d="M${x + w} ${y}L${x + w + depth} ${y - depth * 0.5}V${y + h - depth * 0.5}L${x + w} ${y + h}Z" fill="#121A25"/>
<path d="${roof}" fill="#2A3647"/>
<rect x="${x + 6}" y="${y + 12}" width="${w - 12}" height="34" fill="#08131D" stroke="${CY}" stroke-opacity=".45"/>
${cells}
${neon(`M${x - 8} ${y}H${x + w + 8}L${x + w + 8 + depth} ${y - depth * 0.5}`, accent, 2)}
${neon(`M${x} ${y + h - 14}H${x + w}`, accent, 1.6, 0.12)}
</g>`;
}

function backdrop() {
  const W = 1600, H = 900, HZ = 430;
  const r = rng(41);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="${HZ}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#04070D"/><stop offset=".65" stop-color="#0B1322"/><stop offset="1" stop-color="#12283A"/></linearGradient>
<linearGradient id="floor" x1="0" y1="${HZ}" x2="0" y2="${H}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1A2636"/><stop offset=".35" stop-color="#121A26"/><stop offset="1" stop-color="#0A1018"/></linearGradient>
<linearGradient id="haze" x1="0" y1="${HZ - 70}" x2="0" y2="${HZ + 120}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${CY}" stop-opacity="0"/><stop offset=".37" stop-color="${CY}" stop-opacity=".13"/><stop offset=".4" stop-color="#0E1A28" stop-opacity=".75"/><stop offset="1" stop-color="#0E1A28" stop-opacity="0"/></linearGradient>
<linearGradient id="body" x1="0" x2="1"><stop offset="0" stop-color="#253142"/><stop offset="1" stop-color="#18212D"/></linearGradient>
<linearGradient id="beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${CY}" stop-opacity=".3"/><stop offset="1" stop-color="${CY}" stop-opacity="0"/></linearGradient>
<radialGradient id="pool"><stop offset="0" stop-color="${CY}" stop-opacity=".32"/><stop offset="1" stop-color="${CY}" stop-opacity="0"/></radialGradient>
<radialGradient id="limePool"><stop offset="0" stop-color="${LIME}" stop-opacity=".28"/><stop offset="1" stop-color="${LIME}" stop-opacity="0"/></radialGradient>
<radialGradient id="moonGlow"><stop offset="0" stop-color="#DDF6FF" stop-opacity=".35"/><stop offset="1" stop-color="#DDF6FF" stop-opacity="0"/></radialGradient>
<radialGradient id="calm"><stop offset="0" stop-color="#070B12" stop-opacity=".78"/><stop offset=".6" stop-color="#070B12" stop-opacity=".42"/><stop offset="1" stop-color="#070B12" stop-opacity="0"/></radialGradient>
<linearGradient id="vignette" x1="0" x2="1"><stop offset="0" stop-color="#03060B" stop-opacity=".55"/><stop offset=".18" stop-color="#03060B" stop-opacity="0"/><stop offset=".82" stop-color="#03060B" stop-opacity="0"/><stop offset="1" stop-color="#03060B" stop-opacity=".55"/></linearGradient>
</defs>
<rect width="${W}" height="${HZ + 2}" fill="url(#sky)"/>
${stars(r, 170, W, HZ - 90)}
<circle cx="1340" cy="118" r="90" fill="url(#moonGlow)"/><circle cx="1340" cy="118" r="26" fill="#CFEFF8"/><circle cx="1352" cy="111" r="23.5" fill="#070C18"/>
${skyline(r, W, HZ - 8, 150, { fill: '#0B1523', windows: false })}
${skyline(r, W, HZ, 118)}
<circle cx="214" cy="${HZ - 196}" r="2.4" fill="${MG}"/><circle cx="214" cy="${HZ - 196}" r="7" fill="${MG}" opacity=".25"/>
<circle cx="1452" cy="${HZ - 182}" r="2.4" fill="${MG}"/><circle cx="1452" cy="${HZ - 182}" r="7" fill="${MG}" opacity=".25"/>
<rect y="${HZ}" width="${W}" height="${H - HZ}" fill="url(#floor)"/>
${grid(W, H, HZ, 800, 16, 15, 0.15)}
<rect y="${HZ - 70}" width="${W}" height="190" fill="url(#haze)"/>
${neon(`M0 ${HZ}H${W}`, CY, 1.6, 0.14)}
<ellipse cx="190" cy="600" rx="220" ry="40" fill="url(#pool)"/>
${stall(70, 470, 230, 120, 40, CY)}
<ellipse cx="1430" cy="610" rx="230" ry="42" fill="url(#pool)"/>
${stall(1290, 480, 220, 116, 40, CY)}
<path d="M1370 300 L1336 264 H1500 L1466 300Z" fill="url(#beam)" opacity=".7" transform="rotate(180 1418 282)"/>
<g>${neon('M1340 214 H1500 L1478 262 H1318Z', CY, 2)}<path d="M1340 214 H1500 L1478 262 H1318Z" fill="${CY}" opacity=".1"/>
${neon(hex(1409, 238, 14), LIME, 2.4, 0.2)}<path d="${hex(1409, 238, 6.5)}" fill="${LIME}"/></g>
<path d="M1418 300 V362" stroke="#3A4A5E" stroke-width="3"/>
<ellipse cx="420" cy="828" rx="150" ry="34" fill="url(#pool)"/>
<path d="M412 830 L405 560 H435 L428 830Z" fill="#1B2533" stroke="#3A4A5E"/>
${neon('M420 572 V818', CY, 3, 0.18)}
<path d="M402 560 L420 540 L438 560Z" fill="#2A3647"/><circle cx="420" cy="550" r="4.5" fill="${LIME}"/><circle cx="420" cy="550" r="12" fill="${LIME}" opacity=".22"/>
<ellipse cx="1190" cy="842" rx="110" ry="26" fill="url(#limePool)"/>
<path d="M1158 800 V842 A32 9 0 0 0 1222 842 V800Z" fill="#1B2533"/><ellipse cx="1190" cy="800" rx="32" ry="9" fill="#2A3647"/>
${neon('M1158 800 A32 9 0 0 0 1222 800 A32 9 0 0 0 1158 800', LIME, 2.2, 0.18)}
<path d="M1190 690 L1214 738 L1190 782 L1166 738Z" fill="${CY}" fill-opacity=".3"/>${neon('M1190 690 L1214 738 L1190 782 L1166 738Z', '#7FF3FF', 2, 0.18)}<path d="M1190 690 L1197 738 L1190 782" stroke="#BFFAFF" stroke-width="1.4" fill="none"/>
${Array.from({ length: 40 }, () => {
    const x = r() * W, y = HZ + 30 + r() * (H - HZ - 40);
    if (Math.abs(x - 800) < 520 && y < 800) return '';
    return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(1.2 + r() * 1.4)}" fill="${r() > 0.7 ? LIME : CY}" opacity=".55"/>`;
  }).join('')}
<ellipse cx="800" cy="580" rx="700" ry="420" fill="url(#calm)"/>
<rect width="${W}" height="${H}" fill="url(#vignette)"/>
</svg>
`;
}

function band() {
  const W = 800, H = 330, HZ = 236;
  const r = rng(7);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="${HZ}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#04070D"/><stop offset=".6" stop-color="#0B1322"/><stop offset="1" stop-color="#12283A"/></linearGradient>
<linearGradient id="floor" x1="0" y1="${HZ}" x2="0" y2="${H}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1A2636"/><stop offset="1" stop-color="#0E1622"/></linearGradient>
<linearGradient id="haze" x1="0" y1="${HZ - 50}" x2="0" y2="${HZ + 60}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${CY}" stop-opacity="0"/><stop offset=".45" stop-color="${CY}" stop-opacity=".13"/><stop offset=".48" stop-color="#0E1A28" stop-opacity=".7"/><stop offset="1" stop-color="#0E1A28" stop-opacity="0"/></linearGradient>
<linearGradient id="beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${CY}" stop-opacity=".3"/><stop offset="1" stop-color="${CY}" stop-opacity="0"/></linearGradient>
<radialGradient id="moonGlow"><stop offset="0" stop-color="#DDF6FF" stop-opacity=".35"/><stop offset="1" stop-color="#DDF6FF" stop-opacity="0"/></radialGradient>
</defs>
<rect width="${W}" height="${HZ + 2}" fill="url(#sky)"/>
${stars(r, 90, W, HZ - 70)}
<circle cx="140" cy="70" r="60" fill="url(#moonGlow)"/><circle cx="140" cy="70" r="17" fill="#CFEFF8"/><circle cx="148" cy="65" r="15.5" fill="#070C18"/>
${skyline(r, W, HZ - 6, 120, { fill: '#0B1523', windows: false })}
${skyline(r, W, HZ, 96)}
<circle cx="690" cy="${HZ - 128}" r="2.2" fill="${MG}"/><circle cx="690" cy="${HZ - 128}" r="6" fill="${MG}" opacity=".25"/>
<rect y="${HZ}" width="${W}" height="${H - HZ}" fill="url(#floor)"/>
${grid(W, H + 120, HZ, 400, 12, 10, 0.16)}
<rect y="${HZ - 50}" width="${W}" height="110" fill="url(#haze)"/>
${neon(`M0 ${HZ}H${W}`, CY, 1.4, 0.14)}
<path d="M394 112 L370 86 H498 L474 112Z" fill="url(#beam)" opacity=".6" transform="rotate(180 434 99)"/>
<g>${neon('M386 36 H510 L494 76 H370Z', CY, 1.8)}<path d="M386 36 H510 L494 76 H370Z" fill="${CY}" opacity=".1"/>
${neon(hex(440, 56, 11), LIME, 2.2, 0.2)}<path d="${hex(440, 56, 5)}" fill="${LIME}"/></g>
<path d="M440 112 V150" stroke="#3A4A5E" stroke-width="2.5"/>
</svg>
`;
}

writeFileSync(`${OUT}backdrop.svg`, backdrop());
writeFileSync(`${OUT}band.svg`, band());
console.log('wrote backdrop.svg and band.svg');
