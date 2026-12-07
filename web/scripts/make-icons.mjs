// Generates the PWA icons (PNG, no dependencies: zlib + a tiny PNG encoder) and the SVG favicon.
// Monogram: a white "W" drawn as one round-jointed stroke on the accent colour (#2251CC).
//   node web/scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, '..', 'public');
const ACCENT = [0x22, 0x51, 0xcc];
const INK = [0xff, 0xff, 0xff];

// W polyline in unit space and stroke width (same geometry as favicon.svg).
const W = [[0.24, 0.3], [0.37, 0.7], [0.5, 0.4], [0.63, 0.7], [0.76, 0.3]];
const STROKE = 0.075;

// ---------------------------------------------------------------- PNG encoder
const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- drawing (signed distance fields)
function segDist(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
function roundBoxDist(px, py, half, r) {
  const qx = Math.abs(px - 0.5) - (half - r);
  const qy = Math.abs(py - 0.5) - (half - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
const cover = (d, px) => Math.max(0, Math.min(1, 0.5 - d / px)); // 1 inside, AA over one pixel

/**
 * size: pixels; radius: corner radius as a fraction (0 = full bleed square);
 * scale: monogram scale around the centre (maskable icons keep it in the safe zone).
 */
function drawIcon(size, { radius = 0.22, scale = 1 } = {}) {
  const px = 1 / size;
  const pts = W.map(([x, y]) => [0.5 + (x - 0.5) * scale, 0.5 + (y - 0.5) * scale]);
  const half = (STROKE * scale) / 2;
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) * px;
      const v = (y + 0.5) * px;
      const bg = radius > 0 ? cover(roundBoxDist(u, v, 0.5, radius), px) : 1;
      let d = Infinity;
      for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segDist(u, v, pts[i], pts[i + 1]));
      const fg = cover(d - half, px);
      const i4 = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) out[i4 + c] = Math.round(ACCENT[c] * (1 - fg) + INK[c] * fg);
      out[i4 + 3] = Math.round(255 * bg);
    }
  }
  return encodePng(size, out);
}

function svgFavicon() {
  const p = W.map(([x, y]) => `${(x * 64).toFixed(1)} ${(y * 64).toFixed(1)}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#2251CC"/>
  <path d="M${p.join(' L')}" fill="none" stroke="#fff" stroke-width="${(STROKE * 64).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;
}

mkdirSync(join(pub, 'icons'), { recursive: true });
const files = {
  'icons/icon-192.png': drawIcon(192),
  'icons/icon-512.png': drawIcon(512),
  'icons/icon-maskable-512.png': drawIcon(512, { radius: 0, scale: 0.78 }),
  'icons/apple-touch-icon.png': drawIcon(180, { radius: 0, scale: 0.9 }),
  'favicon.svg': svgFavicon(),
};
for (const [name, data] of Object.entries(files)) {
  writeFileSync(join(pub, name), data);
  console.log(`wrote public/${name} (${data.length} bytes)`);
}
