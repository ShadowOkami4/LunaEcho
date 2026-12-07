// Generates LunaEcho's logo SVGs (layered, Affinity-friendly) and PNG previews.
// Run from the repo root:  node branding/build.mjs
// Every shape is a plain path/circle/rect with inline presentation attributes;
// the wordmark is hand-built geometry (no font), so it is already outlined.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const r = (n) => Math.round(n * 100) / 100;
const rad = (deg) => (deg * Math.PI) / 180;
const pt = (cx, cy, rr, deg) => [r(cx + rr * Math.cos(rad(deg))), r(cy + rr * Math.sin(rad(deg)))];

// ---------- geometry helpers (all contours clockwise; holes counter-clockwise) ----------
function capsule(x0, y0, x1, y1, h) {
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const dx = (x1 - x0) / len, dy = (y1 - y0) / len;
  const nx = -dy * h, ny = dx * h;
  return `M${r(x0 - nx)},${r(y0 - ny)} L${r(x1 - nx)},${r(y1 - ny)} A${h},${h} 0 0 1 ${r(x1 + nx)},${r(y1 + ny)} L${r(x0 + nx)},${r(y0 + ny)} A${h},${h} 0 0 1 ${r(x0 - nx)},${r(y0 - ny)} Z`;
}
function arcStroke(cx, cy, rc, a0, a1, h) {
  const large = a1 - a0 > 180 ? 1 : 0;
  const [ox0, oy0] = pt(cx, cy, rc + h, a0), [ox1, oy1] = pt(cx, cy, rc + h, a1);
  const [ix0, iy0] = pt(cx, cy, rc - h, a0), [ix1, iy1] = pt(cx, cy, rc - h, a1);
  return `M${ox0},${oy0} A${rc + h},${rc + h} 0 ${large} 1 ${ox1},${oy1} A${h},${h} 0 0 1 ${ix1},${iy1} A${rc - h},${rc - h} 0 ${large} 0 ${ix0},${iy0} A${h},${h} 0 0 1 ${ox0},${oy0} Z`;
}
function ring(cx, cy, rc, h) {
  const R = rc + h, ri = rc - h;
  return `M${r(cx - R)},${cy} A${R},${R} 0 1 1 ${r(cx + R)},${cy} A${R},${R} 0 1 1 ${r(cx - R)},${cy} Z ` +
    `M${r(cx - ri)},${cy} A${ri},${ri} 0 1 0 ${r(cx + ri)},${cy} A${ri},${ri} 0 1 0 ${r(cx - ri)},${cy} Z`;
}
// Region of circle 1 outside circle 2 (a crescent), or inside it (a lens) when keepInside is true.
function crescent(c1x, c1y, r1, c2x, c2y, r2, keepInside = false) {
  const d = Math.hypot(c2x - c1x, c2y - c1y);
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const hh = Math.sqrt(r1 * r1 - a * a);
  const ux = (c2x - c1x) / d, uy = (c2y - c1y) / d;
  const mx = c1x + a * ux, my = c1y + a * uy;
  const P = [r(mx - hh * uy), r(my + hh * ux)], Q = [r(mx + hh * uy), r(my - hh * ux)];
  const ang = (cx, cy, p) => (Math.atan2(p[1] - cy, p[0] - cx) * 180) / Math.PI;
  const pick = (cx, cy, rr, from, to, wantInside, ox, oy, orr) => {
    const t0 = ang(cx, cy, from), t1 = ang(cx, cy, to);
    const cw = (((t1 - t0) % 360) + 360) % 360; // clockwise sweep size
    const mid = pt(cx, cy, rr, t0 + cw / 2);
    const inside = Math.hypot(mid[0] - ox, mid[1] - oy) < orr;
    return inside === wantInside ? { sweep: 1, large: cw > 180 ? 1 : 0 } : { sweep: 0, large: 360 - cw > 180 ? 1 : 0 };
  };
  const s1 = pick(c1x, c1y, r1, P, Q, keepInside, c2x, c2y, r2);
  const s2 = pick(c2x, c2y, r2, Q, P, true, c1x, c1y, r1);
  return `M${P[0]},${P[1]} A${r1},${r1} 0 ${s1.large} ${s1.sweep} ${Q[0]},${Q[1]} A${r2},${r2} 0 ${s2.large} ${s2.sweep} ${P[0]},${P[1]} Z`;
}
function sparkle(cx, cy, s) {
  const k = s * 0.16;
  return `M${cx},${r(cy - s)} C${r(cx + k)},${r(cy - k)} ${r(cx + k)},${r(cy - k)} ${r(cx + s)},${cy} C${r(cx + k)},${r(cy + k)} ${r(cx + k)},${r(cy + k)} ${cx},${r(cy + s)} C${r(cx - k)},${r(cy + k)} ${r(cx - k)},${r(cy + k)} ${r(cx - s)},${cy} C${r(cx - k)},${r(cy - k)} ${r(cx - k)},${r(cy - k)} ${cx},${r(cy - s)} Z`;
}

// ---------- palettes ----------
const PALETTES = {
  dark: { tile: ['#211B4A', '#120E2B'], bg: ['#211B4A', '#120E2B'], ink: '#FFFFFF', grad: ['#FF9AD0', '#B9A2FF', '#86D0FF'], glow: '#B9A2FF', sub: '#C9C2EE', line: '#0B0820' },
  light: { tile: ['#FBF8FF', '#E4DCFF'], bg: ['#FFFFFF', '#F4F1FF'], ink: '#1E1A3D', grad: ['#E0559F', '#8B6CF0', '#3E9BE8'], glow: '#8B6CF0', sub: '#5B567A', line: '#1E1A3D' },
};

// ---------- wordmark (baseline y=0, cap height 112, x-height 80, stroke 24) ----------
const W = 24, H = W / 2, RC = 28;
const LETTERS = {
  L: { adv: 64, d: (x) => [capsule(x + 12, -100, x + 12, -12, H), capsule(x + 12, -12, x + 52, -12, H)] },
  u: { adv: 80, d: (x) => [capsule(x + 12, -68, x + 12, -40, H), arcStroke(x + 40, -40, RC, 0, 180, H), capsule(x + 68, -68, x + 68, -12, H)] },
  n: { adv: 80, d: (x) => [capsule(x + 12, -68, x + 12, -12, H), arcStroke(x + 40, -40, RC, 180, 360, H), capsule(x + 68, -40, x + 68, -12, H)] },
  a: { adv: 80, d: (x) => [ring(x + 40, -40, RC, H), capsule(x + 68, -68, x + 68, -12, H)] },
  E: { adv: 70, d: (x) => [capsule(x + 12, -100, x + 12, -12, H), capsule(x + 12, -100, x + 58, -100, H), capsule(x + 12, -56, x + 50, -56, H), capsule(x + 12, -12, x + 58, -12, H)] },
  c: { adv: 74, d: (x) => [arcStroke(x + 40, -40, RC, 45, 315, H)] },
  h: { adv: 80, d: (x) => [capsule(x + 12, -100, x + 12, -12, H), arcStroke(x + 40, -40, RC, 180, 360, H), capsule(x + 68, -40, x + 68, -12, H)] },
  o: { adv: 80, d: (x) => [ring(x + 40, -40, RC, H)] },
};
const GAP = 14;
function wordWidth(word) { return [...word].reduce((w, ch) => w + LETTERS[ch].adv, 0) + GAP * (word.length - 1); }
function wordPaths(word, x0, fill, idPrefix) {
  let x = x0; const out = [];
  [...word].forEach((ch, i) => {
    out.push(`<path id="${idPrefix}-${i + 1}-${ch}" fill="${fill}" fill-rule="nonzero" d="${LETTERS[ch].d(x).join(' ')}"/>`);
    x += LETTERS[ch].adv + GAP;
  });
  return { svg: out.join('\n      '), end: x - GAP };
}

// ---------- concept marks, drawn in a 512 x 512 space ----------
const defsFor = (p, id) => `
    <linearGradient id="${id}-grad" gradientUnits="userSpaceOnUse" x1="96" y1="96" x2="432" y2="416">
      <stop offset="0" stop-color="${p.grad[0]}"/><stop offset="0.5" stop-color="${p.grad[1]}"/><stop offset="1" stop-color="${p.grad[2]}"/>
    </linearGradient>
    <radialGradient id="${id}-glow" gradientUnits="userSpaceOnUse" cx="240" cy="256" r="230">
      <stop offset="0" stop-color="${p.glow}" stop-opacity="0.38"/><stop offset="1" stop-color="${p.glow}" stop-opacity="0"/>
    </radialGradient>`;

const MARKS = {
  // A: a crescent moon sending out echo ripples.
  crescentEcho(p, id) {
    const cx = 200, cy = 256;
    return {
      glow: `<circle id="${id}-glow-disc" cx="240" cy="256" r="230" fill="url(#${id}-glow)"/>`,
      body: `
      <path id="${id}-moon" fill="url(#${id}-grad)" d="${crescent(cx, cy, 150, cx + 62, cy - 44, 124)}"/>
      <path id="${id}-echo-1" fill="url(#${id}-grad)" d="${arcStroke(cx, cy, 196, -42, 42, 18)}"/>
      <path id="${id}-echo-2" fill="url(#${id}-grad)" fill-opacity="0.7" d="${arcStroke(cx, cy, 242, -34, 34, 15)}"/>
      <path id="${id}-star" fill="${p.ink}" d="${sparkle(268, 218, 34)}"/>`,
    };
  },
  // B: the mascot cat, flattened into a geometric head with an orbit ring.
  moonCat: (p, id) => cat(p, id, {}),
  // B3 a/b/c: B with small nods to the original cat (inner ears, open shiny eyes, ":3" with tongue).
  catEarsTongue: (p, id) => cat(p, id, { innerEars: true, tongue: true }),
  // B4: B3a with reworked ears: curved, taller, rounded tips, a proper pink inner ear.
  catSoftEars: (p, id) => cat(p, id, { innerEars: true, tongue: true, softEars: 'soft' }),
  // B5: ear options for B3a.
  earsTall: (p, id) => cat(p, id, { innerEars: true, tongue: true, softEars: 'tall' }),
  earsPointy: (p, id) => cat(p, id, { innerEars: true, tongue: true, softEars: 'pointy' }),
  earsTilted: (p, id) => cat(p, id, { innerEars: true, tongue: true, softEars: 'tilted' }),
  earsKitten: (p, id) => cat(p, id, { innerEars: true, tongue: true, softEars: 'kitten' }),
  // Final: B3a with the slightly larger kitten ears.
  catFinal: (p, id) => cat(p, id, { innerEars: true, tongue: true, softEars: 'kittenPlus' }),
  catOpenEyes: (p, id) => cat(p, id, { innerEars: true, tongue: true, openEyes: true }),
  catEyesOnly: (p, id) => cat(p, id, { openEyes: true }),
  // B2: Moon Cat nudged toward the original mascot: white face, pink inner ears,
  // round eyes with highlights, a ":3" mouth with tongue, a dark outline and a planet-coloured lower band.
  moonCatOg(p, id) {
    const earL = 'M138,232 L150,82 L242,158 Z', earR = 'M374,232 L362,82 L270,158 Z';
    const face = { cx: 256, cy: 288, r: 140 };
    const orbit = 'translate(256,322) rotate(-24)';
    const front = 'M-236,0 A236,52 0 0 0 236,0';
    return {
      glow: `<circle id="${id}-glow-disc" cx="256" cy="270" r="236" fill="url(#${id}-glow)"/>`,
      body: `
      <g id="${id}-orbit-back-group" transform="${orbit}">
        <ellipse id="${id}-orbit-back-outline" cx="0" cy="0" rx="236" ry="52" fill="none" stroke="${p.line}" stroke-width="30"/>
        <ellipse id="${id}-orbit-back" cx="0" cy="0" rx="236" ry="52" fill="none" stroke="url(#${id}-grad)" stroke-width="16"/>
      </g>
      <g id="${id}-outline" fill="${p.line}" stroke="${p.line}" stroke-linejoin="round">
        <path id="${id}-outline-ear-left" stroke-width="50" d="${earL}"/>
        <path id="${id}-outline-ear-right" stroke-width="50" d="${earR}"/>
        <circle id="${id}-outline-face" cx="${face.cx}" cy="${face.cy}" r="${face.r}" stroke-width="22"/>
      </g>
      <g id="${id}-head">
        <circle id="${id}-face-planet" cx="${face.cx}" cy="${face.cy}" r="${face.r}" fill="url(#${id}-grad)"/>
        <path id="${id}-ear-left" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="28" stroke-linejoin="round" d="${earL}"/>
        <path id="${id}-ear-right" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="28" stroke-linejoin="round" d="${earR}"/>
        <path id="${id}-ear-left-inner" fill="#FBC6E6" stroke="#FBC6E6" stroke-width="14" stroke-linejoin="round" d="M164,206 L170,118 L226,166 Z"/>
        <path id="${id}-ear-right-inner" fill="#FBC6E6" stroke="#FBC6E6" stroke-width="14" stroke-linejoin="round" d="M348,206 L342,118 L286,166 Z"/>
        <path id="${id}-face-top" fill="#FFFFFF" d="${crescent(face.cx, face.cy, face.r, 256, 150, 232, true)}"/>
      </g>
      <g id="${id}-features">
        <circle id="${id}-eye-left" cx="204" cy="268" r="30" fill="${p.line}"/>
        <circle id="${id}-eye-right" cx="308" cy="268" r="30" fill="${p.line}"/>
        <circle id="${id}-eye-left-shine" cx="215" cy="256" r="10" fill="#FFFFFF"/>
        <circle id="${id}-eye-right-shine" cx="319" cy="256" r="10" fill="#FFFFFF"/>
        <path id="${id}-tongue" fill="#FF6F9F" d="M244,326 L268,326 A12,12 0 0 1 244,326 Z"/>
        <path id="${id}-mouth" fill="none" stroke="${p.line}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" d="M228,314 Q242,332 256,318 Q270,332 284,314"/>
      </g>
      <g id="${id}-orbit-front-group" transform="${orbit}">
        <path id="${id}-orbit-front-outline" fill="none" stroke="${p.line}" stroke-width="30" d="${front}"/>
        <path id="${id}-orbit-front" fill="none" stroke="url(#${id}-grad)" stroke-width="16" d="${front}"/>
      </g>`,
    };
  },
  // C: a chat bubble holding a moon, for "a Discord bot that talks back".
  bubbleMoon(p, id) {
    return {
      glow: `<circle id="${id}-glow-disc" cx="256" cy="250" r="230" fill="url(#${id}-glow)"/>`,
      body: `
      <path id="${id}-bubble" fill="url(#${id}-grad)" d="M160,96 H352 A80,80 0 0 1 432,176 V304 A80,80 0 0 1 352,384 H232 L150,444 L164,384 H160 A80,80 0 0 1 80,304 V176 A80,80 0 0 1 160,96 Z"/>
      <path id="${id}-moon" fill="${p.bg[1]}" d="${crescent(244, 240, 96, 286, 212, 80)}"/>
      <path id="${id}-star" fill="${p.bg[1]}" d="${sparkle(346, 168, 26)}"/>`,
    };
  },
};

// Shared drawing for the flat Moon Cat and its small variations.
// Ear shapes, drawn for the left ear; each base tucks under the face circle. The right ear is mirrored.
const EARS = {
  soft: ['M128,238 C118,180 124,122 142,88 C150,72 166,68 180,78 C204,96 224,120 240,152 L206,226 Z',
    'M150,214 C144,172 148,134 160,108 C164,100 172,98 178,104 C196,120 210,140 222,162 L196,222 Z'],
  tall: ['M126,250 C116,190 118,110 132,64 C138,46 156,42 168,52 C200,78 230,110 248,150 L206,230 Z',
    'M146,214 C140,170 142,116 152,86 C156,76 166,74 172,82 C194,104 212,128 226,156 L196,224 Z'],
  pointy: ['M128,240 C126,190 132,140 146,80 L152,66 C156,62 162,62 166,68 C192,98 220,124 240,152 L206,226 Z',
    'M150,212 C148,172 152,134 160,104 L163,96 C166,93 169,94 172,98 C192,120 208,140 222,162 L196,222 Z'],
  tilted: ['M134,236 C116,190 100,130 96,86 C94,70 106,62 120,68 C160,86 206,116 236,150 L206,226 Z',
    'M150,206 C136,172 124,132 120,104 C118,94 126,90 134,94 C164,110 196,134 218,158 L196,220 Z'],
  // The chosen ears: the kitten shape, a bit taller and wider.
  kittenPlus: ['M130,236 C122,194 126,142 142,108 C150,90 170,86 186,96 C210,114 228,136 242,158 L206,226 Z',
    'M154,212 C148,178 150,146 160,124 C166,112 178,110 186,118 C202,132 214,148 224,166 L196,222 Z'],
  kitten: ['M132,232 C126,196 130,150 146,120 C154,104 172,100 186,110 C208,126 226,144 240,160 L206,226 Z',
    'M154,210 C150,180 152,150 162,132 C168,122 178,120 186,128 C202,140 214,154 224,168 L196,222 Z'],
};
const mirrorX = (d) => d.replace(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g, (_, x, y) => `${r(512 - Number(x))},${y}`);
const earPath = (m, style = 'soft') => (m ? mirrorX(EARS[style][0]) : EARS[style][0]);
const innerEarPath = (m, style = 'soft') => (m ? mirrorX(EARS[style][1]) : EARS[style][1]);
function cat(p, id, { innerEars = false, tongue = false, openEyes = false, softEars = false }) {
  const ringBack = `<ellipse id="${id}-orbit-back" cx="0" cy="0" rx="230" ry="58" fill="none" stroke="url(#${id}-grad)" stroke-width="18" stroke-opacity="0.55"/>`;
  const ringFront = `<path id="${id}-orbit-front" fill="none" stroke="url(#${id}-grad)" stroke-width="18" stroke-linecap="round" d="M-230,0 A230,58 0 0 0 230,0"/>`;
  const fc = innerEars || tongue || openEyes ? p.line : p.bg[1]; // feature colour
  const ears = innerEars && softEars ? `
        <path id="${id}-ear-left-inner" fill="#FBD0EA" d="${innerEarPath(false, softEars)}"/>
        <path id="${id}-ear-right-inner" fill="#FBD0EA" d="${innerEarPath(true, softEars)}"/>` : innerEars ? `
        <path id="${id}-ear-left-inner" fill="#FCE1F3" stroke="#FCE1F3" stroke-width="12" stroke-linejoin="round" d="M168,198 L166,126 L214,162 Z"/>
        <path id="${id}-ear-right-inner" fill="#FCE1F3" stroke="#FCE1F3" stroke-width="12" stroke-linejoin="round" d="M344,198 L346,126 L298,162 Z"/>` : '';
  const eyes = openEyes ? `
        <circle id="${id}-eye-left" cx="210" cy="268" r="24" fill="${fc}"/>
        <circle id="${id}-eye-right" cx="302" cy="268" r="24" fill="${fc}"/>
        <circle id="${id}-eye-left-shine" cx="218" cy="259" r="8" fill="#FFFFFF"/>
        <circle id="${id}-eye-right-shine" cx="310" cy="259" r="8" fill="#FFFFFF"/>` : `
        <path id="${id}-eye-left" fill="none" stroke="${fc}" stroke-width="16" stroke-linecap="round" d="M188,276 Q210,250 232,276"/>
        <path id="${id}-eye-right" fill="none" stroke="${fc}" stroke-width="16" stroke-linecap="round" d="M280,276 Q302,250 324,276"/>`;
  const mouth = tongue ? `
        <path id="${id}-tongue" fill="#FF6F9F" d="M242,326 L270,326 A14,14 0 0 1 242,326 Z"/>
        <path id="${id}-mouth" fill="none" stroke="${fc}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" d="M232,316 Q244,334 256,320 Q268,334 280,316"/>` : `
        <path id="${id}-mouth" fill="none" stroke="${fc}" stroke-width="16" stroke-linecap="round" d="M236,322 Q246,334 256,322 Q266,334 276,322"/>`;
  return {
    glow: `<circle id="${id}-glow-disc" cx="256" cy="270" r="230" fill="url(#${id}-glow)"/>`,
    body: `
      <g id="${id}-orbit-back-group" transform="translate(256,300) rotate(-20)">${ringBack}</g>
      <g id="${id}-head">
        ${softEars ? `<path id="${id}-ear-left" fill="url(#${id}-grad)" d="${earPath(false, softEars)}"/>
        <path id="${id}-ear-right" fill="url(#${id}-grad)" d="${earPath(true, softEars)}"/>` : `<path id="${id}-ear-left" fill="url(#${id}-grad)" stroke="url(#${id}-grad)" stroke-width="28" stroke-linejoin="round" d="M150,214 L144,96 L226,158 Z"/>
        <path id="${id}-ear-right" fill="url(#${id}-grad)" stroke="url(#${id}-grad)" stroke-width="28" stroke-linejoin="round" d="M362,214 L368,96 L286,158 Z"/>`}${ears}
        <circle id="${id}-face" cx="256" cy="282" r="138" fill="url(#${id}-grad)"/>
      </g>
      <g id="${id}-features">${eyes}${mouth}
      </g>
      <g id="${id}-orbit-front-group" transform="translate(256,300) rotate(-20)">${ringFront}</g>`,
  };
}
// ---------- monochrome mark: one colour, details knocked out as real holes ----------
// Paths here use only absolute M/L/C/A/Z, one subpath each.
function parsePath(d) {
  const tok = d.match(/[MLCAZ]|-?\d*\.?\d+/g);
  let i = 0; const num = () => Number(tok[i++]);
  const segs = []; let start, cur;
  while (i < tok.length) {
    const c = tok[i++];
    if (c === 'M') { start = cur = [num(), num()]; }
    else if (c === 'L') { const to = [num(), num()]; segs.push({ t: 'L', from: cur, to }); cur = to; }
    else if (c === 'C') { const c1 = [num(), num()], c2 = [num(), num()], to = [num(), num()]; segs.push({ t: 'C', from: cur, c1, c2, to }); cur = to; }
    else if (c === 'A') { const a = [num(), num(), num(), num(), num()], to = [num(), num()]; segs.push({ t: 'A', from: cur, a, to }); cur = to; }
    else if (c === 'Z') { if (cur[0] !== start[0] || cur[1] !== start[1]) segs.push({ t: 'L', from: cur, to: start }); cur = start; }
  }
  return { start, segs };
}
function reversePath(d) {
  const { segs } = parsePath(d);
  const P = (p) => `${r(p[0])},${r(p[1])}`;
  let s = `M${P(segs[segs.length - 1].to)}`;
  for (const g of [...segs].reverse()) {
    if (g.t === 'L') s += ` L${P(g.from)}`;
    else if (g.t === 'C') s += ` C${P(g.c2)} ${P(g.c1)} ${P(g.from)}`;
    else s += ` A${g.a[0]},${g.a[1]} ${g.a[2]} ${g.a[3]} ${1 - g.a[4]} ${P(g.from)}`;
  }
  return s + ' Z';
}
// Sampled outline (arcs are not used in the shapes this is called on).
function samplePath(d, n = 16) {
  const { start, segs } = parsePath(d); const pts = [start];
  for (const g of segs) {
    if (g.t === 'C') for (let k = 1; k <= n; k++) {
      const t = k / n, u = 1 - t;
      pts.push([0, 1].map((j) => u * u * u * g.from[j] + 3 * u * u * t * g.c1[j] + 3 * u * t * t * g.c2[j] + t * t * t * g.to[j]));
    } else pts.push(g.to);
  }
  return pts;
}
const signedArea = (pts) => pts.reduce((s, p, k) => { const q = pts[(k + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const clockwise = (d) => (signedArea(samplePath(d)) > 0 ? d : reversePath(d)); // y-down: positive area = clockwise
const counterClockwise = (d) => (signedArea(samplePath(d)) > 0 ? reversePath(d) : d);
const polyPath = (pts) => `M${pts.map((p) => `${r(p[0])},${r(p[1])}`).join(' L')} Z`;
function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const distToPoly = (p, poly) => Math.min(...poly.map((a, k) => {
  const b = poly[(k + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}));

// The cat's orbit: ellipse rx 230, ry 58, rotated -20 degrees about (256,300), as in cat().
function orbitPoint(t, off) {
  const a = 230, b = 58, th = rad(-20);
  const nx = b * Math.cos(t), ny = a * Math.sin(t), nl = Math.hypot(nx, ny);
  const x = a * Math.cos(t) + (off * nx) / nl, y = b * Math.sin(t) + (off * ny) / nl;
  return [256 + x * Math.cos(th) - y * Math.sin(th), 300 + x * Math.sin(th) + y * Math.cos(th)];
}
function orbitBand(ts, h) {
  return [...ts.map((t) => orbitPoint(t, h)), ...[...ts].reverse().map((t) => orbitPoint(t, -h))];
}

// Points along a chain of quadratic curves: [p0, c, p1, c, p2, ...].
function quadPoints(q, n = 60) {
  const pts = [];
  for (let s = 0; s + 2 < q.length; s += 2) {
    const [a, c, b] = [q[s], q[s + 1], q[s + 2]];
    for (let k = s ? 1 : 0; k <= n; k++) {
      const t = k / n, u = 1 - t;
      pts.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
    }
  }
  return pts;
}
// Outline of a round-capped stroke of half-width h along a line that runs left to right
// (each vertical slice is one interval): top edge left to right, then bottom edge back.
function strokeOutline(pts, h) {
  const xs = pts.map((p) => p[0]), x0 = Math.min(...xs) - h, x1 = Math.max(...xs) + h;
  const top = [], bottom = [];
  for (let x = x0; x <= x1 + 1e-9; x += 0.5) {
    let lo = Infinity, hi = -Infinity;
    for (const [cx, cy] of pts) {
      const dx = Math.abs(x - cx);
      if (dx <= h) { const dy = Math.sqrt(h * h - dx * dx); lo = Math.min(lo, cy - dy); hi = Math.max(hi, cy + dy); }
    }
    if (lo <= hi) { top.push([x, lo]); bottom.push([x, hi]); }
  }
  return polyPath([...top, ...bottom.reverse()]);
}

function monoCat(earStyle) {
  const face = { cx: 256, cy: 282, r: 138 }, ringH = 9, gap = 9;
  const circle = `M${face.cx - face.r},${face.cy} A${face.r},${face.r} 0 1 1 ${face.cx + face.r},${face.cy} A${face.r},${face.r} 0 1 1 ${face.cx - face.r},${face.cy} Z`;
  const ears = [earPath(false, earStyle), earPath(true, earStyle)];
  const holes = [
    counterClockwise(innerEarPath(false, earStyle)), counterClockwise(innerEarPath(true, earStyle)),
    // the same eye and ":3" mouth lines as the colour version, outlined as single holes
    counterClockwise(strokeOutline(quadPoints([[188, 276], [210, 250], [232, 276]]), 8)),
    counterClockwise(strokeOutline(quadPoints([[280, 276], [302, 250], [324, 276]]), 8)),
    counterClockwise(strokeOutline(quadPoints([[232, 316], [244, 334], [256, 320], [268, 334], [280, 316]]), 6)),
  ];
  // A gap around the front of the orbit, cut into the face only (points outside the face are pulled onto its edge).
  const N = 720, front = [];
  for (let k = 0; k <= N / 2; k++) front.push((k / N) * 2 * Math.PI);
  const gapPoly = orbitBand(front, ringH + gap).map(([x, y]) => {
    const dx = x - face.cx, dy = y - face.cy, dd = Math.hypot(dx, dy);
    return dd > face.r ? [face.cx + (dx / dd) * face.r, face.cy + (dy / dd) * face.r] : [x, y];
  });
  // The orbit itself: the whole front half, and the back half only where it clears the head by the gap.
  const earPolys = ears.map((d) => samplePath(d));
  const clear = (p) => Math.hypot(p[0] - face.cx, p[1] - face.cy) > face.r + ringH + gap &&
    earPolys.every((poly) => !pointInPoly(p, poly) && distToPoly(p, poly) > ringH + gap);
  const ts = Array.from({ length: N }, (_, k) => (k / N) * 2 * Math.PI);
  const vis = ts.map((t) => Math.sin(t) >= 0 || clear(orbitPoint(t, 0)));
  const runs = []; const s0 = vis.findIndex((v, k) => v && !vis[(k - 1 + N) % N]);
  for (let k = 0, run = null; k < N; k++) {
    const idx = (s0 + k) % N;
    if (vis[idx]) { (run ??= []).push(ts[idx] + (idx < s0 ? 2 * Math.PI : 0)); } else if (run) { runs.push(run); run = null; }
    if (k === N - 1 && run) runs.push(run);
  }
  const ring = runs.map((run) => clockwise(polyPath(orbitBand(run, ringH))));
  return {
    head: [circle, ...ears.map(clockwise), ...holes, counterClockwise(polyPath(gapPoly))].join(' '), // circle is drawn clockwise; arc holes are reversed already
    ring: ring.join(' '),
  };
}
function monoSvg(color, earStyle) {
  const m = monoCat(earStyle);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg ${ns} width="512" height="512" viewBox="0 0 512 512">
  <title>LunaEcho logo (monochrome)</title>
${layer('mark', 'Mark (one colour)', `<path id="mark-head" fill="${color}" fill-rule="nonzero" d="${m.head}"/>
      <path id="mark-orbit" fill="${color}" fill-rule="nonzero" d="${m.ring}"/>`)}
</svg>
`;
}

const ns = 'xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"';
const layer = (id, label, inner, extra = '') => `  <g id="${id}" inkscape:groupmode="layer" inkscape:label="${label}"${extra}>\n      ${inner}\n  </g>`;

function iconSvg(markName, mode, { tile = true, glow = true } = {}) {
  const p = PALETTES[mode], id = 'mark';
  const m = MARKS[markName](p, id);
  const bg = tile
    ? `<linearGradient id="bg-grad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="512" y2="512"><stop offset="0" stop-color="${p.tile[0]}"/><stop offset="1" stop-color="${p.tile[1]}"/></linearGradient>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg ${ns} width="512" height="512" viewBox="0 0 512 512">
  <title>LunaEcho icon (${mode})</title>
  <defs>${defsFor(p, id)}
    ${bg}
  </defs>
${tile ? layer('background', 'Background', `<rect id="background-tile" x="0" y="0" width="512" height="512" rx="116" ry="116" fill="url(#bg-grad)"/>`) + '\n' : ''}${glow ? layer('mark-glow', 'Mark glow', m.glow) + '\n' : ''}${layer('mark', 'Mark', m.body)}
</svg>
`;
}

// Horizontal lockup: mark + "Luna" (ink) + "Echo" (gradient).
function logoSvg(markName, mode, { editableText = false } = {}) {
  const p = PALETTES[mode], id = 'mark';
  const m = MARKS[markName](p, id);
  const markScale = 0.74, markX = 24, markY = 10;
  const wx = 440, base = 260;
  const luna = wordPaths('Luna', 0, p.ink, 'wordmark-luna');
  const echoX = luna.end + GAP + 6;
  const echo = wordPaths('Echo', echoX, 'url(#word-grad)', 'wordmark-echo');
  const total = echoX + wordWidth('Echo');
  const width = Math.ceil(wx + total + 64), height = 400;
  const word = editableText
    ? `<text id="wordmark-text" x="0" y="0" font-family="Quicksand, Nunito, 'Varela Round', sans-serif" font-weight="700" font-size="150" letter-spacing="2"><tspan id="wordmark-text-luna" fill="${p.ink}">Luna</tspan><tspan id="wordmark-text-echo" fill="url(#word-grad)">Echo</tspan></text>`
    : `<g id="wordmark-luna">\n      ${luna.svg}\n      </g>\n      <g id="wordmark-echo">\n      ${echo.svg}\n      </g>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg ${ns} width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <title>LunaEcho logo (${mode}${editableText ? ', editable text' : ''})</title>
  <defs>${defsFor(p, id)}
    <linearGradient id="word-grad" gradientUnits="userSpaceOnUse" x1="${echoX}" y1="-112" x2="${total}" y2="0">
      <stop offset="0" stop-color="${p.grad[0]}"/><stop offset="0.5" stop-color="${p.grad[1]}"/><stop offset="1" stop-color="${p.grad[2]}"/>
    </linearGradient>
  </defs>
${layer('background', 'Background', `<rect id="background-fill" x="0" y="0" width="${width}" height="${height}" fill="${p.bg[1]}"/>`)}
  <g id="logo-mark" inkscape:groupmode="layer" inkscape:label="Mark" transform="translate(${markX},${markY}) scale(${markScale})">
    <g id="mark-glow">${m.glow}</g>
    <g id="mark">${m.body}
    </g>
  </g>
${layer('wordmark', editableText ? 'Wordmark (live text)' : 'Wordmark (outlined)', word, ` transform="translate(${wx},${base})"`)}
</svg>
`;
}

// ---------- project card (dark): Discord-style chat preview on the left, logo on the right ----------
function mulberry32(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const FONT = "'Segoe UI', Inter, 'Helvetica Neue', Arial, sans-serif";
const txt = (x, y, s, { size = 15, weight = 400, fill = '#DBDEE1', anchor = 'start', extra = '' } = {}) =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${extra}>${s}</text>`;

// The chat window, drawn in its own 600 x 520 space.
function chatWindow() {
  const shadow = [0, 1, 2, 3].map((k) => `<rect x="${-k * 5}" y="${18 - k * 5 + k * 4}" width="${600 + k * 10}" height="${520 + k * 10}" rx="${18 + k * 5}" fill="#000000" fill-opacity="0.13"/>`).join('\n        ');
  const bot = MARKS[CHOSEN](PALETTES.dark, 'avatar');
  return `
      <g id="chat-shadow">
        ${shadow}
      </g>
      <g id="chat-frame">
        <rect x="0" y="0" width="600" height="520" rx="16" fill="#1E1F24" stroke="#FFFFFF" stroke-opacity="0.07" stroke-width="1.5"/>
        <rect x="0" y="0" width="600" height="52" rx="16" fill="#18191D"/>
        <rect x="0" y="36" width="600" height="16" fill="#18191D"/>
        <rect x="0" y="52" width="600" height="1" fill="#FFFFFF" fill-opacity="0.06"/>
        ${txt(22, 34, '#', { size: 22, weight: 600, fill: '#80848E' })}
        ${txt(42, 33, 'general', { size: 17, weight: 700, fill: '#F2F3F5' })}
        <circle cx="540" cy="27" r="3.5" fill="#80848E"/><circle cx="554" cy="27" r="3.5" fill="#80848E"/><circle cx="568" cy="27" r="3.5" fill="#80848E"/>
      </g>
      <g id="chat-message-user">
        <circle cx="36" cy="92" r="20" fill="#F0A35E"/>
        ${txt(36, 99, 'M', { size: 18, weight: 700, fill: '#FFFFFF', anchor: 'middle' })}
        ${txt(72, 88, 'mira', { size: 16, weight: 700, fill: '#F0A35E' })}
        ${txt(112, 88, 'Today at 21:04', { size: 12, fill: '#949BA4' })}
        ${txt(72, 111, 'gg everyone, that raid was wild', { size: 15 })}
      </g>
      <g id="chat-message-bot">
        <circle cx="36" cy="158" r="20" fill="#1B1542"/>
        <g id="bot-avatar" transform="translate(15.5,137.5) scale(0.08)">${bot.body}</g>
        ${txt(72, 154, 'LunaEcho', { size: 16, weight: 700, fill: '#C9B6FF' })}
        <rect x="150" y="141" width="34" height="17" rx="4" fill="#7C5CFF"/>
        ${txt(167, 153.5, 'BOT', { size: 10, weight: 700, fill: '#FFFFFF', anchor: 'middle' })}
        ${txt(192, 154, 'Today at 21:04', { size: 12, fill: '#949BA4' })}
      </g>
      <g id="panel-level">
        <rect x="72" y="166" width="500" height="84" rx="8" fill="#2B2D31"/>
        <rect x="72" y="166" width="4" height="84" rx="2" fill="#FF9AD0"/>
        ${txt(92, 192, 'Level up!', { size: 16, weight: 700, fill: '#F2F3F5' })}
        <path fill="#FF9AD0" d="${sparkle(178, 186, 7)}"/>
        ${txt(92, 214, 'mira reached <tspan font-weight="700" fill="#FF9AD0">level 12</tspan>', { size: 14 })}
        <rect x="92" y="226" width="260" height="10" rx="5" fill="#1E1F22"/>
        <rect x="92" y="226" width="203" height="10" rx="5" fill="url(#bar-grad)"/>
        ${txt(364, 235, '2,340 / 3,000 XP', { size: 12, fill: '#949BA4' })}
        <circle cx="530" cy="208" r="26" fill="url(#badge-grad)"/>
        ${txt(530, 216, '12', { size: 21, weight: 800, fill: '#FFFFFF', anchor: 'middle' })}
      </g>
      <g id="panel-music">
        <rect x="72" y="262" width="500" height="104" rx="8" fill="#2B2D31"/>
        <rect x="72" y="262" width="4" height="104" rx="2" fill="#86D0FF"/>
        <rect x="92" y="276" width="76" height="76" rx="8" fill="url(#art-grad)"/>
        <path fill="#FFFFFF" fill-opacity="0.85" d="${crescent(126, 316, 22, 138, 306, 18)}"/>
        <path fill="#FFFFFF" fill-opacity="0.85" d="${sparkle(150, 294, 6)}"/>
        ${txt(184, 290, 'NOW PLAYING', { size: 11, weight: 700, fill: '#86D0FF', extra: ' letter-spacing="1.2"' })}
        ${txt(184, 311, 'Midnight Drive', { size: 16, weight: 700, fill: '#F2F3F5' })}
        ${txt(184, 330, 'Lofi Moon · requested by mira', { size: 13, fill: '#949BA4' })}
        <rect x="184" y="340" width="250" height="6" rx="3" fill="#1E1F22"/>
        <rect x="184" y="340" width="138" height="6" rx="3" fill="#86D0FF"/>
        <circle cx="322" cy="343" r="6" fill="#FFFFFF"/>
        ${txt(444, 347, '1:42 / 3:10', { size: 12, fill: '#949BA4' })}
        <circle cx="536" cy="300" r="20" fill="#3A3C43"/>
        <rect x="529" y="291" width="5" height="18" rx="1.5" fill="#FFFFFF"/><rect x="538" y="291" width="5" height="18" rx="1.5" fill="#FFFFFF"/>
      </g>
      <g id="panel-automod">
        <rect x="72" y="378" width="500" height="84" rx="8" fill="#2B2D31"/>
        <rect x="72" y="378" width="4" height="84" rx="2" fill="#FF6B81"/>
        <path fill="#FF6B81" d="M104,392 L118,397 V408 C118,417 112,423 104,426 C96,423 90,417 90,408 V397 Z"/>
        <path fill="none" stroke="#2B2D31" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M98,409 L102.5,413.5 L110,404"/>
        ${txt(130, 402, 'AutoMod blocked a message', { size: 15, weight: 700, fill: '#F2F3F5' })}
        ${txt(130, 422, 'spam_bot · Rule: invite links · Timed out for 10 min', { size: 13, fill: '#949BA4' })}
        <rect x="130" y="432" width="236" height="20" rx="5" fill="#1E1F22"/>
        ${txt(140, 446, 'free n1tro &gt;&gt; spam.link/claim', { size: 12, fill: '#6D6F78', extra: ' text-decoration="line-through"' })}
      </g>
      <g id="chat-input">
        <rect x="16" y="474" width="568" height="32" rx="8" fill="#2B2D31"/>
        ${txt(32, 495, 'Message #general', { size: 14, fill: '#6D6F78' })}
      </g>
      <g id="float-xp" transform="rotate(7 590 168)">
        <rect x="540" y="156" width="104" height="36" rx="18" fill="#000000" fill-opacity="0.25" transform="translate(0,5)"/>
        <rect x="540" y="152" width="104" height="36" rx="18" fill="url(#badge-grad)"/>
        ${txt(592, 176, '+120 XP', { size: 16, weight: 800, fill: '#FFFFFF', anchor: 'middle' })}
      </g>
      <g id="float-note">
        <circle cx="-6" cy="300" r="24" fill="#000000" fill-opacity="0.25" transform="translate(0,5)"/>
        <circle cx="-6" cy="300" r="24" fill="#86D0FF"/>
        <g id="float-note-glyph" fill="#13102E" transform="translate(-4,1)">
          <ellipse cx="-13" cy="310" rx="6" ry="4.6" transform="rotate(-20 -13 310)"/>
          <ellipse cx="5" cy="306" rx="6" ry="4.6" transform="rotate(-20 5 306)"/>
          <rect x="-8.6" y="289" width="2.6" height="21"/>
          <rect x="9.4" y="285" width="2.6" height="21"/>
          <path d="M-8.6,289 L12,285 L12,290.5 L-8.6,294.5 Z"/>
        </g>
      </g>
      <g id="float-blocked" transform="rotate(-6 560 384)">
        <rect x="508" y="370" width="112" height="34" rx="17" fill="#000000" fill-opacity="0.25" transform="translate(0,5)"/>
        <rect x="508" y="366" width="112" height="34" rx="17" fill="#FF6B81"/>
        ${txt(564, 389, 'Blocked', { size: 15, weight: 800, fill: '#FFFFFF', anchor: 'middle' })}
      </g>`;
}

// Logo, name, tagline and feature pills, centred on cx.
function cardBrand(cx) {
  const p = PALETTES.dark, m = MARKS[CHOSEN](p, 'mark');
  const S = 230, ws = 0.56, wordW = wordWidth('Luna') + GAP + 6 + wordWidth('Echo');
  const echoX = wordWidth('Luna') + GAP + 6;
  const luna = wordPaths('Luna', 0, p.ink, 'wordmark-luna');
  const echo = wordPaths('Echo', echoX, 'url(#word-grad)', 'wordmark-echo');
  const pills = [['Levels', '#FF9AD0'], ['Music', '#86D0FF'], ['AutoMod', '#FF6B81'], ['and more', null]];
  const fs = 15, widths = pills.map(([l, c]) => Math.round(l.length * fs * 0.6 + (c ? 46 : 30)));
  const total = widths.reduce((a, b) => a + b, 0) + 10 * (pills.length - 1);
  let x = cx - total / 2;
  const pillSvg = pills.map(([label, color], k) => {
    const w = widths[k], s = `<g id="pill-${label.replace(/ /g, '-').toLowerCase()}">
        <rect x="${r(x)}" y="440" width="${w}" height="34" rx="17" fill="#FFFFFF" fill-opacity="${color ? 0.06 : 0}" stroke="#B9A2FF" stroke-opacity="${color ? 0.35 : 0.5}" stroke-width="1.5"${color ? '' : ' stroke-dasharray="4 4"'}/>
        ${color ? `<circle cx="${r(x + 20)}" cy="457" r="5" fill="${color}"/>` : ''}
        ${txt(r(x + (color ? 32 : w / 2)), 462, label, { size: fs, weight: 600, fill: '#E9E4FF', anchor: color ? 'start' : 'middle' })}
      </g>`;
    x += w + 10; return s;
  }).join('\n      ');
  return `
  <g id="brand-mark" inkscape:groupmode="layer" inkscape:label="Logo" transform="translate(${cx - S / 2},62) scale(${r(S / 512)})">
    <g id="mark-glow">${m.glow}</g>
    <g id="mark">${m.body}
    </g>
  </g>
  <g id="wordmark" inkscape:groupmode="layer" inkscape:label="Wordmark (outlined)" transform="translate(${r(cx - (wordW * ws) / 2)},356) scale(${ws})">
      <g id="wordmark-luna">
      ${luna.svg}
      </g>
      <g id="wordmark-echo">
      ${echo.svg}
      </g>
  </g>
${layer('tagline', 'Tagline (live text)', txt(cx, 408, 'One bot. Every community tool. Your way.', { size: 21, weight: 600, fill: '#FFFFFF', anchor: 'middle' }))}
${layer('pills', 'Feature pills (live text)', pillSvg)}
${layer('footer', 'Footer (live text)', txt(cx, 528, 'Open source  ·  Self-hostable  ·  Web dashboard', { size: 15, weight: 500, fill: '#8C86B0', anchor: 'middle' }))}`;
}

// The design is laid out at 1200 x 630 and scaled to fit other sizes; the background fills the whole canvas.
function cardSvg(W, H) {
  const p = PALETTES.dark, s = Math.min(W / 1200, H / 630), ox = r((W - 1200 * s) / 2), oy = r((H - 630 * s) / 2);
  const rnd = mulberry32(11), stars = [];
  for (let k = 0; k < 70; k++) {
    const x = r(rnd() * W), y = r(rnd() * H), rr = r(0.6 + rnd() * 1.2), o = r(0.12 + rnd() * 0.35);
    stars.push(`<circle cx="${x}" cy="${y}" r="${rr}" fill="#FFFFFF" fill-opacity="${o}"/>`);
  }
  const sp = [[0.62, 0.1, 9], [0.97, 0.9, 8], [0.035, 0.08, 7], [0.6, 0.93, 6]]
    .map(([fx, fy, z], k) => `<path id="sparkle-${k + 1}" fill="#FFFFFF" fill-opacity="0.5" d="${sparkle(r(fx * W), r(fy * H), z)}"/>`);
  const echoX = wordWidth('Luna') + GAP + 6, wordW = echoX + wordWidth('Echo');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg ${ns} width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <title>LunaEcho project card</title>
  <defs>${defsFor(p, 'mark')}${defsFor(p, 'avatar')}
    <linearGradient id="card-bg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="${H}">
      <stop offset="0" stop-color="#110D29"/><stop offset="0.6" stop-color="#0A081D"/><stop offset="1" stop-color="#060513"/>
    </linearGradient>
    <radialGradient id="card-glow-pink" gradientUnits="userSpaceOnUse" cx="${ox + 950 * s}" cy="${oy + 190 * s}" r="${420 * s}">
      <stop offset="0" stop-color="#B9A2FF" stop-opacity="0.16"/><stop offset="1" stop-color="#B9A2FF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="card-glow-blue" gradientUnits="userSpaceOnUse" cx="${ox + 330 * s}" cy="${oy + 330 * s}" r="${460 * s}">
      <stop offset="0" stop-color="#86D0FF" stop-opacity="0.08"/><stop offset="1" stop-color="#86D0FF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="word-grad" gradientUnits="userSpaceOnUse" x1="${echoX}" y1="-112" x2="${wordW}" y2="0">
      <stop offset="0" stop-color="${p.grad[0]}"/><stop offset="0.5" stop-color="${p.grad[1]}"/><stop offset="1" stop-color="${p.grad[2]}"/>
    </linearGradient>
    <linearGradient id="bar-grad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FF9AD0"/><stop offset="1" stop-color="#B9A2FF"/></linearGradient>
    <linearGradient id="badge-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF8CC6"/><stop offset="1" stop-color="#9B7BFF"/></linearGradient>
    <linearGradient id="art-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7C5CFF"/><stop offset="1" stop-color="#3E9BE8"/></linearGradient>
  </defs>
${layer('background', 'Background', `<rect id="background-fill" x="0" y="0" width="${W}" height="${H}" fill="url(#card-bg)"/>
      <rect id="background-glow-brand" x="0" y="0" width="${W}" height="${H}" fill="url(#card-glow-pink)"/>
      <rect id="background-glow-chat" x="0" y="0" width="${W}" height="${H}" fill="url(#card-glow-blue)"/>`)}
${layer('stars', 'Stars', [...stars, ...sp].join('\n      '))}
  <g id="design" transform="translate(${ox},${oy}) scale(${r(s * 10000) / 10000})">
  <g id="chat" inkscape:groupmode="layer" inkscape:label="Chat preview" transform="translate(64,52) rotate(-4 300 260)">${chatWindow()}
  </g>${cardBrand(950)}
  </g>
</svg>
`;
}

// ---------- write files + previews ----------
const out = (rel, s) => { const f = join(here, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, s); return f; };
mkdirSync(join(here, 'previews'), { recursive: true });
const png = (svgFile, rel, width) => sharp(svgFile, { density: 300 }).resize({ width }).png().toFile(join(here, rel));

const jobs = [];
const conceptNames = { crescentEcho: 'a-crescent-echo', moonCat: 'b-moon-cat', moonCatOg: 'b2-moon-cat-classic', catEarsTongue: 'b3a-ears-tongue', catOpenEyes: 'b3b-open-eyes', catEyesOnly: 'b3c-eyes-only', catSoftEars: 'b4-soft-ears', earsTall: 'b5-ears-tall', earsPointy: 'b5-ears-pointy', earsTilted: 'b5-ears-tilted', earsKitten: 'b5-ears-kitten', bubbleMoon: 'c-bubble-moon' };
for (const [name, slug] of Object.entries(conceptNames)) {
  for (const mode of ['dark', 'light']) {
    const f = out(`concepts/concept-${slug}-${mode}.svg`, iconSvg(name, mode));
    jobs.push(png(f, `previews/concept-${slug}-${mode}-512.png`, 512));
  }
}

const CHOSEN = 'catFinal', EAR_STYLE = 'kittenPlus';
const pngOn = (svgFile, rel, width, background) => sharp(svgFile, { density: 300 }).resize({ width }).flatten({ background }).png().toFile(join(here, rel));
// The four logo versions.
const finals = {
  'lunaecho-logo': iconSvg(CHOSEN, 'light', { tile: false, glow: false }),        // the cat on its own, transparent
  'lunaecho-logo-dark': iconSvg(CHOSEN, 'dark', { tile: false, glow: false }),    // the same in the pastel colours, for dark backgrounds
  'lunaecho-app-icon-light': iconSvg(CHOSEN, 'light'),
  'lunaecho-app-icon-dark': iconSvg(CHOSEN, 'dark'),
  'lunaecho-logo-mono': monoSvg('#000000', EAR_STYLE),
  'lunaecho-logo-mono-white': monoSvg('#FFFFFF', EAR_STYLE),
};
for (const [name, svg] of Object.entries(finals)) {
  const f = out(`${name}.svg`, svg);
  const bg = name.endsWith('mono-white') ? '#120E2B' : '#FFFFFF';
  jobs.push(pngOn(f, `previews/${name}-512.png`, 512, bg), pngOn(f, `previews/${name}-32.png`, 32, bg));
}
// Project card for the main site (dark): 1200x630 social size, plus 16:9.
for (const [name, w, h] of [['lunaecho-card', 1200, 630], ['lunaecho-card-16x9', 1600, 900]]) {
  const f = out(`card/${name}.svg`, cardSvg(w, h));
  jobs.push(png(f, `card/${name}.png`, w), png(f, `card/${name}@2x.png`, w * 2));
}
// Extras: the cat with the "LunaEcho" wordmark.
for (const mode of ['dark', 'light']) {
  const lockup = out(`lunaecho-lockup-${mode}.svg`, logoSvg(CHOSEN, mode));
  out(`lunaecho-lockup-${mode}-text.svg`, logoSvg(CHOSEN, mode, { editableText: true }));
  jobs.push(png(lockup, `previews/lunaecho-lockup-${mode}-1024.png`, 1024));
}await Promise.all(jobs);

// Side-by-side sheet of the concepts (dark row on top, light row below).
const sheet = [];
Object.values(conceptNames).forEach((slug, i) => ['dark', 'light'].forEach((mode, j) =>
  sheet.push({ input: join(here, `previews/concept-${slug}-${mode}-512.png`), left: 20 + i * 532, top: 20 + j * 532 })));
await sharp({ create: { width: 20 + sheet.length / 2 * 532, height: 1084, channels: 4, background: '#8a8a8a' } })
  .composite(sheet).png().toFile(join(here, 'previews/concepts-sheet.png'));
// The four versions side by side.
const four = ['lunaecho-logo', 'lunaecho-app-icon-light', 'lunaecho-app-icon-dark', 'lunaecho-logo-mono'];
await sharp({ create: { width: 20 + four.length * 532, height: 552, channels: 4, background: '#8a8a8a' } })
  .composite(four.map((n, i) => ({ input: join(here, `previews/${n}-512.png`), left: 20 + i * 532, top: 20 }))).png()
  .toFile(join(here, 'previews/final-sheet.png'));
console.log(`wrote ${jobs.length + 2} previews`);