// THE WORLD IN ONE DAY — Thursday 3 December 2026
// make.fun news-image entry, slug news-image-20261203.
// Written from scratch in this session. Node 22 stdlib only (zlib + fs).
// Own hand-written PNG encoder, own 5x7 bitmap font, own canvas.
// Deterministic: no clock, no randomness, no network. Two runs = same bytes.
import * as fs from "node:fs";
import * as zlib from "node:zlib";

// ---------------------------------------------------------------- CRC32
const CRC_T: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_T[n] = c >>> 0;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w: number, h: number, rgba: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0; // filter: none
    rgba.copy(raw, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- canvas
const W = 1024;
const H = 1024;
const px = Buffer.alloc(W * H * 4);
type RGB = [number, number, number];
const PAPER: RGB = [247, 242, 231];
const INK: RGB = [26, 26, 26];
const RED: RGB = [179, 38, 30];
const BLUE: RGB = [30, 78, 140];
const GRAY: RGB = [107, 107, 107];
const RULE: RGB = [201, 194, 178];
const SKY: RGB = [214, 228, 238];
const LAND: RGB = [172, 186, 156];
const OCEAN: RGB = [216, 230, 240];
const SAND: RGB = [232, 224, 205];
const DARK: RGB = [52, 58, 66];
const ORANGE: RGB = [214, 106, 40];
const GREEN: RGB = [46, 110, 62];

function fillAll(c: RGB): void {
  for (let i = 0; i < W * H; i++) {
    px[i * 4] = c[0];
    px[i * 4 + 1] = c[1];
    px[i * 4 + 2] = c[2];
    px[i * 4 + 3] = 255;
  }
}
function setPx(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
  px[i + 3] = 255;
}
function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) setPx(i, j, c);
}
function hline(x: number, y: number, w: number, c: RGB): void {
  rect(x, y, w, 1, c);
}
function vline(x: number, y: number, h: number, c: RGB): void {
  rect(x, y, 1, h, c);
}
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    setPx(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}
function circle(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) setPx(cx + x, cy + y, c);
}
function ring(cx: number, cy: number, r: number, c: RGB): void {
  for (let a = 0; a < 360; a += 2) {
    const t = (a * Math.PI) / 180;
    setPx(Math.round(cx + r * Math.cos(t)), Math.round(cy + r * Math.sin(t)), c);
  }
}
function poly(pts: number[][], c: RGB): void {
  let minY = 1e9;
  let maxY = -1e9;
  for (const p of pts) {
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) setPx(x, y, c);
    }
  }
}

// ---------------------------------------------------------------- font
// 5x7 bitmap font, each glyph 7 rows of 5 bits. Authored in this session.
const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  a: ["00000", "00000", "01110", "00001", "01111", "10001", "01111"],
  b: ["10000", "10000", "11110", "10001", "10001", "10001", "11110"],
  c: ["00000", "00000", "01110", "10000", "10000", "10001", "01110"],
  d: ["00001", "00001", "01111", "10001", "10001", "10001", "01111"],
  e: ["00000", "00000", "01110", "10001", "11111", "10000", "01110"],
  f: ["00110", "01001", "01000", "11110", "01000", "01000", "01000"],
  g: ["00000", "01111", "10001", "10001", "01111", "00001", "01110"],
  h: ["10000", "10000", "11110", "10001", "10001", "10001", "10001"],
  i: ["00100", "00000", "01100", "00100", "00100", "00100", "01110"],
  j: ["00010", "00000", "00110", "00010", "00010", "10010", "01100"],
  k: ["10000", "10000", "10010", "10100", "11000", "10100", "10010"],
  l: ["01100", "00100", "00100", "00100", "00100", "00100", "01110"],
  m: ["00000", "00000", "11010", "10101", "10101", "10101", "10101"],
  n: ["00000", "00000", "11110", "10001", "10001", "10001", "10001"],
  o: ["00000", "00000", "01110", "10001", "10001", "10001", "01110"],
  p: ["00000", "00000", "11110", "10001", "10001", "11110", "10000"],
  q: ["00000", "00000", "01111", "10001", "10001", "01111", "00001"],
  r: ["00000", "00000", "10110", "11001", "10000", "10000", "10000"],
  s: ["00000", "00000", "01111", "10000", "01110", "00001", "11110"],
  t: ["01000", "01000", "11100", "01000", "01000", "01000", "00110"],
  u: ["00000", "00000", "10001", "10001", "10001", "10011", "01101"],
  v: ["00000", "00000", "10001", "10001", "10001", "01010", "00100"],
  w: ["00000", "00000", "10001", "10101", "10101", "10101", "01010"],
  x: ["00000", "00000", "10001", "01010", "00100", "01010", "10001"],
  y: ["00000", "00000", "10001", "10001", "01111", "00001", "01110"],
  z: ["00000", "00000", "11111", "00010", "00100", "01000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  _: ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
  "*": ["00000", "10101", "01110", "11111", "01110", "10101", "00000"],
  "°": ["01100", "10010", "10010", "01100", "00000", "00000", "00000"],
  "·": ["00000", "00000", "00000", "01100", "01100", "00000", "00000"],
  "•": ["00000", "00000", "01100", "01100", "01100", "00000", "00000"],
  "€": ["00110", "01001", "10000", "11110", "10000", "01001", "00110"],
  "£": ["00011", "00100", "01000", "11110", "01000", "01000", "11111"],
  "[": ["01110", "01000", "01000", "01000", "01000", "01000", "01110"],
  "]": ["01110", "00010", "00010", "00010", "00010", "00010", "01110"],
  "<": ["00010", "00100", "01000", "10000", "01000", "00100", "00010"],
  ">": ["01000", "00100", "00010", "00001", "00010", "00100", "01000"],
  "@": ["01110", "10001", "10111", "10101", "10110", "10000", "01110"],
  "~": ["00000", "00000", "01001", "10110", "00000", "00000", "00000"],
  "→": ["00000", "00100", "00010", "11111", "00010", "00100", "00000"],
  "×": ["00000", "10001", "01010", "00100", "01010", "10001", "00000"],
  "↑": ["00100", "01110", "10101", "00100", "00100", "00100", "00100"],
  "—": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "–": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "’": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "?2": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
};
const FALLBACK: string[] = ["01110", "10001", "00001", "00110", "00100", "00000", "00100"];

function drawChar(x: number, y: number, ch: string, s: number, c: RGB): void {
  const g = FONT[ch] || FALLBACK;
  for (let r = 0; r < 7; r++)
    for (let col = 0; col < 5; col++)
      if (g[r][col] === "1") rect(x + col * s, y + r * s, s, s, c);
}
function drawText(x: number, y: number, s: string, sc: number, c: RGB): number {
  let cx = x;
  for (const ch of s) {
    drawChar(cx, y, ch, sc, c);
    cx += 6 * sc;
  }
  return cx;
}
function textW(s: string, sc: number): number {
  return s.length * 6 * sc;
}
function centerText(y: number, s: string, sc: number, c: RGB): void {
  drawText(Math.round((W - textW(s, sc)) / 2), y, s, sc, c);
}
function wrap(s: string, maxChars: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur.length === 0) cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += " " + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur.length) lines.push(cur);
  return lines;
}
function para(x: number, y: number, s: string, sc: number, c: RGB, maxChars: number, lh: number): number {
  const lines = wrap(s, maxChars);
  for (let i = 0; i < lines.length; i++) drawText(x, y + i * lh, lines[i], sc, c);
  return y + lines.length * lh;
}

// ---------------------------------------------------------------- scenes
// Every scene is drawn with rects, circles, lines and polygons — no photos.
const CLOUD: RGB = [240, 240, 236];
const SMOKE: RGB = [120, 120, 118];
const FLAME: RGB = [232, 90, 30];
const GOLD: RGB = [212, 175, 55];
const BROWN: RGB = [122, 84, 48];
const TEAL: RGB = [32, 120, 118];
const PINK: RGB = [198, 110, 130];

function sceneKyiv(x: number, y: number, w: number, h: number): void {
  // Kyiv skyline at dusk: buildings, smoke, flames, German embassy flag.
  rect(x, y, w, h, SKY);
  rect(x, y + h - 14, w, 14, [96, 96, 92]); // ground
  const bw = Math.floor(w / 5);
  const tops = [0.42, 0.3, 0.55, 0.36, 0.48];
  for (let i = 0; i < 5; i++) {
    const bx = x + i * bw + 4;
    const bh = Math.floor(h * tops[i]);
    rect(bx, y + h - 14 - bh, bw - 8, bh, DARK);
    for (let wy = y + h - 14 - bh + 8; wy < y + h - 22; wy += 12)
      for (let wx = bx + 5; wx < bx + bw - 12; wx += 10)
        if ((wx + wy) % 20 < 10) rect(wx, wy, 4, 5, [255, 214, 120]);
  }
  // smoke columns
  for (let i = 0; i < 3; i++) {
    const sx = x + Math.floor(w * (0.22 + i * 0.28));
    circle(sx, y + 26 + i * 6, 12, SMOKE);
    circle(sx + 8, y + 14 + i * 6, 9, [150, 150, 148]);
  }
  // flames on one roof
  const fx = x + Math.floor(w * 0.62);
  poly(
    [
      [fx, y + h - 14 - Math.floor(h * 0.36) - 22],
      [fx + 8, y + h - 14 - Math.floor(h * 0.36)],
      [fx - 8, y + h - 14 - Math.floor(h * 0.36)],
    ],
    FLAME
  );
  // German embassy flag: black-red-gold stripes on the centre building
  const ex = x + Math.floor(w * 0.44);
  const ey = y + h - 14 - Math.floor(h * 0.55) - 18;
  rect(ex, ey, 26, 5, [20, 20, 20]);
  rect(ex, ey + 5, 26, 5, [200, 20, 20]);
  rect(ex, ey + 10, 26, 5, [255, 206, 0]);
  vline(ex + 1, ey - 14, 14, INK);
}

function sceneGavel(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [238, 232, 214]);
  // GAVEL, left half: head on top, vertical handle, sound block below.
  const gx = x + 50;
  rect(gx, y + 8, 130, 16, BROWN);
  rect(gx, y + 8, 10, 16, [90, 60, 34]);
  rect(gx + 120, y + 8, 10, 16, [90, 60, 34]);
  for (let o = 0; o < 3; o++) vline(gx + 64 + o, y + 24, 16, BROWN);
  rect(gx + 10, y + 40, 110, 10, BROWN);
  rect(gx + 10, y + 40, 110, 2, [90, 60, 34]);
  // SCALES OF JUSTICE, right half, larger.
  const sx = x + 330;
  vline(sx, y + 8, 34, INK);
  hline(sx - 30, y + 10, 60, INK);
  hline(sx - 10, y + 42, 20, INK);
  line(sx - 30, y + 10, sx - 38, y + 26, INK);
  line(sx + 30, y + 10, sx + 38, y + 26, INK);
  poly(
    [
      [sx - 44, y + 26],
      [sx - 32, y + 26],
      [sx - 38, y + 32],
    ],
    INK
  );
  poly(
    [
      [sx + 32, y + 26],
      [sx + 44, y + 26],
      [sx + 38, y + 32],
    ],
    INK
  );
}

function sceneThermo(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [245, 230, 211]);
  // sun
  circle(x + w - 16, y + 12, 7, [240, 180, 60]);
  // thermometer: tube + bulb, mercury to near the top
  const tx = x + Math.floor(w * 0.5);
  rect(tx - 5, y + 6, 10, h - 22, [255, 255, 255]);
  rect(tx - 2, y + 10, 4, h - 30, RED);
  circle(tx, y + h - 14, 9, RED);
  ring(tx, y + h - 14, 11, INK);
  // tick marks
  for (let i = 0; i < 5; i++) hline(tx + 6, y + 10 + i * 8, 6, INK);
  // rising heat waves
  for (let i = 0; i < 3; i++) {
    const wx = x + 12 + i * 10;
    line(wx, y + h - 20, wx + 4, y + h - 30, ORANGE);
    line(wx + 4, y + h - 30, wx, y + h - 40, ORANGE);
  }
}

function sceneChess(x: number, y: number, w: number, h: number): void {
  // 8x8 mini board, white to move
  const s = Math.min(Math.floor(w / 8), Math.floor(h / 8));
  const bx = x + Math.floor((w - s * 8) / 2);
  const by = y + Math.floor((h - s * 8) / 2);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++)
      rect(bx + c * s, by + r * s, s, s, (r + c) % 2 === 0 ? [240, 232, 210] : [90, 80, 64]);
  // a few pieces: white king + pawns, black king + rook
  circle(bx + 4 * s + Math.floor(s / 2), by + 7 * s + Math.floor(s / 2), Math.floor(s / 2) - 1, [250, 250, 250]);
  circle(bx + 3 * s + Math.floor(s / 2), by + 6 * s + Math.floor(s / 2), Math.floor(s / 2) - 1, [250, 250, 250]);
  circle(bx + 4 * s + Math.floor(s / 2), by + 0 * s + Math.floor(s / 2), Math.floor(s / 2) - 1, [30, 30, 30]);
  circle(bx + 0 * s + Math.floor(s / 2), by + 0 * s + Math.floor(s / 2), Math.floor(s / 2) - 1, [30, 30, 30]);
  ring(bx + 4 * s + Math.floor(s / 2), by + 7 * s + Math.floor(s / 2), Math.floor(s / 2) - 1, RED);
}

function sceneTrain(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  rect(x, y + h - 10, w, 10, [96, 96, 92]);
  // train body
  rect(x + 6, y + 8, w - 12, Math.floor(h * 0.55), [30, 78, 140]);
  rect(x + 6, y + 8, w - 12, 6, RED);
  for (let i = 0; i < 5; i++) rect(x + 12 + i * 16, y + 16, 10, 10, [220, 235, 245]);
  circle(x + 16, y + h - 16, 4, INK);
  circle(x + w - 18, y + h - 16, 4, INK);
  // tracks
  hline(x, y + h - 12, w, INK);
  hline(x, y + h - 6, w, INK);
  // mountains behind
  poly(
    [
      [x, y + h - 10],
      [x + Math.floor(w * 0.3), y + 2],
      [x + Math.floor(w * 0.6), y + h - 10],
    ],
    [150, 170, 150]
  );
}

function sceneTower(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [40, 44, 58]);
  // tower
  const tx = x + Math.floor(w * 0.42);
  rect(tx, y + 4, Math.floor(w * 0.24), h - 8, [120, 128, 140]);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 2; c++) rect(tx + 4 + c * 12, y + 8 + r * 10, 8, 5, [255, 220, 120]);
  // broken windows (dark)
  rect(tx + 4, y + 8, 8, 5, [20, 20, 24]);
  rect(tx + 16, y + 18, 8, 5, [20, 20, 24]);
  // debris falling
  for (let i = 0; i < 6; i++) {
    circle(x + 8 + i * 6, y + 12 + i * 5, 2, [230, 200, 90]);
    circle(x + w - 10 - i * 6, y + 10 + i * 6, 2, [230, 200, 90]);
  }
  // smoke
  circle(x + Math.floor(w * 0.7), y + 10, 8, SMOKE);
  circle(x + Math.floor(w * 0.78), y + 6, 6, [150, 150, 148]);
}

function sceneBoat(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  // sea
  rect(x, y + Math.floor(h * 0.62), w, h - Math.floor(h * 0.62), [70, 130, 170]);
  for (let i = 0; i < 3; i++) {
    const wy = y + Math.floor(h * 0.62) + 5 + i * 5;
    for (let wx = x + 4; wx < x + w - 4; wx += 12) line(wx, wy, wx + 6, wy - 3, [220, 235, 245]);
  }
  // hull
  poly(
    [
      [x + 10, y + Math.floor(h * 0.55)],
      [x + w - 10, y + Math.floor(h * 0.55)],
      [x + w - 22, y + Math.floor(h * 0.72)],
      [x + 22, y + Math.floor(h * 0.72)],
    ],
    BROWN
  );
  // mast + sail
  vline(x + Math.floor(w * 0.5), y + 6, Math.floor(h * 0.5), INK);
  poly(
    [
      [x + Math.floor(w * 0.5) + 2, y + 8],
      [x + Math.floor(w * 0.5) + 2, y + Math.floor(h * 0.5)],
      [x + w - 16, y + Math.floor(h * 0.5)],
    ],
    [245, 245, 240]
  );
}

function sceneClipper(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [24, 28, 44]);
  // stars
  for (let i = 0; i < 14; i++) setPx(x + 4 + ((i * 37) % (w - 8)), y + 4 + ((i * 23) % (h - 20)), [255, 255, 255]);
  // Earth arc: a cap clipped to the scene box (polygon closes on the bottom edge)
  const ecx = x + Math.floor(w * 0.5);
  const er = Math.floor(h * 1.2);
  const ecy = y + h + Math.floor(er * 0.55);
  const arc: number[][] = [];
  for (let a = 180; a <= 360; a += 6) {
    const t = (a * Math.PI) / 180;
    let ax = ecx + er * Math.cos(t);
    let ay = ecy + er * Math.sin(t);
    if (ay > y + h) ay = y + h;
    arc.push([Math.round(ax), Math.round(ay)]);
  }
  arc.push([x + w, y + h]);
  arc.push([x, y + h]);
  poly(arc, [70, 130, 190]);
  // spacecraft: body + panels
  const cx = x + Math.floor(w * 0.5);
  const cy = y + Math.floor(h * 0.38);
  rect(cx - 6, cy - 4, 12, 8, [200, 200, 200]);
  rect(cx - 26, cy - 2, 18, 4, BLUE);
  rect(cx + 8, cy - 2, 18, 4, BLUE);
  line(cx - 30, cy - 6, cx - 6, cy - 2, [220, 220, 220]);
  line(cx + 30, cy - 6, cx + 6, cy - 2, [220, 220, 220]);
  circle(cx, cy, 3, GOLD);
}

function sceneStorm(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [200, 205, 210]);
  // clouds
  circle(x + 14, y + 10, 8, CLOUD);
  circle(x + 26, y + 8, 10, CLOUD);
  circle(x + 40, y + 11, 7, CLOUD);
  // rain
  for (let i = 0; i < 6; i++) line(x + 6 + i * 8, y + 20, x + 3 + i * 8, y + 30, BLUE);
  // tents
  for (let i = 0; i < 3; i++) {
    const tx = x + 6 + i * 18;
    poly(
      [
        [tx, y + h - 6],
        [tx + 8, y + h - 18],
        [tx + 16, y + h - 6],
      ],
      i % 2 === 0 ? [190, 120, 60] : [120, 140, 170]
    );
  }
  // flood water
  rect(x, y + h - 5, w, 5, [70, 130, 170]);
}

function sceneQuake(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [238, 232, 214]);
  // seismograph trace
  const pts: number[][] = [];
  for (let i = 0; i <= 24; i++) {
    const amp = i === 12 ? 12 : i === 13 ? -12 : i === 11 || i === 14 ? 6 : 2;
    pts.push([x + 4 + i * 3, y + Math.floor(h / 2) + (i % 2 === 0 ? amp : -amp)]);
  }
  for (let i = 0; i + 1 < pts.length; i++) line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], RED);
  // cracked ground
  line(x + 6, y + h - 8, x + Math.floor(w * 0.4), y + h - 14, INK);
  line(x + Math.floor(w * 0.4), y + h - 14, x + Math.floor(w * 0.55), y + h - 6, INK);
  line(x + Math.floor(w * 0.55), y + h - 6, x + w - 6, y + h - 12, INK);
  // small building leaning
  poly(
    [
      [x + w - 22, y + h - 8],
      [x + w - 20, y + h - 26],
      [x + w - 8, y + h - 24],
      [x + w - 10, y + h - 8],
    ],
    DARK
  );
}

function sceneParliament(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [232, 226, 205]);
  // dome
  circle(x + Math.floor(w / 2), y + Math.floor(h * 0.42), 12, [120, 140, 170]);
  rect(x + Math.floor(w / 2) - 12, y + Math.floor(h * 0.42), 24, 4, [120, 140, 170]);
  // base + columns
  rect(x + 6, y + h - 14, w - 12, 6, DARK);
  for (let i = 0; i < 4; i++) rect(x + 10 + i * 14, y + Math.floor(h * 0.5), 5, Math.floor(h * 0.32), DARK);
  rect(x + 6, y + Math.floor(h * 0.44), w - 12, 4, DARK);
  // flag
  vline(x + Math.floor(w / 2), y + 2, 8, INK);
  rect(x + Math.floor(w / 2) + 1, y + 2, 10, 5, ORANGE);
}

function sceneOil(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [245, 238, 220]);
  // barrel
  rect(x + 8, y + h - 22, 16, 18, DARK);
  rect(x + 8, y + h - 18, 16, 2, [90, 90, 90]);
  rect(x + 8, y + h - 10, 16, 2, [90, 90, 90]);
  // rising chart
  line(x + 28, y + h - 8, x + 34, y + h - 16, GREEN);
  line(x + 34, y + h - 16, x + 40, y + h - 12, GREEN);
  line(x + 40, y + h - 12, x + 48, y + h - 22, GREEN);
  line(x + 48, y + h - 22, x + 56, y + h - 30, GREEN);
  // arrow head
  poly(
    [
      [x + 56, y + h - 32],
      [x + 50, y + h - 28],
      [x + 58, y + h - 24],
    ],
    GREEN
  );
  // pumpjack silhouette
  line(x + w - 16, y + h - 6, x + w - 16, y + 10, INK);
  line(x + w - 26, y + 12, x + w - 6, y + 8, INK);
}

function sceneFlood(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  rect(x, y + Math.floor(h * 0.55), w, h - Math.floor(h * 0.55), [70, 130, 170]);
  // house roofs above water
  for (let i = 0; i < 3; i++) {
    const hx = x + 6 + i * 20;
    poly(
      [
        [hx, y + Math.floor(h * 0.58)],
        [hx + 9, y + Math.floor(h * 0.38)],
        [hx + 18, y + Math.floor(h * 0.58)],
      ],
      i % 2 === 0 ? BROWN : DARK
    );
  }
  // waves
  for (let i = 0; i < 3; i++) {
    const wy = y + Math.floor(h * 0.62) + i * 7;
    for (let wx = x + 4; wx < x + w - 4; wx += 12) line(wx, wy, wx + 6, wy - 3, [220, 235, 245]);
  }
  // rain
  for (let i = 0; i < 5; i++) line(x + 8 + i * 10, y + 6, x + 5 + i * 10, y + 14, BLUE);
}

function sceneSenate(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [232, 226, 205]);
  // pediment
  poly(
    [
      [x + 4, y + 12],
      [x + Math.floor(w / 2), y + 2],
      [x + w - 4, y + 12],
    ],
    DARK
  );
  // columns
  for (let i = 0; i < 4; i++) rect(x + 8 + i * 14, y + 14, 5, h - 20, DARK);
  rect(x + 4, y + h - 8, w - 8, 4, DARK);
  // clock face
  circle(x + Math.floor(w / 2), y + 10, 4, [250, 250, 250]);
  line(x + Math.floor(w / 2), y + 10, x + Math.floor(w / 2) + 2, y + 7, INK);
}

// ---------------------------------------------------------------- map
const MAP_X = 10;
const MAP_Y = 870;
const MAP_W = 610;
const MAP_H = 76;
function proj(lon: number, lat: number): [number, number] {
  return [MAP_X + ((lon + 170) / 360) * MAP_W, MAP_Y + ((75 - lat) / 135) * MAP_H];
}
function drawContinent(ll: number[][]): void {
  poly(
    ll.map(([lo, la]) => proj(lo, la)),
    LAND
  );
}
const CONTINENTS: number[][][] = [
  [
    [-168, 66], [-150, 70], [-130, 71], [-110, 72], [-95, 80], [-85, 76], [-70, 62],
    [-60, 55], [-65, 45], [-75, 40], [-76, 35], [-80, 32], [-81, 26], [-90, 21],
    [-97, 16], [-105, 20], [-110, 24], [-117, 32], [-124, 40], [-124, 49], [-135, 58],
    [-150, 60], [-165, 60],
  ],
  [
    [-78, 8], [-72, 11], [-62, 9], [-55, 5], [-50, 0], [-44, -3], [-35, -8],
    [-38, -15], [-40, -22], [-48, -28], [-55, -35], [-62, -41], [-65, -45],
    [-68, -50], [-70, -55], [-73, -45], [-73, -35], [-72, -20], [-77, -12], [-80, -5], [-81, 0],
  ],
  [
    [-10, 36], [-9, 43], [-2, 44], [0, 46], [-1, 49], [2, 51], [5, 53], [8, 57],
    [10, 59], [18, 56], [21, 55], [24, 58], [28, 60], [30, 62], [30, 70], [35, 68],
    [40, 66], [44, 60], [41, 55], [40, 50], [35, 46], [30, 46], [28, 44], [23, 40],
    [22, 37], [19, 42], [15, 44], [12, 44], [8, 44], [3, 43], [0, 39], [-2, 37], [-6, 36],
  ],
  [
    [-17, 15], [-16, 20], [-10, 28], [-6, 33], [0, 36], [10, 37], [15, 32], [20, 32],
    [25, 32], [30, 31], [32, 31], [34, 28], [37, 22], [39, 18], [43, 12], [48, 11],
    [51, 11], [48, 5], [44, 0], [40, -5], [40, -12], [36, -18], [32, -24], [28, -30],
    [26, -34], [20, -35], [17, -32], [14, -25], [12, -18], [13, -10], [9, -1], [9, 4],
    [4, 6], [-8, 5], [-13, 8], [-17, 12],
  ],
  [
    [40, 70], [55, 72], [68, 73], [80, 73], [95, 76], [110, 77], [125, 73], [140, 72],
    [155, 70], [170, 67], [178, 65], [170, 60], [162, 56], [158, 52], [150, 45],
    [142, 42], [138, 38], [132, 35], [127, 35], [122, 32], [120, 28], [115, 23],
    [110, 20], [108, 12], [105, 9], [100, 7], [98, 10], [95, 16], [92, 21], [89, 22],
    [86, 20], [80, 15], [77, 8], [75, 10], [73, 16], [70, 20], [66, 25], [61, 25],
    [57, 27], [54, 28], [51, 29], [50, 30], [48, 32], [47, 35], [44, 38], [42, 42],
    [40, 45], [38, 50], [38, 55], [38, 60], [38, 65],
  ],
  [
    [113, -22], [114, -28], [115, -33], [118, -35], [124, -33], [129, -32], [132, -32],
    [135, -35], [138, -35], [140, -38], [145, -38], [150, -37], [153, -32], [153, -27],
    [150, -22], [146, -19], [142, -11], [137, -12], [135, -15], [132, -11], [130, -13],
    [126, -14], [122, -17], [118, -20], [114, -22],
  ],
  [[95, -5], [100, -2], [104, -6], [100, -8]],
  [[110, -7], [114, -8], [118, -9], [114, -5]],
  [[120, -1], [124, -1], [128, -3], [124, -5]],
  [[131, -1], [136, -2], [140, -4], [135, -6]],
  [
    [-45, 60], [-40, 65], [-32, 68], [-22, 70], [-20, 74], [-30, 76], [-45, 76],
    [-55, 74], [-58, 70], [-55, 64], [-50, 60],
  ],
];
const PINS: [number, number][] = [
  [30.5, 50.4], // 1 Kyiv
  [127, 37.5], // 2 Seoul
  [116.4, 39.9], // 3 Beijing
  [46.7, 24.7], // 4 Riyadh
  [-17, 20.9], // 5 Mauritania
  [34.5, 31.5], // 6 Gaza
  [149.2, -21.1], // 7 Mackay
  [6.1, 46.2], // 8 Geneva
  [77.2, 28.6], // 9 New Delhi
  [79.9, 6.9], // 10 Colombo
  [-77, 38.9], // 11 Washington
  [85.3, 27.7], // 12 Kathmandu
  [-72.3, 18.5], // 13 Port-au-Prince
];

// ---------------------------------------------------------------- layout
fillAll(PAPER);
rect(0, 0, W, 4, INK);

// ---- masthead
centerText(10, "THE WORLD IN ONE DAY", 4, INK);
centerText(42, "THURSDAY 3 DECEMBER 2026", 2, RED);
centerText(60, "40 STORIES · 10 REGIONS · DRAWN SCENES, NOT PHOTOS · ALL TIMES UTC", 1, GRAY);
hline(10, 70, 1004, INK);

// ---- numbers strip
const NUMS: [string, string][] = [
  ["25", "KILLED IN UKRAINE"],
  ["2.05°C", "NOVEMBER HEAT RECORD"],
  ["9 YRS", "KIM KEON HEE TOTAL"],
  ["224", "FEARED DEAD, BOAT"],
  ["161.47", "YEN PER DOLLAR"],
  ["$95.53", "BRENT, 3RD DAY UP"],
];
for (let i = 0; i < NUMS.length; i++) {
  const cx = 10 + i * 167;
  drawText(cx + 6, 78, NUMS[i][0], 2, RED);
  drawText(cx + 6, 94, NUMS[i][1], 1, GRAY);
  if (i > 0) vline(cx - 2, 78, 22, RULE);
}
hline(10, 106, 1004, INK);

// ---- lead 1: Kyiv
drawText(10, 114, "EUROPE · WAR · CONFIRMED · RTE / BBC", 1, RED);
para(10, 128, "KYIV COUNTS 25 DEAD AS STRIKES HIT GERMAN EMBASSY", 3, INK, 36, 23);
para(
  10,
  178,
  "Wednesday's daytime strikes killed 25 across Ukraine — 10 in Kyiv, 6 at a Kharkiv bus station, 90+ hurt. The German embassy facade and the National Opera were damaged; Zelenskyy called it deliberate, brazen and vile terror.",
  1,
  INK,
  104,
  9
);
drawText(10, 222, "SOURCES: REUTERS / BBC · STRIKES WED 2 DEC · TOLL COUNTED THU", 1, GRAY);
sceneKyiv(672, 112, 342, 206);
hline(10, 324, 1004, RULE);

// ---- leads 2 and 3
function leadCard(x: number, title: string, kicker: string, head: string, deck: string, scene: (x: number, y: number, w: number, h: number) => void): void {
  rect(x, 332, 492, 118, [255, 255, 255]);
  hline(x, 332, 492, RULE);
  hline(x, 449, 492, RULE);
  vline(x, 332, 118, RULE);
  vline(x + 491, 332, 118, RULE);
  scene(x + 8, 338, 476, 54);
  drawText(x + 8, 398, kicker, 1, RED);
  drawText(x + 8, 410, head, 2, INK);
  para(x + 8, 428, deck, 1, INK, 78, 9);
}
leadCard(
  10,
  "KIM",
  "E. ASIA · JUSTICE · OFFICIAL · REUTERS",
  "KIM KEON HEE: 5-YEAR TERM UPHELD",
  "Supreme Court finalises 5 years for luxury gifts taken for favours; 9 years in all, on the martial-law anniversary.",
  sceneGavel
);
leadCard(
  522,
  "HEAT",
  "WORLD · CLIMATE · OFFICIAL · COPERNICUS",
  "NOVEMBER: FIRST MONTH ABOVE 2°C",
  "November averaged 2.05°C above pre-industrial — a record smashed by 0.27°C; Nov 28 hit 2.3°C.",
  sceneThermo
);

// ---- chess band: Game 8 today
rect(10, 458, 1004, 56, SAND);
hline(10, 458, 1004, INK);
hline(10, 513, 1004, INK);
sceneChess(18, 462, 48, 48);
drawText(76, 464, "TONIGHT · 15:00 CET · GENEVA · FIDE", 1, RED);
drawText(76, 478, "GAME 8 TODAY — GUKESH MUST WIN WITH WHITE", 2, INK);
drawText(76, 496, "Defending champion trails Sindarov 4.5–2.5 at halfway; Game 7 was a 48-move draw on Wed. First to 7.5 points.", 1, INK);

// ---- grid: 10 pictured stories
const GRID: { h: string; k: string; s: string; scene: (x: number, y: number, w: number, h: number) => void }[] = [
  { h: "KIM ENDS FIRST STATE VISIT IN 44 YEARS, HOME BY TRAIN", k: "E. ASIA · CONFIRMED", s: "BBC · VISIT 1–3 DEC", scene: sceneTrain },
  { h: "DEBRIS FROM HOUTHI MISSILE HITS RIYADH TOWER, 4 HURT", k: "M. EAST · OFFICIAL", s: "SPA / REUTERS · 01:59 THU", scene: sceneTower },
  { h: "224 FEARED DEAD IN BOAT OFF MAURITANIA, 171 ALIVE", k: "AFRICA · REPORTED", s: "BBC · TUE 1 DEC, TOLL DISPUTED", scene: sceneBoat },
  { h: "EUROPA CLIPPER FLIES BY EARTH TONIGHT, 20:14 UTC", k: "SPACE · FORECAST", s: "NASA · TONIGHT", scene: sceneClipper },
  { h: "STORM FLOODS 20,000+ TENTS IN GAZA", k: "M. EAST · REPORTED", s: "AID GROUPS · THU", scene: sceneStorm },
  { h: "M5.3 QUAKE SHAKES MACKAY, QUEENSLAND", k: "OCEANIA · CONFIRMED", s: "ABC · 12:21 THU", scene: sceneQuake },
  { h: "RAJYA SABHA VOTES TODAY ON 850-SEAT BILLS", k: "S. ASIA · CONFIRMED", s: "REUTERS · TODAY", scene: sceneParliament },
  { h: "OIL RISES A 3RD DAY; IRGC MINE CLAIM", k: "WORLD · CLAIM", s: "REUTERS · BRENT $95.53", scene: sceneOil },
  { h: "SRI LANKA FLOOD TOLL PASSES 355 DEAD", k: "S. ASIA · REPORTED", s: "OFFICIALS · 366 MISSING", scene: sceneFlood },
  { h: "HUANG FACES SENATE BANKING, 15:00 UTC", k: "N. AMERICA · REPORTED", s: "BBC · 12 HOURS OF QUESTIONS", scene: sceneSenate },
];
for (let i = 0; i < GRID.length; i++) {
  const col = i % 5;
  const row = Math.floor(i / 5);
  const gx = 10 + col * 202;
  const gy = 524 + row * 100;
  rect(gx, gy, 194, 96, [255, 255, 255]);
  hline(gx, gy, 194, RULE);
  hline(gx, gy + 95, 194, RULE);
  vline(gx, gy, 96, RULE);
  vline(gx + 193, gy, 96, RULE);
  GRID[i].scene(gx + 4, gy + 4, 186, 42);
  drawText(gx + 6, gy + 50, GRID[i].k, 1, RED);
  para(gx + 6, gy + 60, GRID[i].h, 1, INK, 30, 9);
  drawText(gx + 6, gy + 82, GRID[i].s, 1, GRAY);
}

// ---- ALSO in brief
drawText(10, 730, "ALSO — IN BRIEF", 1, RED);
hline(10, 740, 1004, RULE);
const ALSO1: string[] = [
  "NEPAL: 3,915 FLOOD MISSING DECLARED DEAD THU",
  "PAPUA: 17 DEAD IN CLASHES; PRABOWO URGES CALM",
  "HAITI: 1.5M DISPLACED, A RECORD",
  "UN FAMINE ALARMS 'FLASHING RED' — GUTERRES, WED",
  "HASINA PUTS OFF RETURN TO 31 DEC",
  "JAPAN FINANCE CHIEFS MEET THU; YEN 161.47",
  "INDIA RUPEE 92.90 THU",
  "S. KOREA INFLATION EASES TO 2.7% IN NOV",
  "DEC FED HIKE PRICED ABOVE 95% THU",
  "ISRAEL: EISENKOT BLOC HOLDS 48 SEATS",
  "CONGO REBELS HOLD 5 KIVU TOWNS",
  "E. CHINA SEA: PLA PATROLS; JAPAN SCRAMBLES JETS",
  "HAALAND SCORES HIS 178TH GOAL",
];
const ALSO2: string[] = [
  "NEWCASTLE 2–1 MAN UTD (WED)",
  "INDIA–NZ TEST DRAWN; RAHUL 223 (WED)",
  "ENGLAND SEAL T20I SERIES 3–2 OVER AUSTRALIA",
  "GERMANY PLANS €6.7BN SPACE PACKAGE (WED)",
  "NVIDIA'S HUANG ON CAPITOL HILL (WED)",
  "ISRAEL DEMOLISHES SIX SETTLER OUTPOSTS (WED)",
  "EPSTEIN ESTATE $35M DEAL APPROVED (WED)",
  "UAE QUITS SUDAN PEACE GROUP (WED)",
  "OXFORD WORD OF THE YEAR: 'SLOPAGANDA' (2 DEC)",
  "HAKIMI AFRICAN PLAYER OF THE YEAR, AGAIN (WED)",
  "TRUMP URGES $1.5TN DEFENCE BUDGET (WED)",
  "SENEGAL ASKS TIKTOK TO DROP BOAT POSTS (WED)",
  "NOBEL PEACE BODY CHIEF DENIED NEW TERM (WED)",
];
for (let i = 0; i < ALSO1.length; i++) {
  drawText(10, 746 + i * 8, "• " + ALSO1[i], 1, INK);
  drawText(522, 746 + i * 8, "• " + ALSO2[i], 1, INK);
}

// ---- map + timeline
drawText(10, 862, "THE DAY ON THE MAP — 13 PINS", 1, RED);
rect(MAP_X, MAP_Y, MAP_W, MAP_H, OCEAN);
for (const c of CONTINENTS) drawContinent(c);
for (let i = 0; i < PINS.length; i++) {
  const [pxx, pyy] = proj(PINS[i][0], PINS[i][1]);
  circle(Math.round(pxx), Math.round(pyy), 6, RED);
  const n = String(i + 1);
  drawText(Math.round(pxx) - (n.length * 6) / 2 + 1, Math.round(pyy) - 3, n, 1, [255, 255, 255]);
}
drawText(10, 950, "1 KYIV · 2 SEOUL · 3 BEIJING · 4 RIYADH · 5 MAURITANIA · 6 GAZA · 7 MACKAY", 1, GRAY);
drawText(10, 959, "8 GENEVA · 9 NEW DELHI · 10 COLOMBO · 11 WASHINGTON · 12 KATHMANDU · 13 PORT-AU-PRINCE", 1, GRAY);
// timeline box
rect(630, 862, 384, 106, [255, 255, 255]);
hline(630, 862, 384, RULE);
hline(630, 967, 384, RULE);
vline(630, 862, 106, RULE);
vline(1013, 862, 106, RULE);
drawText(638, 868, "TIMELINE — ALL TIMES UTC", 1, RED);
const TL: string[] = [
  "00:00 THE DAY BEGINS; BOUNTY OPENS",
  "01:59 HOUTHI MISSILE DOWNED OVER RIYADH",
  "03:15 KIM KEON HEE 5-YEAR TERM UPHELD",
  "12:21 M5.3 QUAKE SHAKES MACKAY",
  "14:00 CHESS GAME 8 STARTS, GENEVA",
  "15:00 HUANG BEFORE SENATE BANKING",
  "20:14 EUROPA CLIPPER SKIMS EARTH",
];
for (let i = 0; i < TL.length; i++) drawText(638, 882 + i * 11, TL[i], 1, INK);

// ---- date check footer
hline(10, 972, 1004, INK);
drawText(10, 978, "DATE CHECK — NOT 3 DECEMBER:", 1, RED);
drawText(10, 987, "BUFFETT (96) AND CAINE (93) DIED 1 DEC · UN LEBANON REPORT OUT 1 DEC · EPSTEIN BILL PASSED SENATE 2 DEC", 1, INK);
drawText(10, 995, "AR-15 HEARING 2 DEC · GAME 7 DRAW 2 DEC · DELIMITATION BILL PASSED 2 DEC · BOUGAINVILLE BID REJECTED 2 DEC", 1, INK);
drawText(10, 1003, "NIGER STATE ATTACK 30 NOV · SPAIN VOTED 29 NOV · SWITZERLAND VOTED 29 NOV · DAVIS CUP FINAL 29 NOV · QATAR GP 29 NOV", 1, INK);
drawText(10, 1012, "EVERY STORY HAPPENED OR WAS FIRST REPORTED ON THURSDAY 3 DECEMBER 2026, EXCEPT ITEMS TAGGED WED / TUE / MON.", 1, GRAY);
hline(10, 1020, 1004, INK);

// ---------------------------------------------------------------- write
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/home/hatch/workspace/makefun-news-image-03/build/out";
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outDir + "/entry.png", encodePNG(W, H, px));
console.log("wrote " + outDir + "/entry.png");
