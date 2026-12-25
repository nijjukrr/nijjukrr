import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.dirname(__dirname);
const configPath = path.join(__dirname, 'config.json');
const dataPath = path.join(__dirname, 'data', 'github.json');
const cardsDir = path.join(__dirname, 'cards');
const readmePath = path.join(rootDir, 'README.md');

const fontRegularPath = path.join(
  rootDir,
  'node_modules',
  '@fontsource',
  'jetbrains-mono',
  'files',
  'jetbrains-mono-latin-400-normal.woff2',
);
const fontBoldPath = path.join(
  rootDir,
  'node_modules',
  '@fontsource',
  'jetbrains-mono',
  'files',
  'jetbrains-mono-latin-700-normal.woff2',
);

const LOOP_SECONDS = 12;

// ---------------------------------------------------------------------------
// Helpers: XML escaping, deterministic PRNG, color interpolation, hashing
// ---------------------------------------------------------------------------

function escXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function shortHash(text) {
  return crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 7);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function lerpColor(a, b, t) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function build7Shades(palette, mode) {
  const [c0, c1, c2, c3, c4] = palette.squares;
  // 7 shades from low intensity (1) to peak intensity (7)
  const ramp = [
    lerpColor(c0, c1, 0.55),
    c1,
    lerpColor(c1, c2, 0.5),
    c2,
    lerpColor(c2, c3, 0.5),
    c3,
    c4,
  ];
  return mode === 'dark' ? ramp : [...ramp];
}

function wrapText(text, maxChars) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------------------
// 5x7 Pixel font for header name
// ---------------------------------------------------------------------------

const PIXEL_FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

// ---------------------------------------------------------------------------
// Icons (simple-icons + crisp line icon fallbacks)
// ---------------------------------------------------------------------------

function slugToSiExport(slug) {
  const clean = String(slug || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (!clean) return null;
  return 'si' + clean[0].toUpperCase() + clean.slice(1);
}

const FALLBACK_ICONS = {
  linkedin: {
    color: '#0A66C2',
    svg: (stroke) =>
      `<rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="${stroke}" stroke-width="1.8"/>` +
      `<circle cx="8" cy="8.2" r="1.1" fill="${stroke}"/>` +
      `<line x1="8" y1="11" x2="8" y2="17" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/>` +
      `<path d="M12 17v-6m0 2c0-1.5 1.1-2.3 2.3-2.3 1.3 0 2.2.9 2.2 2.4V17" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/>`,
  },
  mail: {
    color: '#E1141A',
    svg: (stroke) =>
      `<rect x="2.5" y="4.5" width="19" height="15" rx="2.5" fill="none" stroke="${stroke}" stroke-width="1.8"/>` +
      `<path d="M3.5 6l8.5 6.5L20.5 6" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  globe: {
    color: '#E1141A',
    svg: (stroke) =>
      `<circle cx="12" cy="12" r="9.5" fill="none" stroke="${stroke}" stroke-width="1.8"/>` +
      `<ellipse cx="12" cy="12" rx="4.2" ry="9.5" fill="none" stroke="${stroke}" stroke-width="1.6"/>` +
      `<line x1="2.8" y1="12" x2="21.2" y2="12" stroke="${stroke}" stroke-width="1.6"/>`,
  },
  default: {
    color: '#E1141A',
    svg: (stroke) =>
      `<rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="${stroke}" stroke-width="1.8"/>` +
      `<path d="M9 12h6M12 9v6" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/>`,
  },
};

function renderIcon(iconSlug, size, x, y, mode, palette) {
  const key = slugToSiExport(iconSlug);
  const si = key ? simpleIcons[key] : null;
  if (si) {
    let fill = `#${si.hex}`;
    // Ensure very dark brand icons (Next.js, GitHub, Vercel, Three.js) stay legible on dark cards
    const [r, g, b] = hexToRgb(fill);
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (mode === 'dark' && luma < 55) fill = palette.text;
    if (mode === 'light' && luma > 220) fill = palette.text;
    const scale = size / 24;
    return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})"><path d="${si.path}" fill="${fill}"/></g>`;
  }
  const fb = FALLBACK_ICONS[iconSlug] || FALLBACK_ICONS.default;
  const scale = size / 24;
  return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})">${fb.svg(palette.text)}</g>`;
}

// ---------------------------------------------------------------------------
// Font subsetting with caching per unique text signature
// ---------------------------------------------------------------------------

let fontRegularBuf;
let fontBoldBuf;
const subsetCache = new Map();

async function getSubsetFontFaceCss(text) {
  const uniqueChars = [...new Set(String(text).split(''))].sort().join('');
  const safeChars = uniqueChars || ' ';
  if (subsetCache.has(safeChars)) {
    return subsetCache.get(safeChars);
  }
  if (!fontRegularBuf) {
    fontRegularBuf = await fs.readFile(fontRegularPath);
    fontBoldBuf = await fs.readFile(fontBoldPath);
  }
  const [subReg, subBold] = await Promise.all([
    subsetFont(fontRegularBuf, safeChars, { targetFormat: 'woff2' }),
    subsetFont(fontBoldBuf, safeChars, { targetFormat: 'woff2' }),
  ]);
  const css = [
    `@font-face { font-family: 'JBMono'; font-weight: 400; font-style: normal; src: url(data:font/woff2;base64,${Buffer.from(subReg).toString('base64')}) format('woff2'); }`,
    `@font-face { font-family: 'JBMono'; font-weight: 700; font-style: normal; src: url(data:font/woff2;base64,${Buffer.from(subBold).toString('base64')}) format('woff2'); }`,
  ].join('\n');
  subsetCache.set(safeChars, css);
  return css;
}

// ---------------------------------------------------------------------------
// Sample data (used strictly when profile/data/github.json does not exist)
// ---------------------------------------------------------------------------

function buildSampleData() {
  const rng = mulberry32(20261226);
  const today = new Date('2026-12-26T00:00:00Z');
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - 364);
  // Align to Sunday
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());

  const weeks = [];
  let cursor = new Date(start);
  let dayIdx = 0;

  // Carve out a realistic 19-day longest streak ending about 38 days ago
  const longestStartIdx = 285;
  const longestEndIdx = 303;
  // Carve out a 6-day current streak ending today
  const totalDays = Math.round((today - start) / 86400000) + 1;
  const currentStartIdx = totalDays - 6;

  while (cursor <= today) {
    const contributionDays = [];
    for (let d = 0; d < 7 && cursor <= today; d++) {
      let count = 0;
      if (dayIdx >= longestStartIdx && dayIdx <= longestEndIdx) {
        count = 4 + Math.floor(rng() * 8);
      } else if (dayIdx >= currentStartIdx) {
        count = 2 + Math.floor(rng() * 6);
      } else {
        const r = rng();
        if (r > 0.42) count = 1 + Math.floor(rng() * 3);
        if (r > 0.72) count = 4 + Math.floor(rng() * 5);
        if (r > 0.9) count = 9 + Math.floor(rng() * 6);
      }
      contributionDays.push({
        date: cursor.toISOString().slice(0, 10),
        contributionCount: count,
        contributionLevel:
          count === 0 ? 'NONE' : count < 3 ? 'FIRST_QUARTILE' : count < 6 ? 'SECOND_QUARTILE' : count < 10 ? 'THIRD_QUARTILE' : 'FOURTH_QUARTILE',
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      dayIdx++;
    }
    weeks.push({ contributionDays });
  }

  const totalContributions = weeks.reduce(
    (sum, w) => sum + w.contributionDays.reduce((s, d) => s + d.contributionCount, 0),
    0,
  );

  return {
    isSample: true,
    username: 'sample',
    followers: 312,
    stats: {
      commits: 842,
      prs: 64,
      issues: 39,
      stars: 52,
      repos: 14,
    },
    calendar: {
      totalContributions,
      weeks,
    },
    languages: [
      { name: 'TypeScript', color: '#3178C6', size: 42 },
      { name: 'JavaScript', color: '#F1E05A', size: 28 },
      { name: 'Python', color: '#3572A5', size: 15 },
      { name: 'CSS', color: '#663399', size: 9 },
      { name: 'HTML', color: '#E34C26', size: 6 },
    ],
  };
}

function computeStreaks(calendar) {
  const days = [];
  for (const w of calendar.weeks || []) {
    for (const d of w.contributionDays || []) {
      days.push(d);
    }
  }
  let longest = { len: 0, start: '', end: '', startIdx: -1, endIdx: -1 };
  let runLen = 0;
  let runStart = 0;

  for (let i = 0; i < days.length; i++) {
    if (days[i].contributionCount > 0) {
      if (runLen === 0) runStart = i;
      runLen++;
      if (runLen > longest.len) {
        longest = {
          len: runLen,
          start: days[runStart].date,
          end: days[i].date,
          startIdx: runStart,
          endIdx: i,
        };
      }
    } else {
      runLen = 0;
    }
  }

  // Current streak (allow today to be 0 if yesterday > 0)
  let curIdx = days.length - 1;
  if (curIdx >= 0 && days[curIdx].contributionCount === 0) {
    curIdx--;
  }
  let current = { len: 0, start: '', end: '' };
  if (curIdx >= 0 && days[curIdx].contributionCount > 0) {
    let endIdx = curIdx;
    while (curIdx >= 0 && days[curIdx].contributionCount > 0) {
      curIdx--;
    }
    const startIdx = curIdx + 1;
    current = {
      len: endIdx - startIdx + 1,
      start: days[startIdx].date,
      end: days[endIdx].date,
    };
  }

  return { days, longest, current };
}

function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00Z');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

// ---------------------------------------------------------------------------
// Photo -> 40x40 7-shade mosaic data
// ---------------------------------------------------------------------------

async function loadPortraitGrid(config) {
  const photoPath = path.resolve(rootDir, config.photo || 'profile/photo.jpg');
  const size = 40;
  try {
    const img = sharp(photoPath);
    const meta = await img.metadata();
    const crop = config.photoCrop || { top: 0.05, left: 0.15, width: 0.7, height: 0.78 };
    const extractOpts = {
      left: Math.max(0, Math.round((meta.width || 512) * crop.left)),
      top: Math.max(0, Math.round((meta.height || 512) * crop.top)),
      width: Math.max(10, Math.round((meta.width || 512) * crop.width)),
      height: Math.max(10, Math.round((meta.height || 512) * crop.height)),
    };
    extractOpts.width = Math.min(extractOpts.width, (meta.width || extractOpts.width) - extractOpts.left);
    extractOpts.height = Math.min(extractOpts.height, (meta.height || extractOpts.height) - extractOpts.top);

    const { data } = await img
      .extract(extractOpts)
      .resize(size, size, { fit: 'cover', position: 'center' })
      .grayscale()
      .normalize()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const grid = [];
    for (let y = 0; y < size; y++) {
      const row = [];
      for (let x = 0; x < size; x++) {
        const v = data[y * size + x]; // 0 = black, 255 = white
        // Plain light background becomes empty (0)
        if (v >= 232) {
          row.push(0);
        } else {
          // Darkness 0..1 mapped to shade 1..7
          const darkness = Math.min(1, Math.max(0, (232 - v) / 232));
          const shade = Math.min(7, Math.max(1, Math.ceil(darkness * 7)));
          row.push(shade);
        }
      }
      grid.push(row);
    }
    return grid;
  } catch (err) {
    console.warn(`Could not read portrait at ${photoPath}: ${err.message}`);
    return Array.from({ length: size }, () => Array(size).fill(0));
  }
}

// ---------------------------------------------------------------------------
// Shared SVG shell & badges
// ---------------------------------------------------------------------------

async function wrapSvg({ width, height, title, mode, palette, styles, body, usedText }) {
  const fontCss = await getSubsetFontFaceCss(usedText + ' 0123456789Sampledata');
  const reducedMotion = `@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escXml(title)}">
  <title>${escXml(title)}</title>
  <style>
    ${fontCss}
    .mono { font-family: 'JBMono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    ${styles}
    ${reducedMotion}
  </style>
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="12" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>
  ${body}
</svg>
`;
}

function sampleBadge(x, y, palette) {
  const label = 'Sample data';
  const w = 96;
  return (
    `<g transform="translate(${x - w}, ${y})">` +
    `<rect x="0" y="0" width="${w}" height="22" rx="11" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>` +
    `<circle cx="11" cy="11" r="3" fill="${palette.squares[3]}"/>` +
    `<text x="20" y="14.5" class="mono" font-size="10.5" font-weight="400" fill="${palette.secondary}">${label}</text>` +
    `</g>`
  );
}

function cardHeader(title, subtitle, palette, rightExtra = '') {
  return (
    `<rect x="28" y="25" width="9" height="9" rx="2" fill="${palette.squares[3]}"/>` +
    `<text x="46" y="34" class="mono" font-size="15" font-weight="700" fill="${palette.text}">${escXml(title)}</text>` +
    (subtitle
      ? `<text x="${56 + title.length * 9.5}" y="34" class="mono" font-size="13" font-weight="400" fill="${palette.secondary}">${escXml(subtitle)}</text>`
      : '') +
    rightExtra
  );
}

// ---------------------------------------------------------------------------
// 1. Header card (1280 x 420)
// ---------------------------------------------------------------------------

async function renderHeaderCard(config, portraitGrid, mode, palette) {
  const width = 1280;
  const height = 420;
  const shades = build7Shades(palette, mode);

  // Portrait mosaic: 40x40 rounded squares on the left
  const cell = 8.4;
  const gap = 0.7;
  const sq = cell - gap;
  const px0 = 36;
  const py0 = 42;
  const portraitRects = [];

  for (let r = 0; r < 40; r++) {
    for (let c = 0; c < 40; c++) {
      const shadeIdx = portraitGrid[r][c];
      let fill = palette.squares[0];
      if (shadeIdx > 0) {
        // Flip shade mapping between dark and light modes so facial highlights/shadows pop correctly
        const mapped = mode === 'dark' ? shadeIdx - 1 : 7 - shadeIdx;
        fill = mode === 'dark' ? shades[shadeIdx - 1] : shades[Math.min(6, Math.max(0, shadeIdx - 1))];
        void mapped;
      }
      const x = (px0 + c * cell).toFixed(1);
      const y = (py0 + r * cell).toFixed(1);
      const delay = ((c * 0.014 + r * 0.01) * 1.1).toFixed(2);
      const cls = shadeIdx > 0 ? 'pp' : 'pe';
      // Keep SVG compact by grouping delay buckets
      const bucket = Math.min(11, Math.floor((c + r * 0.5) / 4.5));
      portraitRects.push(
        `<rect class="${cls} b${bucket}" x="${x}" y="${y}" width="${sq.toFixed(1)}" height="${sq.toFixed(1)}" rx="1.6" fill="${fill}"${shadeIdx === 0 ? ' opacity="0.55"' : ''}/>`,
      );
      void delay;
    }
  }

  // Right side: 5x7 pixel font name grid
  const name = String(config.headerName || 'DEV')
    .toUpperCase()
    .replace(/[^A-Z0-9 -]/g, '')
    .slice(0, 8);
  const colsPerChar = 5;
  const charGap = 1;
  const textCols = name.length * colsPerChar + Math.max(0, name.length - 1) * charGap;
  const padCols = 3;
  const gridCols = Math.max(29, textCols + padCols * 2);
  const gridRows = 9;
  const areaX = 430;
  const areaY = 42;
  const areaW = 812;
  const gCell = Math.min(areaW / gridCols, 28);
  const gGap = Math.max(2.5, gCell * 0.14);
  const gSq = gCell - gGap;
  const actualW = gridCols * gCell - gGap;
  const nameStartX = areaX + (areaW - actualW) / 2;
  const nameStartCol = Math.floor((gridCols - textCols) / 2);

  const litSet = new Set();
  for (let i = 0; i < name.length; i++) {
    const ch = name[i];
    const glyph = PIXEL_FONT_5X7[ch] || PIXEL_FONT_5X7[' '];
    const colBase = nameStartCol + i * (colsPerChar + charGap);
    for (let gr = 0; gr < 7; gr++) {
      for (let gc = 0; gc < 5; gc++) {
        if (glyph[gr][gc] === '1') {
          litSet.add(`${gr + 1},${colBase + gc}`);
        }
      }
    }
  }

  const rng = mulberry32(4207);
  const nameRects = [];
  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      const key = `${r},${c}`;
      const isLit = litSet.has(key);
      const x = (nameStartX + c * gCell).toFixed(1);
      const y = (areaY + r * gCell).toFixed(1);
      if (isLit) {
        const colBucket = Math.min(11, Math.floor((c / gridCols) * 12));
        nameRects.push(
          `<rect class="nm n${colBucket}" x="${x}" y="${y}" width="${gSq.toFixed(1)}" height="${gSq.toFixed(1)}" rx="3.5" fill="${palette.squares[3]}"/>`,
        );
      } else {
        const bgRand = rng();
        const bgShade = bgRand > 0.85 ? palette.squares[1] : palette.squares[0];
        const bgOp = bgRand > 0.85 ? 0.25 : mode === 'dark' ? 0.42 : 0.6;
        nameRects.push(
          `<rect class="bg" x="${x}" y="${y}" width="${gSq.toFixed(1)}" height="${gSq.toFixed(1)}" rx="3.5" fill="${bgShade}" opacity="${bgOp}"/>`,
        );
      }
    }
  }

  // Generate bucket animation CSS (build 0-20%, hold 20-88%, clear 88-96%, reset 96-100%)
  const bucketCss = [];
  for (let b = 0; b < 12; b++) {
    const tStart = (b * 0.8).toFixed(1);
    const tEnd = (b * 0.8 + 6.5).toFixed(1);
    bucketCss.push(`
      .b${b} { animation: popB${b} ${LOOP_SECONDS}s ease-out infinite; }
      @keyframes popB${b} {
        0%, ${tStart}% { opacity: 0.1; }
        ${tEnd}%, 88% { opacity: 1; }
        95%, 100% { opacity: 0.1; }
      }
      .n${b} { animation: nameB${b} ${LOOP_SECONDS}s cubic-bezier(0.22,1,0.36,1) infinite; }
      @keyframes nameB${b} {
        0%, ${(b * 1.1).toFixed(1)}% { opacity: 0.12; fill: ${palette.squares[1]}; }
        ${(b * 1.1 + 5).toFixed(1)}% { opacity: 1; fill: ${palette.squares[4]}; }
        ${(b * 1.1 + 9).toFixed(1)}%, 88% { opacity: 1; fill: ${palette.squares[3]}; }
        95%, 100% { opacity: 0.12; fill: ${palette.squares[1]}; }
      }
    `);
  }

  const shimmerId = `shimmer-${mode}`;
  const styles = `
    .pp, .nm { transform-box: fill-box; transform-origin: center; }
    .shimmer-bar { animation: sweep ${LOOP_SECONDS}s ease-in-out infinite; }
    @keyframes sweep {
      0%, 24% { transform: translateX(-220px); opacity: 0; }
      32% { opacity: 0.24; }
      52% { transform: translateX(920px); opacity: 0; }
      100% { transform: translateX(920px); opacity: 0; }
    }
    .sub-fade { animation: subFade ${LOOP_SECONDS}s ease-out infinite; }
    @keyframes subFade {
      0%, 14% { opacity: 0; }
      22%, 88% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
    .pulse-dot { animation: pulseDot 2.4s ease-in-out infinite; }
    @keyframes pulseDot {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.35; }
    }
    .term-cursor { animation: blinkCur 1.1s steps(1, end) infinite; }
    @keyframes blinkCur {
      0%, 49% { opacity: 1; }
      50%, 100% { opacity: 0; }
    }
    .eq0 { animation: eqPulse 2.8s ease-in-out infinite 0s; }
    .eq1 { animation: eqPulse 2.8s ease-in-out infinite 0.25s; }
    .eq2 { animation: eqPulse 2.8s ease-in-out infinite 0.5s; }
    .eq3 { animation: eqPulse 2.8s ease-in-out infinite 0.75s; }
    @keyframes eqPulse {
      0%, 100% { opacity: 0.35; }
      50% { opacity: 1; }
    }
    ${bucketCss.join('\n')}
  `;

  const roleY = areaY + gridRows * gCell + 34;
  const locY = roleY + 30;
  const statusText = config.status || 'Open to collaborate';
  const taglineText = config.tagline || 'Building Beyond Boundaries';
  const handleText = `@${config.username}`;
  const pillsY = locY + 26;
  const divY = pillsY + 42;
  const termY = divY + 28;

  const badge1W = Math.round(statusText.length * 6.8 + 38);
  const badge2W = Math.round(handleText.length * 6.8 + 26);
  const badge3W = Math.round(taglineText.length * 6.45 + 28);
  const badge1X = nameStartX;
  const badge2X = badge1X + badge1W + 10;
  const badge3X = badge2X + badge2W + 10;

  // Mini animated contribution-square activity strip on the bottom-right
  const eqSquares = [];
  const eqBaseX = areaX + areaW - 14 * 12;
  const eqShades = [1, 2, 3, 4, 2, 3, 1, 4, 3, 2, 4, 2, 3, 1];
  for (let i = 0; i < 14; i++) {
    eqSquares.push(
      `<rect class="eq${i % 4}" x="${(eqBaseX + i * 12).toFixed(1)}" y="${(termY - 10).toFixed(1)}" width="8.5" height="8.5" rx="2" fill="${palette.squares[eqShades[i]]}"/>`,
    );
  }

  const promptLine = `> whoami: ${config.headerName.toLowerCase()} · ship fast, learn faster`;
  const cursorX = nameStartX + promptLine.length * 6.55 + 6;

  const body = `
    <defs>
      <linearGradient id="${shimmerId}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0"/>
        <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.85"/>
        <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
      </linearGradient>
      <clipPath id="name-clip-${mode}">
        <rect x="${areaX}" y="${areaY}" width="${areaW}" height="${(gridRows * gCell).toFixed(1)}" rx="6"/>
      </clipPath>
    </defs>
    <g aria-label="Portrait mosaic">${portraitRects.join('')}</g>
    <g aria-label="${escXml(name)}">${nameRects.join('')}</g>
    <g clip-path="url(#name-clip-${mode})">
      <rect class="shimmer-bar" x="${areaX - 180}" y="${areaY - 10}" width="180" height="${(gridRows * gCell + 20).toFixed(1)}" fill="url(#${shimmerId})" transform="skewX(-18)"/>
    </g>
    <g class="sub-fade">
      <text x="${nameStartX.toFixed(1)}" y="${roleY.toFixed(1)}" class="mono" font-size="18.5" font-weight="700" fill="${palette.text}">${escXml(config.role)}</text>
      <rect x="${nameStartX.toFixed(1)}" y="${(locY - 10).toFixed(1)}" width="10" height="10" rx="2" fill="${palette.squares[3]}"/>
      <text x="${(nameStartX + 20).toFixed(1)}" y="${locY.toFixed(1)}" class="mono" font-size="15.5" font-weight="400" fill="${palette.secondary}">${escXml(config.location)}</text>

      <g>
        <rect x="${badge1X.toFixed(1)}" y="${pillsY.toFixed(1)}" width="${badge1W}" height="28" rx="14" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
        <circle class="pulse-dot" cx="${(badge1X + 15).toFixed(1)}" cy="${(pillsY + 14).toFixed(1)}" r="4" fill="${palette.squares[3]}"/>
        <text x="${(badge1X + 27).toFixed(1)}" y="${(pillsY + 18.5).toFixed(1)}" class="mono" font-size="12" font-weight="700" fill="${palette.text}">${escXml(statusText)}</text>

        <rect x="${badge2X.toFixed(1)}" y="${pillsY.toFixed(1)}" width="${badge2W}" height="28" rx="14" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
        <text x="${(badge2X + badge2W / 2).toFixed(1)}" y="${(pillsY + 18.5).toFixed(1)}" text-anchor="middle" class="mono" font-size="12" font-weight="400" fill="${palette.secondary}">${escXml(handleText)}</text>

        <rect x="${badge3X.toFixed(1)}" y="${pillsY.toFixed(1)}" width="${Math.min(badge3W, areaX + areaW - badge3X).toFixed(1)}" height="28" rx="14" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
        <text x="${(badge3X + 14).toFixed(1)}" y="${(pillsY + 18.5).toFixed(1)}" class="mono" font-size="11.5" font-weight="400" fill="${palette.secondary}">${escXml(taglineText)}</text>
      </g>

      <line x1="${nameStartX.toFixed(1)}" y1="${divY.toFixed(1)}" x2="${(areaX + areaW).toFixed(1)}" y2="${divY.toFixed(1)}" stroke="${palette.border}" stroke-width="1"/>

      <text x="${nameStartX.toFixed(1)}" y="${termY.toFixed(1)}" class="mono" font-size="12.5" font-weight="400" fill="${palette.secondary}">${escXml(promptLine)}</text>
      <rect class="term-cursor" x="${cursorX.toFixed(1)}" y="${(termY - 10).toFixed(1)}" width="7.5" height="12" rx="1" fill="${palette.squares[3]}"/>
      <g>${eqSquares.join('')}</g>
    </g>
  `;

  return wrapSvg({
    width,
    height,
    title: `${config.headerName} — ${config.role}`,
    mode,
    palette,
    styles,
    body,
    usedText: `${config.role}${config.location}${config.headerName}${statusText}${taglineText}${handleText}${promptLine}`,
  });
}

// ---------------------------------------------------------------------------
// 2. About card: git log --graph (1280 wide)
// ---------------------------------------------------------------------------

async function renderAboutCard(config, mode, palette) {
  const width = 1280;
  const commits = config.about || [];
  const rowH = 44;
  const startY = 78;
  const height = startY + commits.length * rowH + 26;
  const lineTop = startY - 6;
  const lineBottom = startY + (commits.length - 1) * rowH - 6;
  const lineLen = Math.max(10, lineBottom - lineTop);

  const usedParts = ['about', 'git log --graph', '(HEAD → main)'];
  const rowNodes = commits.map((c, i) => {
    const hash = shortHash(`${c.message}|${c.date}|${i}`);
    const y = startY + i * rowH;
    const isHead = i === 0;
    usedParts.push(hash, c.message, c.date);
    const delayStart = (i * 4).toFixed(1);
    const delayEnd = (i * 4 + 7).toFixed(1);

    const headTag = isHead
      ? `<tspan fill="${palette.squares[3]}" font-weight="700">(HEAD → main)</tspan> `
      : '';

    return `
      <g class="commit c${i}">
        <circle cx="48" cy="${y - 6}" r="5.5" fill="${palette.squares[isHead ? 4 : 3]}" stroke="${palette.card}" stroke-width="2"/>
        <text x="72" y="${y}" class="mono" font-size="14" font-weight="400" fill="${palette.secondary}">${hash}</text>
        <text x="150" y="${y}" class="mono" font-size="14.5" font-weight="400" fill="${palette.text}">${headTag}${escXml(c.message)}</text>
        <text x="${width - 36}" y="${y}" text-anchor="end" class="mono" font-size="13.5" font-weight="400" fill="${palette.secondary}">${escXml(c.date)}</text>
      </g>
    `;
  });

  const commitCss = commits
    .map((_, i) => {
      const s = (i * 3.5).toFixed(1);
      const e = (i * 3.5 + 6).toFixed(1);
      return `
        .c${i} { animation: cm${i} ${LOOP_SECONDS}s ease-out infinite; }
        @keyframes cm${i} {
          0%, ${s}% { opacity: 0; transform: translateX(-8px); }
          ${e}%, 88% { opacity: 1; transform: translateX(0); }
          95%, 100% { opacity: 0; transform: translateX(-8px); }
        }
      `;
    })
    .join('\n');

  const styles = `
    .branch-line {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawLine ${LOOP_SECONDS}s ease-out infinite;
    }
    @keyframes drawLine {
      0%, 2% { stroke-dashoffset: ${lineLen}; }
      20%, 88% { stroke-dashoffset: 0; }
      95%, 100% { stroke-dashoffset: ${lineLen}; }
    }
    ${commitCss}
  `;

  const body = `
    ${cardHeader('about', 'git log --graph', palette)}
    <line class="branch-line" x1="48" y1="${lineTop}" x2="48" y2="${lineBottom}" stroke="${palette.squares[3]}" stroke-width="2.5" stroke-linecap="round"/>
    ${rowNodes.join('')}
  `;

  return wrapSvg({
    width,
    height,
    title: 'About — git log --graph',
    mode,
    palette,
    styles,
    body,
    usedText: usedParts.join(' '),
  });
}

// ---------------------------------------------------------------------------
// 3. Stack card: 8 square tiles per row (1280 wide)
// ---------------------------------------------------------------------------

async function renderStackCard(config, mode, palette) {
  const width = 1280;
  const items = (config.stack || []).slice(0, 16);
  const cols = 8;
  const rows = Math.max(1, Math.ceil(items.length / cols));
  const padX = 32;
  const gap = 14;
  const tileW = (width - padX * 2 - gap * (cols - 1)) / cols;
  const tileH = 112;
  const startY = 62;
  const height = startY + rows * tileH + (rows - 1) * gap + 28;

  const usedParts = ['stack', `ls ~/stack | wc -l  ${items.length}`];
  const tiles = [];
  const cssLines = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    usedParts.push(item.name);
    const r = Math.floor(i / cols);
    const c = i % cols;
    const x = padX + c * (tileW + gap);
    const y = startY + r * (tileH + gap);
    const iconSize = 40;
    const iconX = x + (tileW - iconSize) / 2;
    const iconY = y + 22;

    tiles.push(`
      <g class="tl t${i}">
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${tileW.toFixed(1)}" height="${tileH}" rx="10" fill="${palette.squares[0]}" fill-opacity="${mode === 'dark' ? '0.68' : '0.52'}" stroke="${palette.border}" stroke-width="1"/>
        ${renderIcon(item.icon, iconSize, iconX.toFixed(1), iconY.toFixed(1), mode, palette)}
        <text x="${(x + tileW / 2).toFixed(1)}" y="${(y + 88).toFixed(1)}" text-anchor="middle" class="mono" font-size="13" font-weight="400" fill="${palette.text}">${escXml(item.name)}</text>
      </g>
    `);

    const s = (i * 1.1).toFixed(1);
    const e = (i * 1.1 + 5.5).toFixed(1);
    cssLines.push(`
      .t${i} { animation: flip${i} ${LOOP_SECONDS}s ease-out infinite; }
      @keyframes flip${i} {
        0%, ${s}% { opacity: 0; transform: scaleX(0.2); }
        ${e}%, 88% { opacity: 1; transform: scaleX(1); }
        95%, 100% { opacity: 0; transform: scaleX(0.2); }
      }
    `);
  }

  const styles = `
    .tl { transform-box: fill-box; transform-origin: center; }
    ${cssLines.join('\n')}
  `;

  const body = `
    ${cardHeader('stack', `ls ~/stack | wc -l  ${items.length}`, palette)}
    ${tiles.join('')}
  `;

  return wrapSvg({
    width,
    height,
    title: 'Tech stack',
    mode,
    palette,
    styles,
    body,
    usedText: usedParts.join(' '),
  });
}

// ---------------------------------------------------------------------------
// 4. Stats card (630 x 320, half width): log-scale stacked block towers
// ---------------------------------------------------------------------------

async function renderStatsCard(data, mode, palette) {
  const width = 630;
  const height = 320;
  const stats = [
    { key: 'commits', label: 'Commits', value: data.stats.commits },
    { key: 'prs', label: 'PRs', value: data.stats.prs },
    { key: 'issues', label: 'Issues', value: data.stats.issues },
    { key: 'stars', label: 'Stars', value: data.stats.stars },
    { key: 'repos', label: 'Repos', value: data.stats.repos },
  ];

  const maxLog = Math.max(1, ...stats.map((s) => Math.log10(s.value + 1)));
  const maxBlocks = 10;
  const baseY = 258;
  const blockW = 68;
  const blockH = 14;
  const blockGap = 4;
  const stepX = 112;
  const startX = 48;

  const usedParts = ['stats', 'log scale'];
  const towers = [];
  const cssLines = [];

  for (let i = 0; i < stats.length; i++) {
    const s = stats[i];
    const x = startX + i * stepX;
    const count = s.value <= 0 ? 0 : Math.max(1, Math.round((Math.log10(s.value + 1) / maxLog) * maxBlocks));
    usedParts.push(s.label, String(s.value));

    const blocks = [];
    for (let b = 0; b < count; b++) {
      const y = baseY - (b + 1) * blockH - b * blockGap;
      const shadeIdx = Math.min(4, Math.max(1, Math.ceil(((b + 1) / maxBlocks) * 4)));
      const delayS = (i * 2.2 + b * 0.9).toFixed(1);
      const delayE = (i * 2.2 + b * 0.9 + 4.5).toFixed(1);
      const cls = `sb_${i}_${b}`;
      blocks.push(
        `<rect class="${cls}" x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${palette.squares[shadeIdx]}"/>`,
      );
      cssLines.push(`
        .${cls} { animation: drop_${i}_${b} ${LOOP_SECONDS}s cubic-bezier(0.22,1,0.36,1) infinite; }
        @keyframes drop_${i}_${b} {
          0%, ${delayS}% { opacity: 0; transform: translateY(-28px); }
          ${delayE}%, 88% { opacity: 1; transform: translateY(0); }
          95%, 100% { opacity: 0; transform: translateY(-10px); }
        }
      `);
    }

    const valY = baseY - count * (blockH + blockGap) - 10;
    const numCls = `sv_${i}`;
    const numStart = (i * 2.2 + count * 0.9).toFixed(1);
    const numEnd = (i * 2.2 + count * 0.9 + 5).toFixed(1);
    cssLines.push(`
      .${numCls} { animation: svFade_${i} ${LOOP_SECONDS}s ease-out infinite; }
      @keyframes svFade_${i} {
        0%, ${numStart}% { opacity: 0; }
        ${numEnd}%, 88% { opacity: 1; }
        95%, 100% { opacity: 0; }
      }
    `);

    towers.push(`
      <g>
        ${blocks.join('')}
        <text class="mono ${numCls}" x="${x + blockW / 2}" y="${valY}" text-anchor="middle" font-size="16" font-weight="700" fill="${palette.text}">${s.value.toLocaleString('en-US')}</text>
        <text x="${x + blockW / 2}" y="${baseY + 24}" text-anchor="middle" class="mono" font-size="12.5" font-weight="400" fill="${palette.secondary}">${escXml(s.label)}</text>
      </g>
    `);
  }

  const badge = data.isSample ? sampleBadge(width - 24, 18, palette) : '';
  const body = `
    ${cardHeader('stats', 'log scale', palette, badge)}
    <line x1="32" y1="${baseY}" x2="${width - 32}" y2="${baseY}" stroke="${palette.border}" stroke-width="1"/>
    ${towers.join('')}
  `;

  return wrapSvg({
    width,
    height,
    title: 'GitHub Stats',
    mode,
    palette,
    styles: cssLines.join('\n'),
    body,
    usedText: usedParts.join(' '),
  });
}

// ---------------------------------------------------------------------------
// 5. Languages card (630 x 320, half width): 10x10 percent grid
// ---------------------------------------------------------------------------

async function renderLanguagesCard(data, mode, palette) {
  const width = 630;
  const height = 320;
  const rawLangs = (data.languages || []).slice(0, 6);
  const totalSize = rawLangs.reduce((s, l) => s + l.size, 0) || 1;

  // Allocate exactly 100 squares using largest remainder
  const exact = rawLangs.map((l) => ({
    ...l,
    exact: (l.size / totalSize) * 100,
    count: Math.floor((l.size / totalSize) * 100),
  }));
  let assigned = exact.reduce((s, l) => s + l.count, 0);
  const remOrder = [...exact].sort((a, b) => (b.exact - b.count) - (a.exact - a.count));
  let ri = 0;
  while (assigned < 100 && remOrder.length > 0) {
    remOrder[ri % remOrder.length].count++;
    assigned++;
    ri++;
  }

  const gridColors = [];
  for (const l of exact) {
    for (let k = 0; k < l.count; k++) gridColors.push(l.color || palette.squares[3]);
  }
  while (gridColors.length < 100) gridColors.push(palette.squares[0]);

  const cell = 20;
  const gap = 3;
  const sq = cell - gap;
  const gx0 = 36;
  const gy0 = 72;
  const rects = [];
  const cssLines = [];

  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gx0 + c * cell;
    const y = gy0 + r * cell;
    const bucket = Math.floor(i / 10);
    rects.push(
      `<rect class="lg l${bucket}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${gridColors[i]}"/>`,
    );
  }
  for (let b = 0; b < 10; b++) {
    const s = (b * 1.8).toFixed(1);
    const e = (b * 1.8 + 5).toFixed(1);
    cssLines.push(`
      .l${b} { animation: lg_${b} ${LOOP_SECONDS}s ease-out infinite; }
      @keyframes lg_${b} {
        0%, ${s}% { opacity: 0.08; transform: scale(0.75); }
        ${e}%, 88% { opacity: 1; transform: scale(1); }
        95%, 100% { opacity: 0.08; transform: scale(0.75); }
      }
    `);
  }

  const usedParts = ['languages', '1 square = 1%'];
  const legendItems = exact.map((l, i) => {
    const y = 92 + i * 34;
    usedParts.push(l.name, `${l.count}%`);
    return `
      <g>
        <rect x="282" y="${y - 11}" width="12" height="12" rx="3" fill="${l.color || palette.squares[3]}"/>
        <text x="304" y="${y}" class="mono" font-size="14" font-weight="400" fill="${palette.text}">${escXml(l.name)}</text>
        <text x="${width - 36}" y="${y}" text-anchor="end" class="mono" font-size="14" font-weight="700" fill="${palette.secondary}">${l.count}%</text>
      </g>
    `;
  });

  const badge = data.isSample ? sampleBadge(width - 24, 18, palette) : '';
  const body = `
    ${cardHeader('languages', '1 square = 1%', palette, badge)}
    <g>${rects.join('')}</g>
    <g>${legendItems.join('')}</g>
  `;

  return wrapSvg({
    width,
    height,
    title: 'Languages distribution',
    mode,
    palette,
    styles: `.lg { transform-box: fill-box; transform-origin: center; }\n${cssLines.join('\n')}`,
    body,
    usedText: usedParts.join(' '),
  });
}

// ---------------------------------------------------------------------------
// 6. Streak card (1280 x 310): full-year graph + longest streak sweep
// ---------------------------------------------------------------------------

async function renderStreakCard(data, mode, palette) {
  const width = 1280;
  const height = 310;
  const weeks = data.calendar.weeks || [];
  const { days, longest, current } = computeStreaks(data.calendar);
  const totalContrib = data.calendar.totalContributions ?? days.reduce((s, d) => s + d.contributionCount, 0);

  const cell = 16.4;
  const gap = 3;
  const sq = cell - gap;
  const gx0 = 32;
  const gy0 = 76;

  // Map date -> flat index for longest streak detection
  const dateToIdx = new Map();
  days.forEach((d, idx) => dateToIdx.set(d.date, idx));

  const rects = [];
  const cssLines = [];

  for (let wi = 0; wi < weeks.length; wi++) {
    const colDays = weeks[wi].contributionDays || [];
    for (let di = 0; di < colDays.length; di++) {
      const d = colDays[di];
      const idx = dateToIdx.get(d.date) ?? -1;
      const inLongest = idx >= longest.startIdx && idx <= longest.endIdx && longest.len > 0;
      const lvl =
        d.contributionLevel === 'FOURTH_QUARTILE'
          ? 4
          : d.contributionLevel === 'THIRD_QUARTILE'
          ? 3
          : d.contributionLevel === 'SECOND_QUARTILE'
          ? 2
          : d.contributionLevel === 'FIRST_QUARTILE'
          ? 1
          : 0;
      const x = (gx0 + wi * cell).toFixed(1);
      const y = (gy0 + di * cell).toFixed(1);
      const fill = palette.squares[lvl];
      if (inLongest) {
        const offset = idx - longest.startIdx;
        const pct = Math.min(72, 22 + offset * 2.1).toFixed(1);
        const pct2 = Math.min(78, 26 + offset * 2.1).toFixed(1);
        const cls = `ls_${offset}`;
        rects.push(`<rect class="${cls}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${palette.squares[4]}"/>`);
        cssLines.push(`
          .${cls} { animation: lsk_${offset} ${LOOP_SECONDS}s ease-out infinite; }
          @keyframes lsk_${offset} {
            0%, 4% { opacity: 0.1; fill: ${fill}; }
            14%, ${pct}% { opacity: 1; fill: ${fill}; }
            ${pct2}%, 88% { opacity: 1; fill: ${palette.squares[4]}; stroke: ${palette.text}; stroke-width: 0.8; }
            95%, 100% { opacity: 0.1; fill: ${fill}; stroke-width: 0; }
          }
        `);
      } else {
        const bucket = Math.min(11, Math.floor((wi / Math.max(1, weeks.length)) * 12));
        rects.push(`<rect class="sk_${bucket}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${fill}"/>`);
      }
    }
  }

  for (let b = 0; b < 12; b++) {
    const s = (b * 1.1).toFixed(1);
    const e = (b * 1.1 + 5).toFixed(1);
    cssLines.push(`
      .sk_${b} { animation: skb_${b} ${LOOP_SECONDS}s ease-out infinite; }
      @keyframes skb_${b} {
        0%, ${s}% { opacity: 0.12; }
        ${e}%, 88% { opacity: 1; }
        95%, 100% { opacity: 0.12; }
      }
    `);
  }

  const statX = 948;
  const statsBlock = [
    { label: 'Total contributions', value: totalContrib.toLocaleString('en-US'), sub: 'past 12 months' },
    {
      label: 'Current streak',
      value: `${current.len} days`,
      sub: current.len > 0 ? `${formatShortDate(current.start)} – ${formatShortDate(current.end)}` : 'no active streak',
    },
    {
      label: 'Longest streak',
      value: `${longest.len} days`,
      sub: longest.len > 0 ? `${formatShortDate(longest.start)} – ${formatShortDate(longest.end)}` : '—',
    },
  ];

  const statsSvg = statsBlock
    .map((s, i) => {
      const y = 96 + i * 66;
      return `
        <g>
          <text x="${statX}" y="${y}" class="mono" font-size="12" font-weight="400" fill="${palette.secondary}">${escXml(s.label)}</text>
          <text x="${statX}" y="${y + 24}" class="mono" font-size="22" font-weight="700" fill="${i === 2 ? palette.squares[3] : palette.text}">${escXml(s.value)}</text>
          <text x="${statX}" y="${y + 40}" class="mono" font-size="11.5" font-weight="400" fill="${palette.secondary}">${escXml(s.sub)}</text>
        </g>
      `;
    })
    .join('');

  const legendX = gx0;
  const legendY = 232;
  const legendSwatches = palette.squares
    .map((col, i) => `<rect x="${legendX + 42 + i * 18}" y="${legendY - 11}" width="13" height="13" rx="2.5" fill="${col}"/>`)
    .join('');

  const badge = data.isSample ? sampleBadge(width - 24, 18, palette) : '';
  const body = `
    ${cardHeader('streak', 'contribution calendar', palette, badge)}
    <g>${rects.join('')}</g>
    <text x="${legendX}" y="${legendY}" class="mono" font-size="11.5" fill="${palette.secondary}">Less</text>
    ${legendSwatches}
    <text x="${legendX + 136}" y="${legendY}" class="mono" font-size="11.5" fill="${palette.secondary}">More</text>
    <rect x="${legendX + 205}" y="${legendY - 11}" width="13" height="13" rx="2.5" fill="${palette.squares[4]}" stroke="${palette.text}" stroke-width="0.9"/>
    <text x="${legendX + 226}" y="${legendY}" class="mono" font-size="11.5" fill="${palette.secondary}">Longest streak</text>
    <line x1="${statX - 24}" y1="68" x2="${statX - 24}" y2="274" stroke="${palette.border}" stroke-width="1"/>
    ${statsSvg}
  `;

  return wrapSvg({
    width,
    height,
    title: 'Contribution streak',
    mode,
    palette,
    styles: cssLines.join('\n'),
    body,
    usedText: `streak contribution calendar Less More Longest streak Total contributions Current streak days – ${totalContrib} ${current.len} ${longest.len} ${formatShortDate(current.start)} ${formatShortDate(current.end)} ${formatShortDate(longest.start)} ${formatShortDate(longest.end)}`,
  });
}

// ---------------------------------------------------------------------------
// 7. Projects heading + 4 project cards (630 x 200 each)
// ---------------------------------------------------------------------------

async function renderSectionHeading(title, subtitle, mode, palette) {
  const width = 1280;
  const height = 64;
  const subX = 58 + title.length * 9.8;
  const body = `
    <rect x="28" y="27" width="10" height="10" rx="2" fill="${palette.squares[3]}"/>
    <text x="48" y="37" class="mono" font-size="15.5" font-weight="700" fill="${palette.text}">${escXml(title)}</text>
    <text x="${subX}" y="37" class="mono" font-size="13" font-weight="400" fill="${palette.secondary}">${escXml(subtitle)}</text>
  `;
  return wrapSvg({
    width,
    height,
    title: `${title} heading`,
    mode,
    palette,
    styles: '',
    body,
    usedText: `${title} ${subtitle}`,
  });
}

async function renderProjectCard(project, index, mode, palette) {
  const width = 630;
  const height = 200;
  const lines = wrapText(project.description || '', 54).slice(0, 2);
  const tags = (project.tags || []).slice(0, 3);
  const usedParts = [project.name, project.language || '', '↗', ...lines, ...tags];

  let tagX = 32;
  const tagY = 152;
  const tagNodes = tags.map((tag, ti) => {
    const w = tag.length * 7.8 + 20;
    const node = `
      <g class="ptag pt_${ti}">
        <rect x="${tagX}" y="${tagY}" width="${w.toFixed(1)}" height="24" rx="12" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
        <text x="${(tagX + w / 2).toFixed(1)}" y="${tagY + 15.5}" text-anchor="middle" class="mono" font-size="11.5" fill="${palette.secondary}">${escXml(tag)}</text>
      </g>
    `;
    tagX += w + 8;
    return node;
  });

  const descNodes = lines
    .map(
      (ln, li) =>
        `<text x="32" y="${88 + li * 23}" class="mono" font-size="13.5" fill="${palette.secondary}">${escXml(ln)}</text>`,
    )
    .join('');

  const styles = `
    .pdot { animation: pdotPulse ${LOOP_SECONDS}s ease-out infinite; }
    @keyframes pdotPulse {
      0%, ${(index * 2.5).toFixed(1)}% { opacity: 0.15; }
      ${(index * 2.5 + 8).toFixed(1)}%, 88% { opacity: 1; }
      95%, 100% { opacity: 0.15; }
    }
    .pbody { animation: pbodyIn ${LOOP_SECONDS}s ease-out infinite; }
    @keyframes pbodyIn {
      0%, ${(index * 2 + 2).toFixed(1)}% { opacity: 0; transform: translateY(6px); }
      ${(index * 2 + 9).toFixed(1)}%, 88% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = `
    <g class="pdot">
      <rect x="32" y="34" width="10" height="10" rx="2" fill="${palette.squares[3]}"/>
      <text x="50" y="44" class="mono" font-size="17" font-weight="700" fill="${palette.text}">${escXml(project.name)}</text>
      <text x="${width - 32}" y="44" text-anchor="end" class="mono" font-size="17" font-weight="400" fill="${palette.squares[3]}">↗</text>
    </g>
    <g class="pbody">
      ${descNodes}
      <g>
        <circle cx="${width - 32 - (project.language || '').length * 8 - 12}" cy="164" r="5" fill="${project.languageColor || palette.squares[3]}"/>
        <text x="${width - 32}" y="168" text-anchor="end" class="mono" font-size="12.5" font-weight="400" fill="${palette.text}">${escXml(project.language || '')}</text>
      </g>
      ${tagNodes.join('')}
    </g>
  `;

  return wrapSvg({
    width,
    height,
    title: project.name,
    mode,
    palette,
    styles,
    body,
    usedText: usedParts.join(' '),
  });
}

// ---------------------------------------------------------------------------
// 8. Link buttons (300 x 106 each)
// ---------------------------------------------------------------------------

async function renderLinkCard(link, index, mode, palette) {
  const width = 300;
  const height = 106;
  const s = (index * 2.5).toFixed(1);
  const e = (index * 2.5 + 8).toFixed(1);
  const styles = `
    .lk { animation: lkIn ${LOOP_SECONDS}s ease-out infinite; }
    @keyframes lkIn {
      0%, ${s}% { opacity: 0.15; transform: translateY(5px); }
      ${e}%, 88% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0.15; transform: translateY(5px); }
    }
  `;

  const body = `
    <g class="lk">
      <rect x="22" y="29" width="48" height="48" rx="10" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
      ${renderIcon(link.icon, 26, 33, 40, mode, palette)}
      <text x="86" y="49" class="mono" font-size="15.5" font-weight="700" fill="${palette.text}">${escXml(link.label)}</text>
      <text x="86" y="70" class="mono" font-size="12" font-weight="400" fill="${palette.secondary}">${escXml(link.handle)}</text>
    </g>
  `;

  return wrapSvg({
    width,
    height,
    title: `${link.label} — ${link.handle}`,
    mode,
    palette,
    styles,
    body,
    usedText: `${link.label}${link.handle}`,
  });
}

// ---------------------------------------------------------------------------
// 9. Footer card (1280 x 96): git push origin main + square bar
// ---------------------------------------------------------------------------

async function renderFooterCard(mode, palette) {
  const width = 1280;
  const height = 96;
  const count = 24;
  const bx0 = 330;
  const bw = 18;
  const bgap = 5;
  const by = 39;

  const rects = [];
  const cssLines = [];

  for (let i = 0; i < count; i++) {
    const shade = i < 6 ? 1 : i < 14 ? 2 : i < 20 ? 3 : 4;
    const x = bx0 + i * (bw + bgap);
    const s = (4 + i * 1.1).toFixed(1);
    const e = (4 + i * 1.1 + 3).toFixed(1);
    rects.push(`<rect x="${x}" y="${by}" width="${bw}" height="${bw}" rx="3" fill="${palette.squares[0]}"/>`);
    rects.push(`<rect class="fb_${i}" x="${x}" y="${by}" width="${bw}" height="${bw}" rx="3" fill="${palette.squares[shade]}"/>`);
    cssLines.push(`
      .fb_${i} { animation: fbi_${i} ${LOOP_SECONDS}s ease-out infinite; }
      @keyframes fbi_${i} {
        0%, ${s}% { opacity: 0; }
        ${e}%, 88% { opacity: 1; }
        95%, 100% { opacity: 0; }
      }
    `);
  }

  const styles = `
    .fdone { animation: fDone ${LOOP_SECONDS}s ease-out infinite; }
    @keyframes fDone {
      0%, 33% { opacity: 0; }
      38%, 88% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
    ${cssLines.join('\n')}
  `;

  const body = `
    <text x="32" y="54" class="mono" font-size="14.5" font-weight="400" fill="${palette.secondary}">$ <tspan fill="${palette.text}" font-weight="700">git push origin main</tspan></text>
    <g>${rects.join('')}</g>
    <text class="mono fdone" x="${width - 32}" y="54" text-anchor="end" font-size="14.5" font-weight="700" fill="${palette.squares[3]}">Everything up-to-date</text>
  `;

  return wrapSvg({
    width,
    height,
    title: 'Footer — git push origin main',
    mode,
    palette,
    styles,
    body,
    usedText: '$ git push origin main Everything up-to-date',
  });
}

// ---------------------------------------------------------------------------
// README.md generator
// ---------------------------------------------------------------------------

function pictureTag(name, alt, widthAttr) {
  return (
    `<picture>` +
    `<source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${name}-dark.svg">` +
    `<source media="(prefers-color-scheme: light)" srcset="./profile/cards/${name}-light.svg">` +
    `<img alt="${escXml(alt)}" src="./profile/cards/${name}-dark.svg" width="${widthAttr}">` +
    `</picture>`
  );
}

function buildCardPairs(items, prefix) {
  const blocks = [];
  for (let i = 0; i < items.length; i += 2) {
    const pair = [];
    for (let j = i; j < Math.min(items.length, i + 2); j++) {
      const p = items[j];
      pair.push(
        `  <a href="${escXml(p.url)}">${pictureTag(`${prefix}-${j}`, `${p.name} — ${p.description}`, '49%')}</a>`,
      );
    }
    blocks.push(`<p align="center">\n${pair.join('\n')}\n</p>`);
  }
  return blocks.join('\n\n');
}

function buildReadme(config) {
  const projects = config.projects || [];
  const freelance = config.freelance || [];
  const links = (config.links || []).slice(0, 4);

  const linkBtn = (l, i) =>
    `<a href="${escXml(l.url)}">${pictureTag(`link-${i}`, `${l.label}: ${l.handle}`, '23%')}</a>`;

  const freelanceSection =
    freelance.length > 0
      ? `

<p align="center">
  ${pictureTag('freelance-heading', 'Freelance', '100%')}
</p>

${buildCardPairs(freelance, 'freelance')}`
      : '';

  return `<p align="center">
  ${pictureTag('header', `${config.headerName} — ${config.role}`, '100%')}
</p>

<p align="center">
  ${pictureTag('about', 'About me — git log graph', '100%')}
</p>

<p align="center">
  ${pictureTag('stack', 'Tech stack tiles', '100%')}
</p>

<p align="center">
  ${pictureTag('stats', 'GitHub stats', '49%')}
  ${pictureTag('languages', 'Most used languages', '49%')}
</p>

<p align="center">
  ${pictureTag('streak', 'Contribution calendar and streak', '100%')}
</p>

<p align="center">
  ${pictureTag('projects-heading', 'Projects', '100%')}
</p>

${buildCardPairs(projects, 'project')}${freelanceSection}

<p align="center">
  ${links.map(linkBtn).join('\n  ')}
</p>

<p align="center">
  ${pictureTag('footer', 'git push origin main — Everything up-to-date', '100%')}
</p>
`;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const config = JSON.parse(await fs.readFile(configPath, 'utf8'));

  let data;
  try {
    const raw = await fs.readFile(dataPath, 'utf8');
    data = { ...JSON.parse(raw), isSample: false };
    console.log(`Loaded fetched GitHub data from ${dataPath}`);
  } catch {
    data = buildSampleData();
    console.log('No profile/data/github.json found — using sample data (with "Sample data" label).');
  }

  const portraitGrid = await loadPortraitGrid(config);
  await fs.mkdir(cardsDir, { recursive: true });

  const modes = ['light', 'dark'];
  let written = 0;

  for (const mode of modes) {
    const palette = config.colors[mode];
    const outputs = [
      ['header', await renderHeaderCard(config, portraitGrid, mode, palette)],
      ['about', await renderAboutCard(config, mode, palette)],
      ['stack', await renderStackCard(config, mode, palette)],
      ['stats', await renderStatsCard(data, mode, palette)],
      ['languages', await renderLanguagesCard(data, mode, palette)],
      ['streak', await renderStreakCard(data, mode, palette)],
      ['projects-heading', await renderSectionHeading('projects', 'ls ~/repos', mode, palette)],
      ['footer', await renderFooterCard(mode, palette)],
    ];

    const projects = config.projects || [];
    for (let i = 0; i < projects.length; i++) {
      outputs.push([`project-${i}`, await renderProjectCard(projects[i], i, mode, palette)]);
    }

    const freelance = config.freelance || [];
    if (freelance.length > 0) {
      outputs.push(['freelance-heading', await renderSectionHeading('freelance', 'ls ~/freelance', mode, palette)]);
      for (let i = 0; i < freelance.length; i++) {
        outputs.push([`freelance-${i}`, await renderProjectCard(freelance[i], i, mode, palette)]);
      }
    }

    const links = (config.links || []).slice(0, 4);
    for (let i = 0; i < links.length; i++) {
      outputs.push([`link-${i}`, await renderLinkCard(links[i], i, mode, palette)]);
    }

    for (const [name, svg] of outputs) {
      const file = path.join(cardsDir, `${name}-${mode}.svg`);
      await fs.writeFile(file, svg, 'utf8');
      written++;
    }
  }

  await fs.writeFile(readmePath, buildReadme(config), 'utf8');
  console.log(`Rendered ${written} SVG cards into ${cardsDir} and updated ${readmePath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
