// Procedurally generates the system-tray icons used by Electron.
// Outputs:
//   build/tray-iconTemplate.png        — 22×22, alpha-only template (macOS)
//   build/tray-iconTemplate@2x.png     — 44×44, retina template (macOS)
//   build/tray-icon.png                — 32×32, white-on-transparent (Win/Linux)
//
// Re-run with:  node scripts/generate-tray-icon.mjs

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { Buffer } from 'node:buffer';

const here = dirname(fileURLToPath(import.meta.url));
const buildDir = resolve(here, '..', 'build');
mkdirSync(buildDir, { recursive: true });

// ─── PNG encoder (RGBA, level-9 deflate, hand-rolled CRC) ──────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}
function makePng(w, h, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.writeUInt8(8, 8);   // bit depth
  ihdr.writeUInt8(6, 9);   // RGBA
  ihdr.writeUInt8(0, 10);  // compression
  ihdr.writeUInt8(0, 11);  // filter
  ihdr.writeUInt8(0, 12);  // interlace
  const stride = 1 + w * 4;
  const raw = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0; // None filter
    raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * stride + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// ─── Vector shape: ring + right-pointing play triangle ─────────────────────
// All measurements in normalized [0..1] coordinates. The actual pixel grid is
// supersampled 4× for clean edges at tray sizes.
function shapeCoverage(nx, ny) {
  // Center at (0.5, 0.5).
  const dx = nx - 0.5;
  const dy = ny - 0.5;
  const dist = Math.hypot(dx, dy);

  // Outer ring: 1.6px stroke at 22px == 0.073 thickness.
  const outer = 0.46;
  const inner = outer - 0.075;
  const onRing = dist >= inner && dist <= outer;

  // Play triangle pointing right. Apex slightly past center for optical balance.
  const tLeft = 0.34;
  const tRight = 0.70;
  const tHalfH = 0.22;
  let inTriangle = false;
  if (nx >= tLeft && nx <= tRight) {
    const t = (nx - tLeft) / (tRight - tLeft); // 0 at base → 1 at apex
    const allowedHalf = tHalfH * (1 - t);
    inTriangle = Math.abs(dy) <= allowedHalf;
  }

  return onRing || inTriangle;
}

function renderRgba(size, { color = [255, 255, 255] } = {}) {
  const out = new Uint8Array(size * size * 4);
  const SUPERSAMPLE = 4;
  const inv = 1 / SUPERSAMPLE;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const nx = (x + (sx + 0.5) * inv) / size;
          const ny = (y + (sy + 0.5) * inv) / size;
          if (shapeCoverage(nx, ny)) hits++;
        }
      }
      const cov = hits / (SUPERSAMPLE * SUPERSAMPLE);
      const idx = (y * size + x) * 4;
      out[idx + 0] = color[0];
      out[idx + 1] = color[1];
      out[idx + 2] = color[2];
      out[idx + 3] = Math.round(cov * 255);
    }
  }
  return out;
}

// ─── Emit ──────────────────────────────────────────────────────────────────
const variants = [
  { file: 'tray-iconTemplate.png', size: 22 },
  { file: 'tray-iconTemplate@2x.png', size: 44 },
  { file: 'tray-icon.png', size: 32 }
];

for (const v of variants) {
  const rgba = renderRgba(v.size);
  const png = makePng(v.size, v.size, rgba);
  const out = join(buildDir, v.file);
  writeFileSync(out, png);
  console.log(`wrote ${out} (${v.size}×${v.size}, ${png.length} bytes)`);
}
