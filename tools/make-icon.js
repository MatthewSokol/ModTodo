// Draws ModTodo/Icon.tga: a simple checklist (a note with three boxes, two ticked) on a dark square,
// 64x64 RGBA, the size and format the game's IconTexture expects. Run: node tools/make-icon.js
// [--size 256] [--out <file.tga>] draws the same picture larger (docs/icon.png is made from a 256 one).
const fs = require("fs");
const path = require("path");

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const N = Number(arg("--size")) || 64;
const S = N / 64; // shapes are drawn in 64-pixel units
const px = new Float32Array(N * N * 4); // r g b a, 0..1, top row first

function blend(x, y, [r, g, b], a) {
  if (x < 0 || y < 0 || x >= N || y >= N || a <= 0) return;
  const i = (y * N + x) * 4;
  const da = px[i + 3], oa = a + da * (1 - a);
  for (const [k, c] of [[0, r], [1, g], [2, b]]) px[i + k] = (c * a + px[i + k] * da * (1 - a)) / (oa || 1);
  px[i + 3] = oa;
}
// Anti-aliased shapes by 4x4 supersampling: inside(x, y) for a point in pixel units.
function shape(inside, color, alpha = 1) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let hit = 0;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) if (inside((x + (sx + 0.5) / 4) / S, (y + (sy + 0.5) / 4) / S)) hit++;
    blend(x, y, color, (alpha * hit) / 16);
  }
}
const roundRect = (x0, y0, x1, y1, r) => (x, y) => {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return x >= x0 && x <= x1 && y >= y0 && y <= y1 && (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const segment = (ax, ay, bx, by, w) => (x, y) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= (w / 2) ** 2;
};
const ring = (outer, inner) => (x, y) => outer(x, y) && !inner(x, y);

const BG = [0.11, 0.13, 0.17], PAPER = [0.93, 0.89, 0.78], INK = [0.32, 0.27, 0.22], TICK = [0.2, 0.72, 0.3];

shape(roundRect(0, 0, 64, 64, 6), BG);
shape(roundRect(10, 5, 54, 59, 4), [0, 0, 0], 0.35); // shadow
shape(roundRect(9, 4, 53, 58, 4), PAPER);
for (const [i, ticked] of [[0, true], [1, true], [2, false]]) {
  const y = 12 + i * 15;
  shape(ring(roundRect(14, y, 25, y + 11, 2), roundRect(16.2, y + 2.2, 22.8, y + 8.8, 1)), INK);
  shape(roundRect(29, y + 4, 47, y + 7, 1.5), INK, ticked ? 0.45 : 0.85);
  if (ticked) {
    shape(segment(15.5, y + 5.5, 19.5, y + 9.5, 3.2), TICK);
    shape(segment(19.5, y + 9.5, 27.5, y - 1, 3.2), TICK);
  }
}

// Uncompressed 32-bit TGA, origin top-left (descriptor bit 5), 8 alpha bits.
const head = Buffer.alloc(18);
head[2] = 2; head.writeUInt16LE(N, 12); head.writeUInt16LE(N, 14); head[16] = 32; head[17] = 0x28;
const body = Buffer.alloc(N * N * 4);
for (let p = 0; p < N * N; p++) {
  const to8 = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  body[p * 4] = to8(px[p * 4 + 2]); body[p * 4 + 1] = to8(px[p * 4 + 1]);
  body[p * 4 + 2] = to8(px[p * 4]); body[p * 4 + 3] = to8(px[p * 4 + 3]);
}
const out = arg("--out") || path.join(__dirname, "..", "ModTodo", "Icon.tga");
fs.writeFileSync(out, Buffer.concat([head, body]));
console.log("wrote " + out);
