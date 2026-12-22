// Náhledy profilů terénu do PNG (node test/_profily.mjs [úrovně] [hráči] [seedy])
// Jeden list na úroveň: řádky = počet hráčů, sloupce = seedy. Červeně stanoviště (tělo 9 u), šedě zdi, žlutě cíle, modrá čára y = 84.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { N, DX, W, heightAt, mulberry32 } from '../tv-src/fyzika.js';
import { genUroven } from '../tv-src/urovne.js';

const LV = (process.argv[2] || '1,2,3,4,5,6,7,8,9,10').split(',').map(Number);
const PL = (process.argv[3] || '2,3,4,6,8').split(',').map(Number);
const SD = (process.argv[4] || '222,3333').split(',').map(Number);
const S = 3, PW = W * S, PH = 90 * S, GAP = 6;
const crc = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return (b) => { let c = -1; for (let i = 0; i < b.length; i++) c = t[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }; })();
function png(w, h, px) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; px.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', hd), ch('IDAT', deflateSync(raw)), ch('IEND', Buffer.alloc(0))]);
}
mkdirSync(new URL('./shots/', import.meta.url), { recursive: true });
for (const c of LV) {
  const SW = SD.length * (PW + GAP) + GAP, SH = PL.length * (PH + GAP) + GAP, px = Buffer.alloc(SW * SH * 3, 40);
  const set = (x, y, col) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= SW || y >= SH) return; const o = (y * SW + x) * 3; px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; };
  PL.forEach((n, ri) => SD.forEach((s, ci) => {
    const u = genUroven(c, n, mulberry32(s * 7919 + c * 31 + n));
    const ox = GAP + ci * (PW + GAP), oy = GAP + ri * (PH + GAP);
    const P = (x, y, col) => { if (x >= 0 && x < PW && y >= 0 && y < PH) set(ox + x, oy + PH - 1 - y, col); };
    for (let x = 0; x < PW; x++) {
      const xu = x / S, yh = heightAt(u.h, xu) * S, yp = u.pevny[Math.min(N - 1, Math.round(xu / DX))] * S;
      for (let y = 0; y < PH; y++) P(x, y, y <= yp ? [110, 90, 70] : y <= yh ? (u.led.some((l) => xu >= l[0] && xu <= l[1]) ? [150, 200, 240] : [235, 240, 245]) : [70, 100, 150]);
      P(x, 84 * S, [60, 160, 255]);
    }
    u.zdi.forEach((w) => w.sloupce.forEach((col, k) => { for (let x = (w.x + 3 * k) * S; x < (w.x + 3 * k + 3) * S - 1; x++) for (let y = w.y * S; y < (w.y + 3 * col.length) * S; y++) P(x | 0, y | 0, [130, 130, 140]); }));
    u.objekty.forEach((o) => { if (o.typ === 'smrk') for (let y = o.y * S; y < (o.y + o.vyska) * S; y++) { const hw = (1 - (y / S - o.y) / o.vyska) * 4 * S; for (let x = (o.x * S - hw); x < o.x * S + hw; x++) P(x | 0, y | 0, [30, 110, 50]); }
      if (o.typ === 'chalupa') for (let x = o.telo[0] * S; x < o.telo[2] * S; x++) for (let y = o.telo[1] * S; y < (o.telo[3] + 7) * S; y++) P(x | 0, y | 0, [150, 80, 50]); });
    u.cile.forEach((q) => { const r = 1.6 * S; for (let dx = -r; dx <= r; dx++) for (let dy = 0; dy <= 2 * r; dy++) P((q.x * S + dx) | 0, (q.y * S + dy) | 0, q.typ === 'darek' ? [220, 30, 60] : [250, 200, 40]); });
    u.mista.forEach((m) => { for (let dx = -1.2 * S; dx <= 1.2 * S; dx++) for (let dy = 0; dy < 7 * S; dy++) P((m.x * S + dx) | 0, (m.y * S + dy) | 0, [255, 120, 0]); });
  }));
  const f = new URL(`./shots/profily_L${c}.png`, import.meta.url);
  writeFileSync(f, png(SW, SH, px));
  console.log('ok', f.pathname);
}
