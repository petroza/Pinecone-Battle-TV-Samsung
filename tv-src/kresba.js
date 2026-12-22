// Kreslené záložní obrázky ve stylu staré pohlednice (plochá barva, tenký tmavě modrý obrys).
// Všechno se kreslí do plátýnek, takže zbytek hry používá stejnou cestu jako pro skutečné sprity.
export const INK = '#22305a';
export const SNIH = '#ffffff';
export const PAPIR = '#f6ecd6';
const RUST = '#d9672d', RUST_D = '#a8451a', CREAM = '#f7e6c6';
const LW = 0.72; // tloušťka obrysu (tenká)

export function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
export function hexRGB(h) { const n = parseInt(String(h).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function shade(hex, k) { // k>0 zesvětlit, k<0 ztmavit
  const c = hexRGB(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return 'rgb(' + f(c[0]) + ',' + f(c[1]) + ',' + f(c[2]) + ')';
}
export function rrect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}
function rnd(seed) { let a = seed | 0; return function () { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function ell(g, x, y, rx, ry, rot) { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); }
function fs(g, fill, lw) { if (fill) { g.fillStyle = fill; g.fill(); } g.lineWidth = (lw || 0.17) * LW; g.strokeStyle = INK; g.stroke(); }

// ---------- neutrální papírová textura (jemný šum + vlákna), násobí se přes scénu ----------
export function texTile(n) {
  const c = mkCanvas(n, n), g = c.getContext('2d'), r = rnd(23), d = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const v = 235 + Math.floor(r() * 21), o = i * 4; d.data[o] = v; d.data[o + 1] = v; d.data[o + 2] = v; d.data[o + 3] = 255; }
  g.putImageData(d, 0, 0);
  g.strokeStyle = 'rgb(225,225,225)'; g.lineWidth = 1; g.lineCap = 'round';
  for (let i = 0; i < 30; i++) { const x = r() * n, y = r() * n, a = r() * 6.28, l = 8 + r() * 12; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  return c;
}
export function multiplyTex(g, tex, W, H, alpha) {
  g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = alpha; g.fillStyle = g.createPattern(tex, 'repeat'); g.fillRect(0, 0, W, H); g.restore();
}

// ---------- papírové zrno ----------
export function grainTile(size) {
  const c = mkCanvas(size, size), g = c.getContext('2d'), r = rnd(11);
  const d = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = r(); const o = i * 4;
    const dark = v < 0.5;
    d.data[o] = dark ? 90 : 255; d.data[o + 1] = dark ? 70 : 250; d.data[o + 2] = dark ? 50 : 235; d.data[o + 3] = Math.round(30 + r() * 60);
  }
  g.putImageData(d, 0, 0);
  return c;
}

// ---------- veverka ----------
// Kreslí se v jednotkách (návrh 9 jednotek vysoký), počátek v nohách, osa y dolů. Čelí doprava.
// barvy a tvar uší podle zvířátka (index 0–9), jen záložní kresba
const ZV = [
  { b: '#d9672d', d: '#a8451a', v: '#f7e6c6', u: 'spicate' },   // veverka
  { b: '#e8822f', d: '#b4561a', v: '#fbf1dc', u: 'spicate' },   // liška
  { b: '#b9a58f', d: '#8a7a68', v: '#f4ece0', u: 'dlouha' },    // zajíc
  { b: '#8b705a', d: '#5e4a3a', v: '#e8d6bd', u: 'kulata' },    // ježek
  { b: '#8a5a3a', d: '#5f3b24', v: '#d9b88f', u: 'kulata' },    // medvěd
  { b: '#a98b62', d: '#7a6040', v: '#efe0c0', u: 'spicate' },   // sova
  { b: '#b88650', d: '#8a5d30', v: '#f0dcb4', u: 'rohy' },      // jelen
  { b: '#8c8f98', d: '#5f6270', v: '#e9e9ee', u: 'kulata' },    // jezevec
  { b: '#8d98a8', d: '#5f6a7c', v: '#e4e8ee', u: 'spicate' },   // vlk
  { b: '#6f5a4b', d: '#4b3a2e', v: '#d9c3a4', u: 'kulata' },    // divočák
];
export function drawVeverka(g, hex, P) {
  P = P || {};
  const Z = ZV[P.zv | 0] || ZV[0];
  const RUST = Z.b, RUST_D = Z.d, CREAM = Z.v;
  const pull = P.pull || 0, lean = P.lean || 0, bob = P.bob || 0, sq = P.sq || 1, tl = P.tail || 0, ext = P.ext || 0;
  const arms = P.arms || 'sling', ph = P.legs || 0;
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.save();
  g.translate(0, -bob); g.scale(1, sq);
  g.translate(0.3, -1.3); g.rotate(lean); g.translate(-0.3, 1.3);
  g.beginPath();
  g.moveTo(-0.9, -1.2);
  g.bezierCurveTo(-3.6 + tl * 0.3, -0.5, -5.1 + tl * 0.5, -3.5, -4.2 + tl * 0.6, -5.9);
  g.bezierCurveTo(-3.6 + tl * 0.7, -7.6, -1.5 + tl, -8.3, -0.7 + tl, -6.9);
  g.bezierCurveTo(-0.3 + tl, -6.0, -1.0 + tl, -5.2, -1.7 + tl * 0.8, -5.6);
  g.bezierCurveTo(-2.5 + tl * 0.6, -6.0, -3.0 + tl * 0.5, -4.6, -2.3 + tl * 0.3, -3.4);
  g.bezierCurveTo(-1.9, -2.7, -1.2, -2.4, -0.6, -2.7);
  g.closePath(); fs(g, RUST, 0.17);
  g.strokeStyle = RUST_D; g.lineWidth = 0.11;
  g.beginPath(); g.moveTo(-1.4, -1.9); g.bezierCurveTo(-3.3 + tl * 0.3, -1.6, -4.1 + tl * 0.4, -3.8, -3.4 + tl * 0.5, -5.4); g.stroke();
  g.beginPath(); g.moveTo(-3.1 + tl * 0.5, -6.3); g.bezierCurveTo(-2.6 + tl * 0.6, -7.3, -1.6 + tl * 0.8, -7.5, -1.1 + tl * 0.9, -6.9); g.stroke();
  g.strokeStyle = '#f2a468'; g.lineWidth = 0.18;
  g.beginPath(); g.moveTo(-4.3 + tl * 0.6, -4.3); g.bezierCurveTo(-4.6 + tl * 0.6, -5.8, -3.6 + tl * 0.7, -7.3, -2.4 + tl * 0.9, -7.6); g.stroke();
  const lx = Math.sin(ph * Math.PI) * 1.1, ly = Math.max(0, Math.cos(ph * Math.PI)) * 0.5;
  ell(g, -0.6 + lx * 0.3, -1.3 - ly * 0.3, 1.45, 1.15, 0.3); fs(g, RUST, 0.17);
  ell(g, 0.6 + lx, -0.4 - ly, 1.3, 0.45); fs(g, RUST_D, 0.15);
  ell(g, 0.2, -3.5, 2.15, 2.85, -0.08); fs(g, RUST, 0.17);
  ell(g, 0.95, -3.2, 1.1, 2.0, -0.08); fs(g, CREAM, 0.12);
  const lx2 = -Math.sin(ph * Math.PI) * 1.1;
  ell(g, 1.2 + lx2, -0.45, 1.15, 0.42); fs(g, RUST, 0.15);
  if (Z.u === 'dlouha') {
    ell(g, 0.1, -8.6, 0.55, 1.7, -0.25); fs(g, RUST, 0.15); ell(g, 2.4, -8.8, 0.55, 1.8, 0.2); fs(g, RUST, 0.15);
  } else if (Z.u === 'kulata') {
    g.beginPath(); g.arc(-0.1, -7.6, 0.85, 0, 7); fs(g, RUST, 0.15); g.beginPath(); g.arc(2.7, -7.7, 0.85, 0, 7); fs(g, RUST, 0.15);
  } else if (Z.u === 'rohy') {
    g.strokeStyle = '#8a6a4a'; g.lineWidth = 0.22; g.beginPath(); g.moveTo(0.4, -8); g.lineTo(-0.3, -9.4); g.moveTo(-0.1, -8.7); g.lineTo(-0.9, -8.9); g.moveTo(2.2, -8); g.lineTo(2.9, -9.4); g.moveTo(2.7, -8.7); g.lineTo(3.4, -8.9); g.stroke();
    g.beginPath(); g.moveTo(-0.5, -7.0); g.lineTo(-0.9, -8.2); g.lineTo(0.7, -7.5); g.closePath(); fs(g, RUST, 0.15);
  } else {
    g.beginPath(); g.moveTo(-0.5, -6.9); g.lineTo(-0.95, -8.6); g.lineTo(0.7, -7.6); g.closePath(); fs(g, RUST, 0.15);
    g.beginPath(); g.moveTo(2.0, -7.6); g.lineTo(2.7, -9.0); g.lineTo(3.3, -7.2); g.closePath(); fs(g, RUST, 0.15);
  }
  ell(g, 1.25, -6.1, 2.0, 1.85, 0); fs(g, RUST, 0.17);
  ell(g, 2.45, -5.5, 1.15, 0.9, 0.1); fs(g, CREAM, 0.12);
  const eye = P.eye || 0;
  if (eye === 0) { ell(g, 2.05, -6.45, 0.34, 0.44); g.fillStyle = INK; g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(2.13, -6.6, 0.12, 0, 7); g.fill(); }
  else if (eye === 1) { g.strokeStyle = INK; g.lineWidth = 0.13; g.beginPath(); g.arc(2.05, -6.4, 0.34, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
  else { g.strokeStyle = INK; g.lineWidth = 0.13; g.beginPath(); g.moveTo(1.75, -6.75); g.lineTo(2.35, -6.15); g.moveTo(2.35, -6.75); g.lineTo(1.75, -6.15); g.stroke(); }
  g.beginPath(); g.arc(3.35, -5.95, 0.24, 0, 7); g.fillStyle = INK; g.fill();
  if (P.mouth) { ell(g, 2.75, -5.0, 0.32, 0.27); g.fillStyle = '#7a2a2a'; g.fill(); g.lineWidth = 0.09; g.strokeStyle = INK; g.stroke(); }
  else { g.strokeStyle = INK; g.lineWidth = 0.1; g.beginPath(); g.moveTo(2.4, -5.15); g.quadraticCurveTo(2.9, -4.85, 3.3, -5.25); g.stroke(); }
  const sc = hex, scD = shade(hex, -0.28);
  g.beginPath(); g.moveTo(0.7, -4.4); g.bezierCurveTo(0.2, -3.5, -0.3, -3.0, -0.2, -2.4); g.lineTo(0.7, -2.5); g.bezierCurveTo(0.9, -3.0, 1.3, -3.5, 1.6, -4.2); g.closePath(); fs(g, scD, 0.15);
  ell(g, 1.0, -4.45, 1.45, 0.5, -0.2); fs(g, sc, 0.16);
  g.strokeStyle = shade(hex, 0.55); g.lineWidth = 0.12; g.beginPath(); g.moveTo(0.1, -4.9); g.lineTo(0.0, -4.1); g.moveTo(1.0, -5.0); g.lineTo(0.95, -4.0); g.moveTo(1.9, -4.9); g.lineTo(1.9, -4.2); g.stroke();
  g.beginPath(); g.moveTo(-0.45, -7.7); g.bezierCurveTo(-0.3, -9.0, 0.5, -9.6, 1.3, -9.6); g.bezierCurveTo(2.3, -9.6, 3.0, -8.8, 3.0, -7.7); g.closePath(); fs(g, sc, 0.17);
  g.strokeStyle = shade(hex, -0.22); g.lineWidth = 0.09; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(0.3 + k * 0.9, -7.8); g.lineTo(0.5 + k * 0.8, -9.4); g.stroke(); }
  rrect(g, -0.75, -7.95, 4.0, 0.85, 0.4); fs(g, shade(hex, -0.12), 0.16);
  g.beginPath(); g.arc(1.3, -9.65, 0.5, 0, 7); fs(g, '#f8f1e1', 0.14);
  if (P.snowcap) { g.beginPath(); g.moveTo(-0.3, -8.4); g.bezierCurveTo(0.2, -9.9, 2.2, -9.9, 2.9, -8.5); g.bezierCurveTo(2.2, -8.9, 1.2, -8.2, 0.6, -8.8); g.bezierCurveTo(0.2, -8.5, -0.1, -8.4, -0.3, -8.4); g.closePath(); fs(g, '#fbf9f2', 0.12); }
  const sh = { x: 1.3, y: -3.9 };
  const armDraw = (x0, y0, x1, y1, bend) => {
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + (bend || 0), (y0 + y1) / 2 + 0.4, x1, y1); g.strokeStyle = INK; g.lineWidth = 0.9; g.stroke();
    g.strokeStyle = RUST; g.lineWidth = 0.68; g.stroke();
    g.beginPath(); g.arc(x1, y1, 0.42, 0, 7); fs(g, RUST_D, 0.12);
  };
  const fork = (fx, fy) => {
    g.beginPath(); g.moveTo(fx, fy + 0.9); g.lineTo(fx, fy - 0.4); g.moveTo(fx, fy - 0.4); g.lineTo(fx - 0.55, fy - 1.7); g.moveTo(fx, fy - 0.4); g.lineTo(fx + 0.55, fy - 1.65);
    g.strokeStyle = INK; g.lineWidth = 0.56; g.stroke(); g.strokeStyle = '#8a5a30'; g.lineWidth = 0.36; g.stroke();
  };
  if (arms === 'up') {
    armDraw(sh.x, sh.y, 4.3, -7.2, 0.4); armDraw(sh.x - 0.5, sh.y, -1.9, -7.4, -0.3); fork(4.3, -7.0);
  } else if (arms === 'down') {
    armDraw(sh.x, sh.y, 2.3, -2.2, 0.3); fork(2.9, -1.2);
  } else if (arms === 'run') {
    const sw = Math.sin(ph * Math.PI) * 1.0;
    armDraw(sh.x, sh.y, 2.6 + sw, -3.0, 0.2); armDraw(sh.x - 0.3, sh.y, 0.4 - sw, -2.9, -0.2);
  } else {
    const F = { x: 4.3 + ext * 0.5, y: -4.5 };
    const Pq = { x: F.x - 0.2 - pull * 2.4 + ext * 0.2, y: F.y + 0.2 + pull * 0.15 };
    g.strokeStyle = '#5b3a22'; g.lineWidth = 0.13;
    g.beginPath(); g.moveTo(F.x - 0.5, F.y - 1.7); g.lineTo(Pq.x, Pq.y); g.lineTo(F.x + 0.5, F.y - 1.65); g.stroke();
    fork(F.x, F.y);
    armDraw(sh.x, sh.y, F.x - 0.15, F.y + 0.7, 0.1);
    armDraw(sh.x - 0.1, sh.y + 0.3, Pq.x, Pq.y + 0.3, 0.2);
    g.beginPath(); g.arc(Pq.x, Pq.y, 0.3, 0, 7); fs(g, '#6a4528', 0.1);
  }
  if (P.stars) {
    g.fillStyle = '#f6c534'; g.strokeStyle = INK; g.lineWidth = 0.08;
    for (let k = 0; k < 3; k++) {
      const a = P.stars + k * 2.1, cx = 1.3 + Math.cos(a) * 2.4, cy = -9.1 + Math.sin(a) * 0.5, r = 0.42;
      g.beginPath(); for (let j = 0; j < 10; j++) { const rr2 = j % 2 ? r * 0.45 : r, aa = j * Math.PI / 5 - Math.PI / 2; g.lineTo(cx + Math.cos(aa) * rr2, cy + Math.sin(aa) * rr2); } g.closePath(); g.fill(); g.stroke();
    }
  }
  g.restore();
}

// 28 pozic: klid 0-3, mir 4-7, vystrel 8-11, zasah 12-15, radost 16-19, zasypana 20-23, beh 24-27
export const POZY = (function () {
  const L = [];
  [0, 0.1, 0, -0.1].forEach((b, i) => L.push({ bob: b, sq: [1, 1.015, 1, 0.985][i], tail: [0, 0.35, 0.6, 0.25][i] }));
  [0.12, 0.42, 0.74, 1].forEach((p) => L.push({ pull: p, lean: -0.03 - p * 0.07, tail: -0.2 - p * 0.3, bob: 0 }));
  [{ pull: 0.4, ext: 0.4, lean: 0.06, tail: 0.5 }, { pull: 0, ext: 1, lean: 0.14, tail: 0.9, bob: 0.1 }, { pull: 0, ext: 0.6, lean: 0.07, tail: 0.5 }, { pull: 0, ext: 0.2, lean: 0.02, tail: 0.2 }].forEach((o) => L.push(o));
  [{ eye: 2, mouth: 1, sq: 0.9, lean: -0.12, arms: 'down', stars: 0.5 }, { eye: 2, mouth: 1, sq: 0.86, lean: -0.22, arms: 'down', stars: 1.5 },
    { eye: 1, mouth: 1, sq: 0.93, lean: -0.12, arms: 'down', stars: 2.5 }, { eye: 0, lean: -0.04, arms: 'down', stars: 3.5 }].forEach((o) => L.push(o));
  [{ arms: 'up', bob: 0, sq: 0.94, mouth: 1 }, { arms: 'up', bob: 1.2, mouth: 1, tail: 0.5 }, { arms: 'up', bob: 1.7, mouth: 1, tail: 0.9 }, { arms: 'up', bob: 0.7, mouth: 1, tail: 0.2 }].forEach((o) => L.push(o));
  [{ eye: 1, arms: 'down', lean: 0.05, snowcap: 1, sq: 0.97 }, { eye: 1, arms: 'down', lean: 0.07, snowcap: 1, sq: 0.95 }, { eye: 1, arms: 'down', lean: 0.04, snowcap: 1, sq: 0.97 }, { eye: 1, arms: 'down', lean: 0.07, snowcap: 1, sq: 0.99 }].forEach((o) => L.push(o));
  [0, 0.5, 1, 1.5].forEach((p, i) => L.push({ arms: 'run', legs: p, lean: 0.14, bob: i % 2 ? 0.7 : 0.1, tail: i % 2 ? 0.8 : -0.4 }));
  return L;
})();
export const DEF_ANIM = { klid: [0, 1, 2, 3], mir: [4, 5, 6, 7], vystrel: [8, 9, 10, 11], zasah: [12, 13, 14, 15], radost: [16, 17, 18, 19], zasypana: [20, 21, 22, 23], beh: [24, 25, 26, 27] };

// ppu = pixelů na návrhovou jednotku
export function fbVeverka(hex, ppu, zv) {
  const fw = Math.round(11 * ppu), fh = Math.round(11.5 * ppu), cols = 4, rows = 7;
  const c = mkCanvas(fw * cols, fh * rows), g = c.getContext('2d');
  for (let i = 0; i < POZY.length; i++) {
    g.save();
    g.translate((i % cols) * fw + fw * 0.5, Math.floor(i / cols) * fh + fh * 0.939);
    g.scale(ppu, ppu);
    drawVeverka(g, hex, Object.assign({ zv: zv | 0 }, POZY[i]));
    g.restore();
  }
  return { img: c, meta: { fw, fh, cols, kotva: [0.5, 0.939], vyska: 9 / 11.5, anim: DEF_ANIM } };
}

export function fbCepice(hex, ppu) {
  const w = Math.round(4.4 * ppu), h = Math.round(3.8 * ppu), c = mkCanvas(w, h), g = c.getContext('2d');
  g.translate(w / 2, h * 0.97); g.scale(ppu, ppu); g.translate(-1.25, 7.7 + 0.35);
  g.lineJoin = 'round';
  g.beginPath(); g.moveTo(-0.45, -7.7); g.bezierCurveTo(-0.3, -9.0, 0.5, -9.6, 1.3, -9.6); g.bezierCurveTo(2.3, -9.6, 3.0, -8.8, 3.0, -7.7); g.closePath(); fs(g, hex, 0.17);
  g.strokeStyle = shade(hex, -0.22); g.lineWidth = 0.09; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(0.3 + k * 0.9, -7.8); g.lineTo(0.5 + k * 0.8, -9.4); g.stroke(); }
  rrect(g, -0.75, -7.95, 4.0, 0.85, 0.4); fs(g, shade(hex, -0.12), 0.16);
  g.beginPath(); g.arc(1.3, -9.65, 0.5, 0, 7); fs(g, '#f8f1e1', 0.14);
  return { img: c, meta: { w: 4.4, h: 3.8 } };
}

export function fbSisky(ppu) {
  const fw = Math.round(3.4 * ppu), fh = Math.round(4.4 * ppu), c = mkCanvas(fw * 6, fh), g = c.getContext('2d');
  const typy = [
    { c: '#b8793c', k: 1, tip: '#8a5426' }, { c: '#7a4a28', k: 1.25, tip: '#4c2c18' }, { c: '#9c6a3a', k: 1, tip: '#6a4220' },
    { c: '#a9d4ec', k: 1, tip: '#6fa6cc' }, { c: '#cfa66a', k: 0.95, tip: '#a07a42' }, { c: '#5f4630', k: 1, tip: '#3b2a1c' },
  ];
  typy.forEach((t, i) => {
    g.save(); g.translate(i * fw + fw / 2, fh * 0.96); g.scale(ppu, ppu); g.lineJoin = 'round'; g.lineCap = 'round';
    const w = 1.15 * t.k;
    g.beginPath(); g.moveTo(0, -3.6); g.bezierCurveTo(w * 0.8, -3.1, w * 1.1, -1.7, w * 0.8, -0.8); g.bezierCurveTo(w * 0.5, -0.1, -w * 0.5, -0.1, -w * 0.8, -0.8); g.bezierCurveTo(-w * 1.1, -1.7, -w * 0.8, -3.1, 0, -3.6); g.closePath();
    fs(g, t.c, 0.15);
    g.strokeStyle = t.tip; g.lineWidth = 0.1;
    for (let r = 0; r < 4; r++) { const y = -3.0 + r * 0.7; g.beginPath(); g.moveTo(-w * (0.55 + r * 0.08), y + 0.35); g.quadraticCurveTo(0, y - 0.2, w * (0.55 + r * 0.08), y + 0.35); g.stroke(); }
    g.beginPath(); g.moveTo(0, -0.1); g.lineTo(0.1, 0.35); g.lineWidth = 0.2; g.strokeStyle = INK; g.stroke();
    if (i === 3) { g.fillStyle = '#fff'; g.beginPath(); g.arc(-0.35, -2.4, 0.18, 0, 7); g.fill(); g.beginPath(); g.arc(0.3, -1.3, 0.12, 0, 7); g.fill(); }
    if (i === 5) { g.fillStyle = '#a9c4e0'; g.beginPath(); g.arc(0.5, -0.2, 0.2, 0, 7); g.fill(); }
    g.restore();
  });
  return { img: c, meta: { fw, fh, poradi: 'sbozrm' } };
}

// nové šišky: x bomba, y žalud, k kaštan, p padavka (špičkou nahoru jako ostatní)
export function fbSisky2(ppu) {
  const fw = Math.round(3.4 * ppu), fh = Math.round(4.4 * ppu), c = mkCanvas(fw * 4, fh), g = c.getContext('2d');
  for (let i = 0; i < 4; i++) {
    g.save(); g.translate(i * fw + fw / 2, fh * 0.96); g.scale(ppu, ppu); g.lineJoin = 'round'; g.lineCap = 'round';
    if (i === 0) { // bomba
      g.beginPath(); g.moveTo(0, -3.1); g.quadraticCurveTo(0.2, -3.6, 0.7, -3.8); g.lineWidth = 0.34; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.18; g.strokeStyle = '#7a4a26'; g.stroke();
      g.beginPath(); g.arc(0, -1.55, 1.5, 0, 7); fs(g, '#4a2f1e', 0.17);
      g.strokeStyle = '#2e1c11'; g.lineWidth = 0.1;
      for (let r = 0; r < 3; r++) for (let k = -1; k <= 1; k++) { g.beginPath(); g.arc(k * 0.85 + (r % 2) * 0.4 - 0.2, -2.2 + r * 0.8, 0.45, 0.2, Math.PI - 0.2); g.stroke(); }
      g.beginPath(); g.moveTo(-1.48, -1.95); g.lineTo(1.48, -1.95); g.lineTo(1.4, -1.35); g.lineTo(-1.4, -1.35); g.closePath(); fs(g, '#e0352b', 0.14);
      g.beginPath(); g.moveTo(-0.3, -1.65); g.lineTo(-0.8, -1.0); g.moveTo(0.3, -1.65); g.lineTo(0.8, -1.0); g.lineWidth = 0.22; g.strokeStyle = INK; g.stroke();
    } else if (i === 1) { // žalud
      g.beginPath(); g.moveTo(0, -3.2); g.lineTo(0, -2.7); g.lineWidth = 0.3; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.ellipse(0, -1.5, 0.85, 1.25, 0, 0, 7); fs(g, '#d9a441', 0.15);
      g.beginPath(); g.ellipse(0, -2.35, 1.05, 0.65, 0, Math.PI, 0); g.closePath(); fs(g, '#7a4a26', 0.15);
      g.strokeStyle = '#4e2f18'; g.lineWidth = 0.08; g.beginPath(); g.moveTo(-0.6, -2.5); g.lineTo(0.2, -2.0); g.moveTo(0.2, -2.7); g.lineTo(0.8, -2.2); g.moveTo(-0.2, -2.0); g.lineTo(0.5, -2.7); g.stroke();
    } else if (i === 2) { // kaštan
      g.beginPath(); g.arc(0, -1.6, 1.4, 0, 7); fs(g, '#8a3f1c', 0.16);
      g.beginPath(); g.ellipse(0, -0.55, 0.75, 0.38, 0, 0, 7); fs(g, '#e8c89a', 0.1);
      g.beginPath(); g.ellipse(-0.5, -2.3, 0.35, 0.2, -0.6, 0, 7); g.fillStyle = 'rgba(255,255,255,0.85)'; g.fill();
    } else { // padavka: těžká tmavá šiška
      const w = 1.2;
      g.beginPath(); g.moveTo(0, -3.6); g.bezierCurveTo(w * 0.8, -3.1, w * 1.15, -1.7, w * 0.85, -0.8); g.bezierCurveTo(w * 0.5, -0.1, -w * 0.5, -0.1, -w * 0.85, -0.8); g.bezierCurveTo(-w * 1.15, -1.7, -w * 0.8, -3.1, 0, -3.6); g.closePath();
      fs(g, '#4f6b3c', 0.15); g.strokeStyle = '#2f4224'; g.lineWidth = 0.1;
      for (let r = 0; r < 4; r++) { const y = -3.0 + r * 0.7; g.beginPath(); g.moveTo(-w * (0.55 + r * 0.08), y + 0.35); g.quadraticCurveTo(0, y - 0.2, w * (0.55 + r * 0.08), y + 0.35); g.stroke(); }
    }
    g.restore();
  }
  return { img: c, meta: { fw, fh, poradi: 'xykp' } };
}

// vánoční šišky: 0 rolnička, 1–2 perníček (dva kroky), 3–4 kapr (dva záběry ocasu), 5 cukrová hůl, 6 prskavka, 7 rampouch (špičkou nahoru)
export function fbSisky3(ppu) {
  const fw = Math.round(3.4 * ppu), fh = Math.round(4.4 * ppu), c = mkCanvas(fw * 8, fh), g = c.getContext('2d');
  // všechny podcesty jedním tahem: nejdřív obrys, pak výplň, takže uvnitř nejsou čáry
  const slep = (fn, fill, lw) => { g.beginPath(); fn(); g.lineWidth = (lw || 0.17) * 2 * LW; g.strokeStyle = INK; g.stroke(); g.fillStyle = fill; g.fill(); };
  for (let i = 0; i < 8; i++) {
    g.save(); g.translate(i * fw + fw / 2, fh * 0.96); g.scale(ppu, ppu); g.lineJoin = 'round'; g.lineCap = 'round';
    if (i === 0) { // rolnička
      g.beginPath(); g.arc(0, -3.75, 0.36, 0, 7); g.lineWidth = 0.18 * LW; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.moveTo(-0.5, -3.3); g.bezierCurveTo(-0.55, -3.55, 0.55, -3.55, 0.5, -3.3); g.bezierCurveTo(1.4, -2.6, 1.0, -1.4, 1.75, -0.95); g.lineTo(-1.75, -0.95); g.bezierCurveTo(-1.0, -1.4, -1.4, -2.6, -0.5, -3.3); g.closePath(); fs(g, '#ffc93c', 0.17);
      g.save(); g.clip(); g.fillStyle = '#ffe27a'; g.beginPath(); g.ellipse(-0.55, -2.2, 0.35, 0.95, 0.25, 0, 7); g.fill(); g.fillStyle = '#e8a91c'; g.fillRect(0.7, -3.6, 1.2, 3); g.restore();
      g.beginPath(); g.moveTo(-1.8, -0.95); g.lineTo(1.8, -0.95); g.lineWidth = 0.2 * LW; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.moveTo(-1.35, -1.4); g.quadraticCurveTo(0, -1.15, 1.35, -1.4); g.lineWidth = 0.1 * LW; g.stroke();
      g.beginPath(); g.arc(0, -0.65, 0.34, 0, 7); fs(g, '#7a4a26', 0.12);
      g.beginPath(); g.moveTo(0, -3.35); g.lineTo(-0.9, -3.85); g.lineTo(-0.85, -3.1); g.closePath(); g.moveTo(0, -3.35); g.lineTo(0.9, -3.85); g.lineTo(0.85, -3.1); g.closePath(); fs(g, '#e0352b', 0.1);
    } else if (i === 1 || i === 2) { // perníček: dva kroky
      const B = i === 2, arm = B ? 0.5 : -0.25;
      slep(() => {
        g.moveTo(0.72, -3.5); g.arc(0, -3.5, 0.72, 0, 7); g.closePath(); // hlava
        g.moveTo(-0.6, -2.85); g.lineTo(0.6, -2.85); g.lineTo(0.62, -1.45); g.lineTo(-0.62, -1.45); g.closePath(); // tělo
        g.moveTo(-0.45, -2.75); g.lineTo(-1.6, -2.55 + arm); g.lineTo(-1.6, -2.05 + arm); g.lineTo(-0.45, -2.2); g.closePath();
        g.moveTo(0.45, -2.75); g.lineTo(1.6, -2.55 - arm); g.lineTo(1.6, -2.05 - arm); g.lineTo(0.45, -2.2); g.closePath();
        if (B) { g.moveTo(-0.55, -1.6); g.lineTo(-1.35, -0.12); g.lineTo(-0.8, -0.05); g.lineTo(0, -1.6); g.closePath(); g.moveTo(0.05, -1.6); g.lineTo(0.55, -0.12); g.lineTo(1.1, -0.15); g.lineTo(0.6, -1.6); g.closePath(); }
        else { g.moveTo(-0.6, -1.6); g.lineTo(-0.95, -0.1); g.lineTo(-0.35, -0.1); g.lineTo(-0.05, -1.6); g.closePath(); g.moveTo(0.05, -1.6); g.lineTo(0.35, -0.1); g.lineTo(0.95, -0.1); g.lineTo(0.6, -1.6); g.closePath(); }
      }, '#c98a4b', 0.15);
      g.strokeStyle = '#fff'; g.lineWidth = 0.13 * LW; g.beginPath();
      g.moveTo(-1.6, -2.3 + arm); g.lineTo(-1.25, -2.3 + arm); g.moveTo(1.6, -2.3 - arm); g.lineTo(1.25, -2.3 - arm);
      g.moveTo(-0.35, -3.2); g.quadraticCurveTo(0, -2.95, 0.35, -3.2);
      g.moveTo(-0.6, -2.8); g.lineTo(0.6, -2.8); g.stroke();
      g.fillStyle = INK; g.beginPath(); g.arc(-0.25, -3.62, 0.09, 0, 7); g.arc(0.25, -3.62, 0.09, 0, 7); g.fill();
      g.fillStyle = '#e0352b'; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(0, -2.5 + k * 0.4, 0.11, 0, 7); g.fill(); }
    } else if (i === 3 || i === 4) { // kapr: hlava nahoře, ocas dole
      const sw = i === 4 ? 0.55 : -0.35;
      g.beginPath(); g.moveTo(0, -0.95); g.lineTo(-0.85 + sw, -0.05); g.lineTo(0.15 + sw, -0.3); g.lineTo(0.9 + sw, -0.05); g.closePath(); fs(g, '#e0602a', 0.14); // ocas
      g.beginPath(); g.moveTo(0, -3.95); g.bezierCurveTo(1.25, -3.6, 1.35, -1.8, 0.35, -0.85); g.lineTo(-0.35, -0.85); g.bezierCurveTo(-1.35, -1.8, -1.25, -3.6, 0, -3.95); g.closePath(); fs(g, '#f08a24', 0.17);
      g.save(); g.clip(); g.fillStyle = '#ffd9a0'; g.beginPath(); g.ellipse(0.05, -1.6, 0.55, 1.5, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(34,48,90,.45)'; g.lineWidth = 0.07 * LW;
      for (let r = 0; r < 4; r++) for (let k = -1; k <= 1; k++) { g.beginPath(); g.arc(k * 0.55, -3.0 + r * 0.55, 0.3, 0.2, Math.PI - 0.2); g.stroke(); } g.restore();
      g.beginPath(); g.moveTo(-1.0, -2.4); g.lineTo(-1.65, -1.7); g.lineTo(-0.9, -1.6); g.closePath(); g.moveTo(1.0, -2.4); g.lineTo(1.65, -1.7); g.lineTo(0.9, -1.6); g.closePath(); fs(g, '#e0602a', 0.12);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(-0.45, -3.3, 0.24, 0, 7); g.fill(); g.lineWidth = 0.1 * LW; g.strokeStyle = INK; g.stroke(); g.fillStyle = INK; g.beginPath(); g.arc(-0.42, -3.3, 0.1, 0, 7); g.fill();
      g.beginPath(); g.moveTo(-0.4, -2.85); g.quadraticCurveTo(0, -2.7, 0.4, -2.85); g.lineWidth = 0.1 * LW; g.stroke();
      g.beginPath(); g.moveTo(0.25, -3.5); g.lineTo(0.55, -3.25); g.lineWidth = 0.1 * LW; g.stroke();
    } else if (i === 5) { // cukrová hůl
      const path = () => { g.beginPath(); g.moveTo(0.5, -0.2); g.lineTo(0.5, -3.0); g.arc(-0.2, -3.0, 0.7, 0, -Math.PI, true); g.lineTo(-0.9, -2.6); };
      path(); g.lineWidth = 1.0 * LW; g.strokeStyle = INK; g.stroke();
      path(); g.lineWidth = 0.7 * LW; g.strokeStyle = '#fff'; g.stroke();
      path(); g.lineCap = 'butt'; g.lineWidth = 0.7 * LW; g.strokeStyle = '#e0352b'; g.setLineDash([0.34 * ppu / ppu, 0.34]); g.stroke(); g.setLineDash([]);
      g.lineCap = 'round'; g.beginPath(); g.moveTo(0.28, -3.5); g.lineTo(0.28, -1.0); g.lineWidth = 0.1 * LW; g.strokeStyle = 'rgba(255,255,255,.8)'; g.stroke();
    } else if (i === 6) { // prskavka: drátek s jiskřící hlavou
      g.beginPath(); g.moveTo(0, -0.15); g.lineTo(0, -3.1); g.lineWidth = 0.4 * LW; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.2 * LW; g.strokeStyle = '#cfd6e2'; g.stroke();
      g.beginPath(); g.moveTo(-0.3, -0.1); g.lineTo(-0.3, -0.9); g.lineTo(0.3, -0.9); g.lineTo(0.3, -0.1); g.closePath(); fs(g, '#e0352b', 0.1);
      g.beginPath(); for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, q = k % 2 ? 0.5 : 1.15; g.lineTo(Math.cos(a) * q, -3.55 + Math.sin(a) * q); } g.closePath(); fs(g, '#ffd24a', 0.12);
      g.beginPath(); g.arc(0, -3.55, 0.38, 0, 7); g.fillStyle = '#fff'; g.fill();
      g.strokeStyle = '#ffd24a'; g.lineWidth = 0.1 * LW; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k * 1.05 + 0.3; g.moveTo(Math.cos(a) * 1.3, -3.55 + Math.sin(a) * 1.3); g.lineTo(Math.cos(a) * 1.7, -3.55 + Math.sin(a) * 1.7); } g.stroke();
    } else { // rampouch
      g.beginPath(); g.moveTo(0, -4.2); g.bezierCurveTo(0.2, -3.0, 0.75, -1.8, 0.7, -0.5); g.quadraticCurveTo(0.35, -0.2, 0, -0.45); g.quadraticCurveTo(-0.35, -0.2, -0.7, -0.5); g.bezierCurveTo(-0.75, -1.8, -0.2, -3.0, 0, -4.2); g.closePath(); fs(g, '#bfeaff', 0.17);
      g.save(); g.clip(); g.fillStyle = '#7cc4ea'; g.fillRect(0.12, -4.4, 1, 4.2); g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(-0.15, -3.6); g.lineTo(-0.45, -0.7); g.lineTo(-0.2, -0.7); g.lineTo(0.0, -3.6); g.closePath(); g.fill(); g.restore();
      g.beginPath(); g.moveTo(0.1, -4.0); g.bezierCurveTo(0.2, -3.0, 0.75, -1.8, 0.7, -0.5); g.lineWidth = 0.17 * LW; g.strokeStyle = INK; g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0.55, -3.0); g.lineTo(0.62, -2.75); g.lineTo(0.88, -2.7); g.lineTo(0.62, -2.62); g.lineTo(0.55, -2.35); g.lineTo(0.48, -2.62); g.lineTo(0.22, -2.7); g.lineTo(0.48, -2.75); g.closePath(); g.fill();
    }
    g.restore();
  }
  return { img: c, meta: { fw, fh, poradi: 'ngcgchji' } };
}

export function fbCak(ppu) {
  const f = Math.round(8 * ppu), c = mkCanvas(f * 4, f), g = c.getContext('2d');
  for (let i = 0; i < 4; i++) {
    g.save(); g.translate(i * f + f / 2, f * 0.62); g.scale(f / 16, f / 16); g.lineJoin = 'round';
    const k = [0.45, 0.75, 1, 1.12][i];
    g.globalAlpha = [1, 1, 0.95, 0.7][i];
    const rr = rnd(9 + i), n = 7, bl = [];
    for (let j = 0; j <= n; j++) { const a = Math.PI + (j / n) * Math.PI, rad = (4.2 + rr() * 1.3) * k; bl.push([Math.cos(a) * rad * 1.15, Math.sin(a) * rad * 0.9, (1.5 + rr() * 0.9) * k]); }
    bl.push([0, -1.5 * k, 3.4 * k]);
    g.strokeStyle = INK; g.lineWidth = 0.3;
    bl.forEach((b) => { g.beginPath(); g.arc(b[0], b[1], b[2], 0, 7); g.stroke(); });
    g.fillStyle = '#fbfaf5';
    bl.forEach((b) => { g.beginPath(); g.arc(b[0], b[1], b[2] - 0.12, 0, 7); g.fill(); });
    const r2 = rnd(40 + i);
    for (let j = 0; j < 6; j++) { g.beginPath(); g.arc((r2() - 0.5) * 12 * k, -r2() * 7 * k - 2, 0.3 + r2() * 0.35, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 0.08; g.stroke(); }
    g.restore();
  }
  return { img: c, meta: { fw: f, fh: f, n: 4, sirka: 8, kotvaY: 0.62 } };
}

export function fbDarek(ppu) {
  const w = Math.round(4 * ppu), c = mkCanvas(w, w), g = c.getContext('2d');
  g.translate(w / 2, w * 0.96); g.scale(ppu, ppu); g.lineJoin = 'round';
  rrect(g, -1.5, -3, 3, 2.9, 0.25); fs(g, '#d8453c', 0.17);
  rrect(g, -1.7, -3.5, 3.4, 0.95, 0.22); fs(g, '#e8665a', 0.17);
  g.fillStyle = '#f6d36a'; g.fillRect(-0.28, -3.5, 0.56, 3.4); g.lineWidth = 0.08; g.strokeStyle = INK; g.strokeRect(-0.28, -3.5, 0.56, 3.4);
  g.beginPath(); g.ellipse(-0.55, -3.9, 0.55, 0.35, -0.5, 0, 7); fs(g, '#f6d36a', 0.12); g.beginPath(); g.ellipse(0.55, -3.9, 0.55, 0.35, 0.5, 0, 7); fs(g, '#f6d36a', 0.12);
  return { img: c, meta: { w: 4 } };
}

// zlaté prasátko (záloha): list 3 políček vedle sebe – stojí, skok, zásah; patou dole uprostřed políčka
export function fbPrasatko(ppu) {
  const fw = Math.round(5.2 * ppu), fh = Math.round(4.6 * ppu), c = mkCanvas(fw * 3, fh), g = c.getContext('2d');
  const GOLD = '#f4c23a', LIGHT = '#fde48a', DARK = '#d79a1e', PINK = '#f3a98a';
  for (let i = 0; i < 3; i++) {
    g.save(); g.translate(fw * i + fw / 2, fh - 0.25 * ppu); g.scale(ppu, ppu); g.lineJoin = 'round'; g.lineCap = 'round';
    const hop = i === 1, hit = i === 2;
    if (hit) g.rotate(-0.12);
    const sq = hit ? 0.88 : hop ? 1.06 : 1, ry = hop ? 1.3 : 1.45;
    // nohy
    const leg = (x, dx) => { g.beginPath(); g.moveTo(x, -1.0); g.lineTo(x + dx, hop ? -0.2 : 0); g.lineWidth = 0.62; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.4; g.strokeStyle = DARK; g.stroke(); };
    leg(-1.1, hop ? -0.5 : 0); leg(-0.4, hop ? -0.2 : 0); leg(0.7, hop ? 0.5 : 0); leg(1.3, hop ? 0.7 : 0);
    // ocásek
    g.beginPath(); g.moveTo(-1.8, -1.9 * sq); g.bezierCurveTo(-2.5, -2.5, -2.0, -3.0, -2.5, -2.8); g.lineWidth = 0.5; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.28; g.strokeStyle = GOLD; g.stroke();
    // tělo
    g.beginPath(); g.ellipse(0, -1.85 * sq, 2.05, ry * sq, 0, 0, 7); g.fillStyle = GOLD; g.fill();
    g.save(); g.clip(); g.fillStyle = DARK; g.beginPath(); g.ellipse(0.4, -0.5 * sq, 2.6, 1.1, 0, 0, 7); g.fill(); g.fillStyle = LIGHT; g.beginPath(); g.ellipse(-0.7, -2.7 * sq, 1.0, 0.45, -0.4, 0, 7); g.fill(); g.restore();
    g.beginPath(); g.ellipse(0, -1.85 * sq, 2.05, ry * sq, 0, 0, 7); g.lineWidth = 0.16; g.strokeStyle = INK; g.stroke();
    // štěrbina na mince
    g.beginPath(); g.moveTo(-0.7, -3.05 * sq); g.lineTo(0.5, -3.1 * sq); g.lineWidth = 0.2; g.strokeStyle = INK; g.stroke();
    // ucho
    g.beginPath(); g.moveTo(0.9, -2.9 * sq); g.lineTo(1.35, -3.75 * sq); g.lineTo(1.85, -2.85 * sq); g.closePath(); g.fillStyle = DARK; g.fill(); g.lineWidth = 0.15; g.strokeStyle = INK; g.stroke();
    // rypák
    g.beginPath(); g.ellipse(2.05, -1.7 * sq, 0.55, 0.5, 0, 0, 7); g.fillStyle = PINK; g.fill(); g.stroke();
    g.fillStyle = INK; g.beginPath(); g.ellipse(2.2, -1.8 * sq, 0.08, 0.14, 0, 0, 7); g.ellipse(2.2, -1.55 * sq, 0.08, 0.14, 0, 0, 7); g.fill();
    // oko
    if (hit) { g.lineWidth = 0.16; g.strokeStyle = INK; g.beginPath(); g.moveTo(1.0, -2.45); g.lineTo(1.5, -1.95); g.moveTo(1.5, -2.45); g.lineTo(1.0, -1.95); g.stroke(); }
    else { g.beginPath(); g.ellipse(1.25, -2.2 * sq, 0.16, 0.22, 0, 0, 7); g.fillStyle = INK; g.fill(); g.beginPath(); g.arc(1.3, -2.3 * sq, 0.06, 0, 7); g.fillStyle = '#fff'; g.fill(); }
    // tvář
    g.beginPath(); g.ellipse(1.3, -1.45 * sq, 0.28, 0.17, 0, 0, 7); g.fillStyle = 'rgba(232,90,70,.55)'; g.fill();
    if (hit) { g.fillStyle = '#fff6b0'; for (let k = 0; k < 3; k++) { const a = -1 + k * 1.0, x = Math.cos(a) * 1.9, y = -3.6 + Math.sin(a * 1.7) * 0.3; g.beginPath(); for (let q = 0; q < 10; q++) { const rr = q % 2 ? 0.14 : 0.35, an = q * Math.PI / 5 - Math.PI / 2; g.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); } g.closePath(); g.fill(); g.lineWidth = 0.06; g.stroke(); } }
    g.restore();
  }
  return { img: c, meta: { fw, fh, n: 3 } };
}
export function fbSane(ppu) {
  const W = 18, H = 9.5, c = mkCanvas(W * ppu, H * ppu), g = c.getContext('2d');
  g.scale(ppu, ppu); g.translate(W * 0.5, H * 0.9); g.lineJoin = 'round'; g.lineCap = 'round';
  g.strokeStyle = INK; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-6.5, -0.4); g.lineTo(5.5, -0.4); g.quadraticCurveTo(7.5, -0.5, 7.4, -2.2); g.stroke();
  g.strokeStyle = '#9a6a3c'; g.lineWidth = 0.5; g.stroke();
  g.beginPath(); g.moveTo(-5.5, -2.6); g.bezierCurveTo(-6.2, -6.6, -2.6, -8.0, -1.4, -5.0); g.lineTo(-1.2, -2.6); g.closePath(); fs(g, '#8d5a34', 0.2);
  rrect(g, -3.6, -6.1, 1.8, 1.6, 0.2); fs(g, '#4f8fd0', 0.15); rrect(g, -4.8, -4.7, 1.8, 1.5, 0.2); fs(g, '#f6d36a', 0.15);
  g.beginPath(); g.moveTo(-0.8, -2.2); g.lineTo(-0.5, -4.3); g.bezierCurveTo(1.5, -5.0, 5.2, -5.0, 7.2, -3.6); g.bezierCurveTo(7.6, -2.6, 7.2, -2.0, 6.4, -1.9); g.lineTo(-0.8, -1.9); g.closePath(); fs(g, '#cf3a34', 0.2);
  g.beginPath(); g.moveTo(0, -2.6); g.lineTo(6.6, -2.6); g.lineWidth = 0.14; g.strokeStyle = '#f6d36a'; g.stroke();
  g.beginPath(); g.arc(3.1, -6.0, 1.0, 0, 7); fs(g, '#f1c9a2', 0.15);
  g.beginPath(); g.moveTo(2.0, -6.5); g.lineTo(3.2, -8.4); g.lineTo(4.2, -6.4); g.closePath(); fs(g, '#cf3a34', 0.15);
  g.beginPath(); g.arc(3.2, -8.5, 0.32, 0, 7); fs(g, '#f8f1e1', 0.1);
  g.beginPath(); g.moveTo(2.5, -5.4); g.quadraticCurveTo(3.2, -4.2, 4.1, -5.4); g.fillStyle = '#f8f1e1'; g.fill(); g.lineWidth = 0.1; g.strokeStyle = INK; g.stroke();
  return { img: c, meta: { w: W, h: H } };
}
export function fbSanky(ppu) {
  const W = 7, H = 3.6, c = mkCanvas(W * ppu, H * ppu), g = c.getContext('2d');
  g.scale(ppu, ppu); g.translate(W / 2, H * 0.92); g.lineJoin = 'round'; g.lineCap = 'round';
  g.strokeStyle = INK; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-3, -0.3); g.lineTo(2.5, -0.3); g.quadraticCurveTo(3.4, -0.4, 3.2, -1.4); g.stroke();
  g.strokeStyle = '#7a4a26'; g.lineWidth = 0.38; g.stroke();
  rrect(g, -2.5, -1.8, 5.0, 0.75, 0.2); fs(g, '#b9503a', 0.16);
  g.beginPath(); g.moveTo(-1.9, -1.05); g.lineTo(-1.9, -0.3); g.moveTo(1.9, -1.05); g.lineTo(1.9, -0.3); g.lineWidth = 0.3; g.strokeStyle = INK; g.stroke();
  return { img: c, meta: { w: W, h: H } };
}

// ---------- kulisy ----------
function smrk(g, w, h) {
  const tiers = 5;
  g.lineJoin = 'round';
  g.fillStyle = '#6d4a32'; g.fillRect(-w * 0.06, -h * 0.1, w * 0.12, h * 0.1);
  for (let i = 0; i < tiers; i++) {
    const by = -h * (0.08 + 0.155 * i), tw = w * (0.5 - 0.09 * i + 0.06), th = h * 0.27;
    g.beginPath(); g.moveTo(-tw, by); g.quadraticCurveTo(-tw * 0.4, by - th * 0.5, 0, by - th); g.quadraticCurveTo(tw * 0.4, by - th * 0.5, tw, by);
    g.quadraticCurveTo(tw * 0.5, by + h * 0.035, 0, by + h * 0.02); g.quadraticCurveTo(-tw * 0.5, by + h * 0.035, -tw, by); g.closePath();
    g.fillStyle = i % 2 ? '#2f8f5b' : '#37a068'; g.fill(); g.lineWidth = 0.14; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.moveTo(-tw * 0.82, by - th * 0.08); g.quadraticCurveTo(-tw * 0.3, by - th * 0.62, 0, by - th * 0.97); g.quadraticCurveTo(tw * 0.35, by - th * 0.6, tw * 0.82, by - th * 0.08);
    g.quadraticCurveTo(tw * 0.4, by - th * 0.28, 0, by - th * 0.2); g.quadraticCurveTo(-tw * 0.4, by - th * 0.3, -tw * 0.82, by - th * 0.08); g.closePath();
    g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 0.09; g.stroke();
  }
}
function holy(g, w, h, seed) {
  const r = rnd(seed);
  g.lineCap = 'round';
  const br = (x, y, a, len, wd, d) => {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    g.strokeStyle = '#8a6d62'; g.lineWidth = wd; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
    if (d <= 0) return;
    const n = d > 3 ? 2 : 2 + ((r() * 2) | 0);
    for (let i = 0; i < n; i++) br(x2, y2, a + (r() - 0.5) * 1.3 + (i - (n - 1) / 2) * 0.35, len * (0.68 + r() * 0.1), wd * 0.68, d - 1);
  };
  br(0, 0, -Math.PI / 2, h * 0.3, w * 0.07, 4);
}
export function fbProp(name, ppu) {
  const B = { smrk1: [8, 17, 1], smrk2: [6, 13, 2], strom_holy: [13, 20, 3], stromek: [7, 11.5, 4], snehulak: [5, 8, 5], chalupa: [24, 17, 6], krmelec: [4.5, 6.5, 7] }[name];
  if (!B) return null;
  const pad = 1.2, W = B[0] + pad * 2, H = B[1] + pad * 2, c = mkCanvas(W * ppu, H * ppu), g = c.getContext('2d');
  g.scale(ppu, ppu); g.translate(W / 2, H - pad); g.lineJoin = 'round'; g.lineCap = 'round';
  if (name === 'smrk1' || name === 'smrk2') smrk(g, B[0], B[1]);
  else if (name === 'strom_holy') holy(g, B[0], B[1], B[2]);
  else if (name === 'stromek') {
    const w = B[0], h = B[1];
    g.fillStyle = '#6d4a32'; g.fillRect(-0.35, -1, 0.7, 1);
    for (let i = 0; i < 3; i++) { const by = -0.8 - i * 2.9, tw = w * (0.5 - i * 0.12), th = 3.9; g.beginPath(); g.moveTo(-tw, by); g.lineTo(0, by - th); g.lineTo(tw, by); g.quadraticCurveTo(0, by + 0.5, -tw, by); g.closePath(); fs(g, i % 2 ? '#3f7d5c' : '#4a8a66', 0.13); }
    [['#d8342c', -1.2, -2.2], ['#f6c534', 1.1, -1.4], ['#d8342c', 0.9, -4.6], ['#f6c534', -0.7, -5.4], ['#4f8fd0', 0.2, -3.2], ['#d8342c', -0.2, -7.4], ['#f6c534', 1.0, -7.2]].forEach((b) => { g.beginPath(); g.arc(b[1], b[2], 0.38, 0, 7); fs(g, b[0], 0.08); });
    g.beginPath(); for (let j = 0; j < 10; j++) { const rr2 = j % 2 ? 0.34 : 0.8, aa = j * Math.PI / 5 - Math.PI / 2; g.lineTo(Math.cos(aa) * rr2, -h + 1.0 + Math.sin(aa) * rr2); } g.closePath(); fs(g, '#f6c534', 0.09);
  } else if (name === 'snehulak') {
    g.beginPath(); g.arc(0, -1.3, 1.5, 0, 7); fs(g, '#fbfaf5', 0.13); g.beginPath(); g.arc(0, -3.6, 1.15, 0, 7); fs(g, '#fbfaf5', 0.13); g.beginPath(); g.arc(0, -5.5, 0.85, 0, 7); fs(g, '#fbfaf5', 0.13);
    g.fillStyle = INK; g.beginPath(); g.arc(-0.3, -5.7, 0.1, 0, 7); g.arc(0.3, -5.7, 0.1, 0, 7); g.fill();
    g.beginPath(); g.moveTo(0, -5.5); g.lineTo(0.95, -5.35); g.lineTo(0, -5.25); g.closePath(); fs(g, '#e8772e', 0.06);
    rrect(g, -0.7, -6.7, 1.4, 1.0, 0.2); fs(g, '#4a4f66', 0.1); g.beginPath(); g.moveTo(-1.0, -6.45); g.lineTo(1.0, -6.45); g.lineWidth = 0.14; g.stroke();
    g.beginPath(); g.moveTo(-0.9, -4.55); g.lineTo(0.9, -4.55); g.lineWidth = 0.34; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.22; g.strokeStyle = '#d8342c'; g.stroke();
  } else if (name === 'chalupa') {
    g.beginPath(); g.rect(-9, -6.5, 18, 6.5); fs(g, '#cdb58f', 0.14);
    g.beginPath(); g.moveTo(-3.6, -6.5); g.lineTo(0.8, -13.0); g.lineTo(5.2, -6.5); g.closePath(); fs(g, '#8b6347', 0.14);
    g.strokeStyle = '#4e3322'; g.lineWidth = 0.08; for (let i = -2; i <= 4; i++) { g.beginPath(); g.moveTo(i * 0.7 + 1.0, -6.6); g.lineTo(i * 0.5 + 0.9, -11.8); g.stroke(); }
    const okno = (x, y, w, h) => { rrect(g, x, y, w, h, 0.15); fs(g, '#ffd98a', 0.12); g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.lineWidth = 0.08; g.strokeStyle = INK; g.stroke(); };
    okno(-7.6, -4.8, 1.8, 2.2); okno(-4.8, -4.8, 1.8, 2.2); okno(1.0, -4.8, 1.8, 2.2); okno(4.0, -4.8, 1.8, 2.2); okno(0.3, -9.8, 1.2, 1.5);
    rrect(g, -2.4, -3.7, 2.2, 3.7, 0.1); fs(g, '#8a5a38', 0.12);
    g.beginPath(); g.rect(-7.7, -12.6, 1.8, 3.0); fs(g, '#a98466', 0.12);
    rrect(g, -8.0, -13.1, 2.4, 0.8, 0.3); fs(g, '#fbfaf5', 0.1);
    g.beginPath(); g.moveTo(-10.4, -6.0); g.bezierCurveTo(-8.0, -7.2, -5.4, -9.4, -3.0, -12.2); g.lineTo(0.8, -13.6); g.lineTo(4.0, -13.4); g.bezierCurveTo(6.4, -10.2, 8.6, -8.0, 10.6, -6.1);
    g.bezierCurveTo(10.8, -5.4, 10.2, -5.1, 9.4, -5.3); g.bezierCurveTo(6, -5.6, -6, -5.6, -9.4, -5.2); g.bezierCurveTo(-10.3, -5.1, -10.8, -5.5, -10.4, -6.0); g.closePath();
    fs(g, '#fbfaf5', 0.16);
    g.strokeStyle = '#c4d0e0'; g.lineWidth = 0.12; g.beginPath(); g.moveTo(-8, -6.1); g.quadraticCurveTo(-4, -9, -2, -11.4); g.stroke();
  } else if (name === 'krmelec') {
    g.fillStyle = '#6d4a32'; g.fillRect(-0.25, -4, 0.5, 4);
    rrect(g, -1.4, -5.2, 2.8, 1.6, 0.2); fs(g, '#b9503a', 0.12);
    g.beginPath(); g.moveTo(-2.0, -5.1); g.lineTo(0, -6.4); g.lineTo(2.0, -5.1); g.closePath(); fs(g, '#fbfaf5', 0.12);
  }
  return { img: c, meta: { w: W, h: H, pad } };
}

// ---------- pozadí podle VYTVARNE-VEDENI.md: obloha, slunce, hory s vrženým stínem, mlha, vzdálený les; oblaka zvlášť ----------
export const PAL_DEN = { top: '#2f7fe0', mid: '#58a6f0', hor: '#bfe3fb', hory: ['#a9cdf2', '#8bb8ea', '#6ea2e0'], cap: '#eef6ff', slunce: true, sA: '#d7e8fa', sB: '#cadff6', sC: '#b9d4f2', nebe: 'den' };
const DEN_H = ['#a9cdf2', '#8bb8ea', '#6ea2e0'];
// paleta podle úrovně (VYTVARNE-VEDENI.md oddíl 4); hmota = barva pevného jádra (strom, skála, kámen)
export const PALY = [
  null,
  { top: '#2f7fe0', hor: '#bfe3fb', sx: 24, sy: 24, ms: 7, ma: 1.0, mn: 4 },
  { top: '#2a78dc', hor: '#c8e8fc', sx: 132, sy: 26, ms: 12, ma: 1.35, mn: 3 },
  { top: '#2c6fd2', hor: '#d2ecff', sx: 70, sy: 37, ms: 31, ma: 1.15, mn: 5, ring: 1.2 },
  { top: '#3a8ee6', hor: '#d8f1ff', mat: '#9fd0ee', led: '#a8e0f5', sx: 118, sy: 30, ms: 5, ma: 0.7, mn: 6 },
  { top: '#3b86dc', hor: '#ffe9c2', les: 1, hustyLes: 1, sx: 96, sy: 45, ms: 19, ma: 0.8, mn: 7, ring: 1.35 },
  { top: '#2468d0', hor: '#bfe0fa', mat: '#7f93b8', sx: 142, sy: 21, ms: 44, ma: 1.5, mn: 5 },
  { top: '#3a4fb0', hor: '#ffb37a', slunce: false, hvezdy: 14, hory: ['#8a82c8', '#6c6fb8', '#5560a8'], mat: '#b99a78', nebe: 'vecer', sA: '#ead9ee', sB: '#cdb6dd', sC: '#b49bcc' },
  { top: '#4f97e6', hor: '#e4f3ff', sx: 30, sy: 27, ms: 63, ma: 0.6, mn: 4, pevnost: 1 },
  { top: '#0f1f5c', hor: '#2c4fa8', slunce: false, mesic: true, hvezdy: 60, polarni: true, hory: ['#3a54a8', '#2d4590', '#22367a'], cap: '#c4d2f5', sA: '#eef2ff', sB: '#c4d2f5', sC: '#93a8e6', nebe: 'noc', hreben: 1 },
  { top: '#14246a', hor: '#3a56b8', slunce: false, hvezdy: 50, zare: true, hory: ['#2d4590', '#243a80', '#1c2f6c'], cap: '#c4d2f5', sA: '#eef2ff', sB: '#c4d2f5', sC: '#93a8e6', mat: '#1f7f55', nebe: 'noc' },
].map((q) => q && Object.assign({}, PAL_DEN, { hory: DEN_H }, q, { nebe: q.nebe || 'den' }, { mid: undefined }));
function mixHex(a, b, k) { const A = hexRGB(a), B = hexRGB(b); return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',') + ')'; }
export function palUroven(n) { const q = PALY[n] || PALY[2]; return Object.assign({}, q, { mid: q.mid || mixHex(q.top, q.hor, 0.45) }); }


// ---------- malované smrky a pevnost do pozadí (statická cache; Y(u) = svět, S = px na jednotku) ----------
// jedna řada smrčků: patra trojúhelníků, sníh na špičkách; fill = barva, vrch = sníh, ink = tenký obrys (null = bez)
function smrkRada(g, S, Y, o) {
  const r = rnd(o.seed || 3);
  g.lineJoin = 'round';
  for (let x = o.x0; x < o.x1; x += o.gap * (0.7 + r() * 0.6)) {
    const h = o.hmin + r() * (o.hmax - o.hmin), w = h * (0.34 + r() * 0.08), base = o.base + (r() - 0.5) * (o.kolis || 0), tiers = 4;
    const col = r() < 0.5 ? o.fill : o.fill2 || o.fill, X = x * S;
    g.fillStyle = '#5a3d2a'; g.fillRect(X - w * 0.07 * S, Y(base + h * 0.12), w * 0.14 * S, h * 0.14 * S);
    for (let i = 0; i < tiers; i++) {
      const by = base + h * (0.08 + 0.21 * i), tw = w * (1 - 0.2 * i) * 0.5 + w * 0.06, th = h * (i === tiers - 1 ? 0.36 : 0.34);
      g.beginPath(); g.moveTo(X - tw * S, Y(by)); g.lineTo(X, Y(by + th)); g.lineTo(X + tw * S, Y(by));
      g.quadraticCurveTo(X + tw * 0.4 * S, Y(by - h * 0.03), X, Y(by - h * 0.015)); g.quadraticCurveTo(X - tw * 0.4 * S, Y(by - h * 0.03), X - tw * S, Y(by)); g.closePath();
      g.fillStyle = col; g.fill();
      if (o.ink) { g.lineWidth = Math.max(1, o.ink * S); g.strokeStyle = o.inkCol || INK; g.stroke(); }
      // sníh na horní polovině patra (nepravidelná čepička)
      g.beginPath(); g.moveTo(X, Y(by + th)); g.lineTo(X + tw * 0.62 * S, Y(by + th * 0.34)); g.quadraticCurveTo(X + tw * 0.2 * S, Y(by + th * 0.5), X, Y(by + th * 0.4)); g.quadraticCurveTo(X - tw * 0.3 * S, Y(by + th * 0.55), X - tw * 0.62 * S, Y(by + th * 0.34)); g.closePath();
      g.fillStyle = o.vrch; g.fill();
    }
  }
}

// sněhová pevnost: zeď z bloků se cimbuřím, tři věže, brána, praporky. Hrany a spáry jsou malované, ne obrázek.
function pevnostKresba(g, S, Y, T) {
  const top = T.wallTop || 36, INKc = INK, face = '#e8f1fb', side = '#c7daef', spara = '#a9c4e4';
  const blokRada = (x0, x1, yb, yt, bw, bh, off) => { // spáry mezi bloky (přes hotovou plochu, ořez řeší volající)
    g.strokeStyle = spara; g.lineWidth = Math.max(1, 0.11 * S); g.beginPath();
    let row = 0;
    for (let y = yb; y < yt; y += bh, row++) {
      g.moveTo(x0 * S, Y(y)); g.lineTo(x1 * S, Y(y));
      for (let x = x0 + ((row + (off || 0)) % 2) * bw * 0.5; x < x1; x += bw) { g.moveTo(x * S, Y(y)); g.lineTo(x * S, Y(Math.min(yt, y + bh))); }
    }
    g.stroke();
  };
  const cimburi = (x0, x1, y, mw, mg, mh, over) => { // jednotlivé zuby cimbuří (každý s čepičkou sněhu)
    const n = Math.max(2, Math.round((x1 - x0 + mg) / (mw + mg))), w = ((x1 - x0) - (n - 1) * mg) / n;
    for (let i = 0; i < n; i++) {
      const xa = x0 + i * (w + mg), xb = xa + w;
      g.beginPath(); g.rect(xa * S, Y(y + mh), (xb - xa) * S, mh * S + 1); g.fillStyle = face; g.fill();
      g.beginPath(); g.moveTo(xa * S, Y(y)); g.lineTo(xa * S, Y(y + mh)); g.lineTo(xb * S, Y(y + mh)); g.lineTo(xb * S, Y(y)); g.lineWidth = Math.max(1.2, 0.2 * S); g.strokeStyle = INKc; g.stroke();
      g.beginPath(); g.moveTo((xa - 0.25) * S, Y(y + mh - 0.5)); g.quadraticCurveTo((xa + w * 0.5) * S, Y(y + mh + 1.1), (xb + 0.25) * S, Y(y + mh - 0.5)); g.lineTo((xb + 0.25) * S, Y(y + mh - 0.1)); g.lineTo((xa - 0.25) * S, Y(y + mh - 0.1)); g.closePath(); g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = Math.max(1, 0.12 * S); g.stroke();
    }
  };
  // zeď
  const wb = 6, wt = top;
  g.save();
  g.fillStyle = face; g.fillRect(-2 * S, Y(wt), 164 * S, (wt - wb) * S);
  g.beginPath(); g.rect(-2 * S, Y(wt), 164 * S, (wt - wb) * S); g.clip();
  blokRada(-2, 162, wb, wt, 6.2, 3.3, 0);
  const sg = g.createLinearGradient(0, Y(wt), 0, Y(wb)); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(1, 'rgba(60,90,150,0.28)'); g.fillStyle = sg; g.fillRect(-2 * S, Y(wt), 164 * S, (wt - wb) * S);
  g.restore();
  g.strokeStyle = INKc; g.lineWidth = Math.max(1.4, 0.24 * S); g.beginPath(); g.moveTo(-2 * S, Y(wt)); g.lineTo(162 * S, Y(wt)); g.stroke();
  cimburi(-2, 162, wt, 3.4, 2.4, 2.8);
  // věže
  const veze = [[24, 15, 11], [80, 22, 17], [136, 15, 11]];
  for (const v of veze) {
    const cx = v[0], hw = v[1] / 2, vt = wt + v[2], wbase = wb;
    g.save(); g.beginPath(); g.rect((cx - hw) * S, Y(vt), 2 * hw * S, (vt - wbase) * S); g.clip();
    g.fillStyle = face; g.fillRect((cx - hw) * S, Y(vt), 2 * hw * S, (vt - wbase) * S);
    blokRada(cx - hw, cx + hw, wbase, vt, 5.4, 3.1, 1);
    g.fillStyle = side; g.fillRect((cx + hw * 0.34) * S, Y(vt), hw * 0.66 * S, (vt - wbase) * S); // stínová pravá třetina
    blokRada(cx + hw * 0.34, cx + hw, wbase, vt, 5.4, 3.1, 1);
    const g2 = g.createLinearGradient(0, Y(vt), 0, Y(wbase)); g2.addColorStop(0, 'rgba(255,255,255,0)'); g2.addColorStop(1, 'rgba(60,90,150,0.25)'); g.fillStyle = g2; g.fillRect((cx - hw) * S, Y(vt), 2 * hw * S, (vt - wbase) * S);
    g.restore();
    g.strokeStyle = INKc; g.lineWidth = Math.max(1.4, 0.24 * S); g.beginPath(); g.moveTo((cx - hw) * S, Y(wbase)); g.lineTo((cx - hw) * S, Y(vt)); g.moveTo((cx + hw) * S, Y(wbase)); g.lineTo((cx + hw) * S, Y(vt)); g.stroke();
    // převis nad cimbuřím (širší pás) a zuby
    g.beginPath(); g.rect((cx - hw - 1.1) * S, Y(vt + 1.3), (2 * hw + 2.2) * S, 1.5 * S); g.fillStyle = face; g.fill(); g.lineWidth = Math.max(1.2, 0.2 * S); g.strokeStyle = INKc; g.stroke();
    cimburi(cx - hw - 1.1, cx + hw + 1.1, vt + 1.3, 3.2, 2.0, 2.8);
    // střílny a okno
    g.fillStyle = '#2d4a82';
    for (let k = 0; k < 2; k++) { const yy = wt + 2 + k * (v[2] * 0.36); if (yy + 3.6 < vt - 1) { g.beginPath(); g.rect((cx - 0.55) * S, Y(yy + 3.6), 1.1 * S, 3.6 * S); g.fill(); g.lineWidth = Math.max(1, 0.1 * S); g.strokeStyle = INKc; g.stroke(); } }
    // praporek
    const fy = vt + 4.1;
    g.beginPath(); g.moveTo(cx * S, Y(fy)); g.lineTo(cx * S, Y(fy + 7)); g.lineWidth = Math.max(1.2, 0.2 * S); g.strokeStyle = INKc; g.stroke();
    g.beginPath(); g.moveTo(cx * S, Y(fy + 7)); g.lineTo((cx + 4.6) * S, Y(fy + 5.7)); g.lineTo(cx * S, Y(fy + 4.2)); g.closePath(); g.fillStyle = '#e0352b'; g.fill(); g.lineWidth = Math.max(1, 0.14 * S); g.stroke();
  }
  // brána v prostřední věži: oblouk, mříž
  { const cx = 80, gw = 3.8, gt = wt - 1;
    g.beginPath(); g.moveTo((cx - gw) * S, Y(wb)); g.lineTo((cx - gw) * S, Y(gt - gw)); g.arc(cx * S, Y(gt - gw), gw * S, Math.PI, 0); g.lineTo((cx + gw) * S, Y(wb)); g.closePath();
    g.fillStyle = '#2d4a82'; g.fill(); g.lineWidth = Math.max(1.4, 0.22 * S); g.strokeStyle = INKc; g.stroke();
    g.strokeStyle = '#7f9bd0'; g.lineWidth = Math.max(1, 0.14 * S); g.beginPath();
    for (let x = cx - gw + 1.2; x < cx + gw - 0.5; x += 1.5) { g.moveTo(x * S, Y(wb)); g.lineTo(x * S, Y(gt - gw + 0.3)); }
    for (let y = wb + 2; y < gt - gw + 0.5; y += 2.2) { g.moveTo((cx - gw) * S, Y(y)); g.lineTo((cx + gw) * S, Y(y)); }
    g.stroke(); }
}

export function fbPozadi(W, H, pal, T) {
  pal = pal || PAL_DEN; if (!pal.mid) pal = Object.assign({}, pal, { mid: mixHex(pal.top, pal.hor, 0.45) });
  const S = W / 160, c = mkCanvas(W, H), g = c.getContext('2d'), r = rnd(7), rm = rnd(pal.ms || 7), MA = pal.ma || 1, MN = pal.mn || 0;
  T = T || { k: 1, lift: 0 };
  const Y = (u) => H - (T.lift + u * T.k) * S; // věci na terénu jedou se zvednutým světem
  const Ys = (u) => H - u * S; // obloha drží pozici na obrazovce
  const pk = !!T.prekryv; // jen průhledná vrstva hřebenů/lesa/hvězd přes hotový obrázek oblohy
  if (!pk) {
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, pal.top); sky.addColorStop(0.55, pal.mid); sky.addColorStop(1, pal.hor);
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  if (pal.zare) { // teplá měkká záře za stromkem (jedna radiální), malý měsíc stranou
    const cy = Y(40), R = 44 * S * T.k, gr = g.createRadialGradient(80 * S, cy, R * 0.1, 80 * S, cy, R);
    gr.addColorStop(0, 'rgba(255,200,110,0.34)'); gr.addColorStop(0.55, 'rgba(255,200,110,0.14)'); gr.addColorStop(1, 'rgba(255,200,110,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
  if (pal.polarni) { // polární záře: dva překrývající se pásy
    [['rgba(111,240,200,0.35)', 0], ['rgba(181,140,255,0.35)', 1]].forEach((q) => {
      g.beginPath(); g.moveTo(-5 * S, Ys(70 - q[1] * 6));
      for (let x = 0; x <= 165; x += 8) g.lineTo(x * S, Ys(70 - q[1] * 8 + Math.sin(x * 0.07 + q[1] * 2) * 7));
      for (let x = 165; x >= 0; x -= 8) g.lineTo(x * S, Ys(58 - q[1] * 8 + Math.sin(x * 0.05 + q[1]) * 6));
      g.closePath(); g.fillStyle = q[0]; g.fill();
    });
  }
  if (pal.hvezdy) {
    g.fillStyle = '#ffffff';
    for (let i = 0; i < pal.hvezdy; i++) { const x = r() * 160, y = 30 + r() * 58, k = (0.12 + r() * 0.22) * S; g.beginPath(); g.moveTo(x * S - k, Ys(y)); g.lineTo(x * S, Ys(y) - k * 0.3); g.lineTo(x * S + k, Ys(y)); g.lineTo(x * S, Ys(y) + k * 0.3); g.moveTo(x * S, Ys(y) - k); g.lineTo(x * S + k * 0.3, Ys(y)); g.lineTo(x * S, Ys(y) + k); g.lineTo(x * S - k * 0.3, Ys(y)); g.fill(); }
  }
  if (pal.zare) { // měsíc stranou: malý disk s plochými krátery
    const mx = 139 * S, my = Ys(70);
    g.beginPath(); g.arc(mx, my, 5.6 * S, 0, 7); g.fillStyle = 'rgba(255,246,208,0.16)'; g.fill();
    g.beginPath(); g.arc(mx, my, 3.9 * S, 0, 7); g.fillStyle = '#fff6d0'; g.fill();
    g.fillStyle = 'rgba(190,170,120,0.35)'; [[-1.1, -0.8, 0.9], [1.0, 0.5, 0.7], [-0.2, 1.6, 0.5]].forEach((q) => { g.beginPath(); g.arc(mx + q[0] * S, my + q[1] * S, q[2] * S, 0, 7); g.fill(); });
  }
  if (pal.mesic) { g.beginPath(); g.arc(128 * S, Ys(76), 4.2 * S, 0, 7); g.fillStyle = '#fff6d0'; g.fill(); g.beginPath(); g.arc(129.6 * S, Ys(76.8), 3.6 * S, 0, 7); g.fillStyle = pal.top; g.globalAlpha = 0; g.fill(); g.globalAlpha = 1; }
  if (pal.slunce) {
    const sx = (pal.sx || 22) * S, sy = (pal.sy || 14) * S, rg = pal.ring || 1;
    g.beginPath(); g.arc(sx, sy, 7 * rg * S, 0, 7); g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(255,214,110,0.30)'; g.fill(); g.restore();
    g.beginPath(); g.arc(sx, sy, 5 * S, 0, 7); g.fillStyle = '#ffe27a'; g.fill();
  }
  if (pal.nebe === 'den') { // záře u obzoru v barvě obzoru (u lesa teplá)
    const hg = g.createLinearGradient(0, Y(62), 0, Y(14)), hc = hexRGB(pal.hor).join(',');
    hg.addColorStop(0, 'rgba(' + hc + ',0)'); hg.addColorStop(1, 'rgba(' + hc + ',' + (pal.les ? 0.95 : 0.6) + ')');
    g.fillStyle = hg; g.fillRect(0, Y(62), W, Y(14) - Y(62));
  }
  }
  if (pk && pal.hvezdy) { // víc hvězd nad hřebenem (kříže různé velikosti, pár větších)
    g.fillStyle = '#ffffff'; const rs = rnd(99);
    for (let i = 0; i < 46; i++) { const x = rs() * 160, y = 36 + rs() * 52, k = (0.1 + rs() * 0.3 + (i % 9 === 0 ? 0.35 : 0)) * S; g.globalAlpha = 0.55 + rs() * 0.45; g.beginPath(); g.moveTo(x * S - k, Ys(y)); g.lineTo(x * S, Ys(y) - k * 0.3); g.lineTo(x * S + k, Ys(y)); g.lineTo(x * S, Ys(y) + k * 0.3); g.moveTo(x * S, Ys(y) - k); g.lineTo(x * S + k * 0.3, Ys(y)); g.lineTo(x * S, Ys(y) + k); g.lineTo(x * S - k * 0.3, Ys(y)); g.fill(); }
    g.globalAlpha = 1;
  }
  g.lineJoin = 'round';
  const hory = (base, amp, n, fill, cap) => {
    const pts = []; let x = -10; if (MN) { n = Math.max(2, n + MN - 5); amp *= MA * 0.72; }
    while (x < 175) { const w = (160 / n) * (0.7 + rm() * 0.6); pts.push([x, base]); pts.push([x + w * (0.4 + rm() * 0.2), base + amp * (0.55 + rm() * 0.45)]); x += w; }
    pts.push([x, base]);
    const poly = () => { g.beginPath(); g.moveTo(-10 * S, H); for (const q of pts) g.lineTo(q[0] * S, Y(q[1])); g.lineTo(W + 10 * S, H); g.closePath(); };
    g.save(); g.translate(0.2 * S, 0.3 * S); poly(); g.fillStyle = 'rgba(34,48,90,0.10)'; g.fill(); g.restore();
    poly(); g.fillStyle = fill; g.fill();
    for (let i = 1; i < pts.length - 1; i += 2) {
      const a = pts[i - 1], t = pts[i], b = pts[i + 1], k = 0.3;
      const L = [t[0] + (a[0] - t[0]) * k, t[1] + (a[1] - t[1]) * k], R = [t[0] + (b[0] - t[0]) * k, t[1] + (b[1] - t[1]) * k];
      g.beginPath(); g.moveTo(t[0] * S, Y(t[1])); g.lineTo(L[0] * S, Y(L[1])); g.lineTo((L[0] + (R[0] - L[0]) * 0.3) * S, Y(L[1] + 1.4)); g.lineTo((L[0] + (R[0] - L[0]) * 0.52) * S, Y(L[1] - 0.6)); g.lineTo((L[0] + (R[0] - L[0]) * 0.75) * S, Y(R[1] + 1.2)); g.lineTo(R[0] * S, Y(R[1])); g.closePath(); g.fillStyle = cap; g.fill();
    }
  };
  hory(26, 30, 4, pal.hory[0], pal.cap); hory(19, 21, 6, pal.hory[1], pal.cap); if (pal.nebe !== 'den') hory(13, 13, 8, pal.hory[2], pal.cap);
  if (pal.pevnost) pevnostKresba(g, S, Y, T);
  if (pal.hustyLes) { // Smrkový les: tři husté řady malovaných smrků (vzdálená namodralá, střední, blízká tmavá s obrysem)
    smrkRada(g, S, Y, { x0: -4, x1: 166, gap: 2.2, base: 27, kolis: 1.5, hmin: 8, hmax: 12, fill: '#6fa6a2', fill2: '#5f9a98', vrch: '#eef6ff', seed: 11 });
    smrkRada(g, S, Y, { x0: -3, x1: 166, gap: 2.9, base: 20, kolis: 2, hmin: 11, hmax: 16, fill: '#3b8a66', fill2: '#2f7a58', vrch: '#ffffff', seed: 12, ink: 0.06, inkCol: 'rgba(34,48,90,0.55)' });
    smrkRada(g, S, Y, { x0: -5, x1: 168, gap: 3.6, base: 13, kolis: 2, hmin: 14, hmax: 20, fill: '#27704e', fill2: '#1f6244', vrch: '#ffffff', seed: 13, ink: 0.1 });
  } else if (pal.nebe !== 'den') { // noční úrovně: řada zasněžených smrčků na obzoru
    smrkRada(g, S, Y, { x0: -4, x1: 166, gap: 2.4, base: 12, kolis: 1.5, hmin: 7, hmax: 11, fill: pal.hreben ? '#22507a' : '#1f6b4a', fill2: pal.hreben ? '#2a5d8c' : '#27704e', vrch: pal.hreben ? '#cfdcff' : '#e8f0ff', seed: 21 });
  }
  const ml = g.createLinearGradient(0, Y(12), 0, H); ml.addColorStop(0, 'rgba(255,255,255,0)'); ml.addColorStop(1, 'rgba(255,255,255,' + (pal.nebe === 'den' ? 0.55 : 0.18) + ')');
  g.fillStyle = ml; g.fillRect(0, Y(12), W, 12 * S);
  return c;
}
// vrstva oblaků (širší než obraz, přelévá se): bílé tři laloky, spodek #dcebfa, stín na pozadí
export function fbOblaky(W, H) {
  const S = W / 160, w = Math.round(W * 1.25), c = mkCanvas(w, H), g = c.getContext('2d');
  const mrak = (x, y, k, fill) => { g.beginPath(); g.arc(x * S, y * S, 3 * k * S, 0, 7); g.arc((x + 3.6 * k) * S, (y - 1.4 * k) * S, 3.9 * k * S, 0, 7); g.arc((x + 8 * k) * S, y * S, 3.2 * k * S, 0, 7); g.rect((x - 0.4 * k) * S, y * S, 8.8 * k * S, 3 * k * S * 0 + 0.001); g.fillStyle = fill; g.fill(); };
  [[40, 22, 1.3], [92, 14, 0.9], [150, 26, 1.1], [182, 12, 0.8]].forEach((m) => {
    g.save(); g.translate(0.2 * S, 0.3 * S); mrak(m[0], m[1], m[2], 'rgba(34,48,90,0.10)'); g.restore();
    mrak(m[0], m[1] + 0.7 * m[2], m[2], '#dcebfa'); mrak(m[0], m[1], m[2], '#ffffff');
  });
  return c;
}

// Ježíšek: záložní atlas 4×2 políčka (let ×4, nabízí, pustí, mává, odlétá). Skutečný obrázek public/spr/jezisek.png má stejné rozložení.
export function fbJezisek() {
  const C = 160, c = mkCanvas(C * 4, C * 2), g = c.getContext('2d');
  g.lineJoin = 'round'; g.lineCap = 'round';
  const st = (w) => { g.lineWidth = w; g.strokeStyle = INK; g.stroke(); };
  const box = (x, y, s, rot) => {
    g.save(); g.translate(x, y); g.rotate(rot || 0);
    g.beginPath(); g.rect(-s / 2, -s / 2, s, s); g.fillStyle = '#d8453c'; g.fill(); st(2.2);
    g.fillStyle = '#f6d36a'; g.fillRect(-s * 0.09, -s / 2, s * 0.18, s); g.fillRect(-s / 2, -s * 0.09, s, s * 0.18);
    g.beginPath(); g.ellipse(-s * 0.2, -s * 0.62, s * 0.2, s * 0.12, -0.5, 0, 7); g.ellipse(s * 0.2, -s * 0.62, s * 0.2, s * 0.12, 0.5, 0, 7); g.fillStyle = '#f6d36a'; g.fill(); st(1.6);
    g.restore();
  };
  const cell = (i) => {
    const col = i % 4, row = (i / 4) | 0;
    g.save(); g.translate(col * C + C / 2, row * C + C * 0.52);
    const flap = i < 4 ? [-0.5, -0.1, 0.35, -0.1][i] : i === 7 ? -0.6 : 0, hasBox = i < 5, bob = i < 4 ? Math.sin(i * 1.57) * 2 : 0;
    g.translate(0, bob);
    // křídla (za tělem)
    for (const sg of [-1, 1]) {
      g.save(); g.translate(sg * 6, -8); g.rotate(sg * (-0.5 + flap)); g.beginPath(); g.ellipse(sg * 20, -12, 26, 11, sg * -0.5, 0, 7); g.fillStyle = '#ffffff'; g.fill(); st(2.4);
      g.beginPath(); g.moveTo(sg * 8, -10); g.quadraticCurveTo(sg * 24, -14, sg * 36, -22); g.strokeStyle = '#b7d4f0'; g.lineWidth = 1.6; g.stroke(); g.restore();
    }
    // sukénka
    g.beginPath(); g.moveTo(-11, -6); g.quadraticCurveTo(-20, 22, -15, 34); g.quadraticCurveTo(0, 40, 15, 34); g.quadraticCurveTo(20, 22, 11, -6); g.closePath(); g.fillStyle = '#fffdf4'; g.fill(); st(2.6);
    g.beginPath(); g.moveTo(-11, 4); g.quadraticCurveTo(0, 9, 11, 4); g.strokeStyle = '#f2c14e'; g.lineWidth = 3.2; g.stroke();
    // nožičky
    g.fillStyle = '#f4d3b0'; for (const sx of [-6, 6]) { g.beginPath(); g.ellipse(sx, 38, 4.5, 3.2, 0, 0, 7); g.fill(); st(1.8); }
    // ruce
    const ruka = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.strokeStyle = INK; g.lineWidth = 7.6; g.stroke(); g.strokeStyle = '#fffdf4'; g.lineWidth = 4.4; g.stroke(); g.beginPath(); g.arc(x1, y1, 3.6, 0, 7); g.fillStyle = '#f4d3b0'; g.fill(); st(1.6); };
    if (i === 6) { ruka(-10, 0, -22, 14); ruka(10, -2, 24, -26); }       // mává
    else if (i === 5) { ruka(-10, 0, -20, 18); ruka(10, 0, 20, 18); }     // pustil
    else if (i === 7) { ruka(-10, 0, -16, 10); ruka(10, 0, 16, 10); }
    else { ruka(-10, 0, 8, 16); ruka(10, 0, 20, 14); }
    if (hasBox) box(i === 4 ? 24 : 16, i === 4 ? 12 : 20, i === 4 ? 24 : 20, i === 4 ? 0.1 : 0);
    // hlava, zlaté kudrlinky, svatozář
    g.beginPath(); g.ellipse(0, -30, 18, 9, 0, 0, 7); g.fillStyle = 'rgba(255,215,90,0.0)'; g.fill();
    g.beginPath(); g.arc(0, -26, 17, 0, 7); g.fillStyle = '#f9dfc0'; g.fill(); st(2.6);
    g.fillStyle = '#f0b93a';
    for (const [x, y, r] of [[-15, -32, 7], [-11, -41, 7.5], [-2, -45, 8], [9, -42, 7.5], [16, -33, 7], [-17, -22, 5.5], [17, -22, 5.5]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); st(2); }
    g.beginPath(); g.arc(0, -26, 14.5, Math.PI * 1.12, Math.PI * 1.88); g.fillStyle = '#f0b93a'; g.fill();
    if (i !== 7) {
      g.fillStyle = INK; g.beginPath(); g.arc(-6, -24, 2.1, 0, 7); g.arc(6, -24, 2.1, 0, 7); g.fill();
      g.beginPath(); g.arc(0, -19, 4, 0.2, Math.PI - 0.2); g.lineWidth = 1.8; g.strokeStyle = INK; g.stroke();
      g.fillStyle = 'rgba(240,120,110,0.55)'; g.beginPath(); g.arc(-11, -20, 3.2, 0, 7); g.arc(11, -20, 3.2, 0, 7); g.fill();
    }
    g.beginPath(); g.ellipse(0, -56, 13, 4.2, 0, 0, 7); g.lineWidth = 3.6; g.strokeStyle = INK; g.stroke(); g.lineWidth = 2; g.strokeStyle = '#ffd54a'; g.stroke();
    g.restore();
  };
  for (let i = 0; i < 8; i++) cell(i);
  return { img: c, meta: { fw: C, fh: C, cols: 4, rows: 2, kotva: [0.5, 0.52], vyska: 0.62 } };
}
