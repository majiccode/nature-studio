#!/usr/bin/env node
// Generates tileable procedural bark textures into /assets.
// Pure Node (zlib only) so the textures can be regenerated without deps:
//   node tools/gen-bark-textures.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 512;
const OUT_DIR = path.join(__dirname, '..', 'assets');

// --- deterministic helpers -------------------------------------------------
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 362437);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Tileable value noise. x/y are in [0,1); perX/perY are integer lattice counts.
function vnoise(x, y, perX, perY, seed) {
  const px = x * perX;
  const py = y * perY;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const u = fade(fx);
  const v = fade(fy);
  const wrap = (n, p) => ((n % p) + p) % p;
  const x0 = wrap(ix, perX);
  const x1 = wrap(ix + 1, perX);
  const y0 = wrap(iy, perY);
  const y1 = wrap(iy + 1, perY);
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

function fbm(x, y, perX, perY, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = perX;
  let py = perY;
  for (let o = 0; o < octaves; o++) {
    sum += vnoise(x, y, Math.max(1, Math.round(px)), Math.max(1, Math.round(py)), seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

// --- species definitions ---------------------------------------------------
const SPECIES = {
  oak: {
    seed: 101,
    contrast: 0.92,
    grain: { perX: 5, perY: 2, octaves: 5 },
    fissure: 0.72,
    plate: 0,
    lenticel: 0,
    fibre: 0,
    knots: [
      { u: 0.31, v: 0.24, r: 0.075 },
      { u: 0.69, v: 0.61, r: 0.06 },
      { u: 0.47, v: 0.83, r: 0.052 }
    ]
  },
  birch: {
    seed: 202,
    contrast: 0.5,
    grain: { perX: 3, perY: 3, octaves: 3 },
    fissure: 0.12,
    plate: 0,
    lenticel: 0.85,
    fibre: 0,
    knots: [
      { u: 0.24, v: 0.4, r: 0.05 },
      { u: 0.63, v: 0.22, r: 0.042 },
      { u: 0.78, v: 0.72, r: 0.058 }
    ]
  },
  redwood: {
    seed: 303,
    contrast: 0.85,
    grain: { perX: 9, perY: 1, octaves: 5 },
    fissure: 0.55,
    plate: 0,
    lenticel: 0,
    fibre: 0.8,
    knots: [
      { u: 0.4, v: 0.33, r: 0.07 },
      { u: 0.74, v: 0.68, r: 0.05 }
    ]
  },
  pine: {
    seed: 404,
    contrast: 0.8,
    grain: { perX: 6, perY: 6, octaves: 4 },
    fissure: 0.25,
    plate: 0.85,
    lenticel: 0,
    fibre: 0,
    knots: [
      { u: 0.35, v: 0.27, r: 0.065 },
      { u: 0.66, v: 0.58, r: 0.055 },
      { u: 0.5, v: 0.82, r: 0.045 }
    ]
  },
  willow: {
    seed: 505,
    contrast: 0.62,
    grain: { perX: 11, perY: 2, octaves: 4 },
    fissure: 0.35,
    plate: 0,
    lenticel: 0,
    fibre: 0.5,
    knots: [
      { u: 0.28, v: 0.55, r: 0.048 },
      { u: 0.72, v: 0.3, r: 0.04 }
    ]
  },
  dark: {
    seed: 606,
    contrast: 1.0,
    grain: { perX: 8, perY: 3, octaves: 5 },
    fissure: 0.85,
    plate: 0,
    lenticel: 0,
    fibre: 0.35,
    knots: [
      { u: 0.38, v: 0.22, r: 0.055 },
      { u: 0.7, v: 0.64, r: 0.05 },
      { u: 0.5, v: 0.86, r: 0.04 }
    ]
  },
  acer: {
    seed: 707,
    contrast: 0.7,
    grain: { perX: 7, perY: 2, octaves: 5 },
    fissure: 0.45,
    plate: 0,
    lenticel: 0,
    fibre: 0.25,
    knots: [
      { u: 0.3, v: 0.3, r: 0.058 },
      { u: 0.68, v: 0.54, r: 0.05 },
      { u: 0.46, v: 0.8, r: 0.044 }
    ]
  }
};

function knotField(x, y, knots, seed) {
  let h = 0;
  let shade = 0;
  for (let k = 0; k < knots.length; k++) {
    const knot = knots[k];
    let dx = x - knot.u;
    let dy = y - knot.v;
    // wrap so knots survive tiling
    if (dx > 0.5) dx -= 1;
    if (dx < -0.5) dx += 1;
    if (dy > 0.5) dy -= 1;
    if (dy < -0.5) dy += 1;
    const d = Math.hypot(dx, dy * 0.82) / knot.r;
    if (d > 3.4) continue;
    const falloff = Math.exp(-d * d * 0.9);
    const wob = fbm(x * 4 + k * 3.1, y * 4, 4, 4, 3, seed + k * 31) - 0.5;
    const ring = Math.sin(d * 9 + wob * 5) * 0.5 + 0.5;
    const core = smoothstep(0.5, 0.0, d);
    h += (ring * 0.55 - core * 0.95) * falloff;
    shade -= core * 0.5 * falloff;
    shade += ring * 0.1 * falloff;
  }
  return { h, shade };
}

function generate(name, cfg) {
  const rng = mulberry32(cfg.seed);
  const pixels = Buffer.alloc(SIZE * SIZE * 4);
  const g = cfg.grain;

  for (let py = 0; py < SIZE; py++) {
    const v = py / SIZE;
    for (let px = 0; px < SIZE; px++) {
      const u = px / SIZE;

      // Base grain, anisotropic so it reads as bark running vertically.
      let h = fbm(u, v, g.perX, g.perY, g.octaves, cfg.seed);

      // Fissures: ridged noise pulled toward vertical channels.
      const ridge = 1 - Math.abs(h * 2 - 1);
      h = lerp(h, Math.pow(ridge, 2.4), cfg.fissure);

      // Long vertical fibres (redwood / willow).
      if (cfg.fibre > 0) {
        const fib = fbm(u, v, g.perX * 3, 1, 4, cfg.seed + 91);
        const fibreLine = Math.pow(1 - Math.abs(fib * 2 - 1), 3);
        h = lerp(h, fibreLine, cfg.fibre * 0.7);
      }

      // Scaly plates (pine).
      if (cfg.plate > 0) {
        const plate = fbm(u, v, g.perX, g.perY, 4, cfg.seed + 53);
        const edge = 1 - Math.abs(plate * 2 - 1);
        const crack = smoothstep(0.34, 0.0, edge);
        h = lerp(h, plate * 0.6 + crack * 0.55, cfg.plate);
      }

      // Horizontal birch lenticels.
      if (cfg.lenticel > 0) {
        const band = fbm(u, v, 2, 24, 3, cfg.seed + 11);
        const dash = smoothstep(0.52, 0.78, band) * smoothstep(0.12, 0.02, Math.abs(((v * 38) % 1) - 0.5));
        h = lerp(h, h - dash * 0.9, cfg.lenticel);
      }

      const knot = knotField(u, v, cfg.knots, cfg.seed);
      h += knot.h;

      // Fine tooth/grain to keep it from looking like smooth noise. Kept
      // restrained so the bump map reads ridges instead of pixel static.
      const fine = vnoise(u, v, 64, 64, cfg.seed + 777);
      h += (fine - 0.5) * 0.04;

      let lum = 0.5 + (h - 0.5) * (1.4 * cfg.contrast);
      lum += knot.shade;
      lum = clamp(lum, 0, 1);
      // Lift into a mid-gray range so canvas 'overlay' has headroom.
      let c = Math.round(clamp(0.22 + lum * 0.62, 0, 1) * 255);
      c = clamp(c, 8, 248);

      const i = (py * SIZE + px) * 4;
      pixels[i] = c;
      pixels[i + 1] = c;
      pixels[i + 2] = c;
      pixels[i + 3] = 255;
    }
  }

  return pixels;
}

// --- minimal PNG encoder ---------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(pixels, w, h) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// --- main ------------------------------------------------------------------
if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

const manifest = {};
for (const [name, cfg] of Object.entries(SPECIES)) {
  const pixels = generate(name, cfg);
  const png = encodePNG(pixels, SIZE, SIZE);
  fs.writeFileSync(path.join(OUT_DIR, `bark-${name}.png`), png);
  manifest[name] = {
    file: `bark-${name}.png`,
    size: SIZE,
    knots: cfg.knots
  };
  console.log(`wrote assets/bark-${name}.png (${(png.length / 1024).toFixed(0)} KB)`);
}

fs.writeFileSync(
  path.join(OUT_DIR, 'bark-textures.json'),
  JSON.stringify(manifest, null, 2) + '\n'
);
console.log('wrote assets/bark-textures.json');
