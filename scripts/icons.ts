// Draws the app icons: the plate of the mockup, on the app background.
// No dependencies; writes PNG with node:zlib. Run after changing the palette:
//
//   node scripts/icons.ts

import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const OUT = new URL('../web/icons/', import.meta.url);

const BG = [0xf3, 0xf4, 0xf1];
const PLATE = [0xff, 0xff, 0xff];
const RIM = [0xe6, 0xe7, 0xe3];
// veg, protein, carb, fat: the drawing order of PLAN.md 8.3.
const WEDGES: { share: number; colour: number[] }[] = [
  { share: 30, colour: [0x5e, 0x9c, 0x62] },
  { share: 30, colour: [0xea, 0x80, 0x64] },
  { share: 25, colour: [0xf2, 0xc3, 0x5a] },
  { share: 15, colour: [0x4b, 0x56, 0x40] },
];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(data.length + 8, crc32(out.subarray(4, data.length + 8)));
  return out;
}

function png(size: number, rgb: Uint8Array): Uint8Array {
  const raw = new Uint8Array(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0; // filter: none
    raw.set(rgb.subarray(y * size * 3, (y + 1) * size * 3), y * (size * 3 + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, size);
  view.setUint32(4, size);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 2;  // colour type: truecolour
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', new Uint8Array(deflateSync(raw, { level: 9 }))),
    chunk('IEND', new Uint8Array(0)),
  ];
  const total = parts.reduce((n, p) => n + p.length, 0);
  const file = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  return file;
}

/** The colour of one point, or null for "whatever is behind". */
function sample(x: number, y: number, size: number, padding: number): number[] {
  const c = size / 2;
  const dx = x - c;
  const dy = y - c;
  const r = Math.hypot(dx, dy);
  const plateR = (size / 2) * (1 - padding);
  if (r > plateR) return BG;
  if (r > plateR * 0.985) return RIM;
  const wedgeR = plateR * 0.78;
  if (r > wedgeR) return PLATE;
  // Angle from 12 o'clock, clockwise.
  let angle = Math.atan2(dx, -dy);
  if (angle < 0) angle += Math.PI * 2;
  const gap = size * 0.012;
  let start = 0;
  for (const wedge of WEDGES) {
    const end = start + (wedge.share / 100) * Math.PI * 2;
    if (angle >= start && angle < end) {
      // Keep a soft gap between wedges by falling back to the plate colour.
      const arcToEdge = Math.min(angle - start, end - angle) * r;
      if (arcToEdge < gap) return PLATE;
      return wedge.colour;
    }
    start = end;
  }
  return PLATE;
}

function draw(size: number, padding: number): Uint8Array {
  const rgb = new Uint8Array(size * size * 3);
  const steps = 3; // supersampling, for smooth edges
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < steps; sy++) {
        for (let sx = 0; sx < steps; sx++) {
          const colour = sample(x + (sx + 0.5) / steps, y + (sy + 0.5) / steps, size, padding);
          r += colour[0] as number;
          g += colour[1] as number;
          b += colour[2] as number;
        }
      }
      const n = steps * steps;
      const at = (y * size + x) * 3;
      rgb[at] = Math.round(r / n);
      rgb[at + 1] = Math.round(g / n);
      rgb[at + 2] = Math.round(b / n);
    }
  }
  return rgb;
}

// padding: how much background shows around the plate. The maskable icon keeps
// more, because iOS and Android crop a maskable icon to their own shape.
const FILES: { name: string; size: number; padding: number }[] = [
  { name: 'apple-touch-icon.png', size: 180, padding: 0.12 },
  { name: 'icon-192.png', size: 192, padding: 0.12 },
  { name: 'icon-512.png', size: 512, padding: 0.12 },
  { name: 'icon-maskable-512.png', size: 512, padding: 0.26 },
];

for (const file of FILES) {
  const bytes = png(file.size, draw(file.size, file.padding));
  writeFileSync(new URL(file.name, OUT), bytes);
  console.log(`${file.name.padEnd(26)} ${file.size}px  ${(bytes.byteLength / 1024).toFixed(1)} kB`);
}
