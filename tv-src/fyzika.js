// Šišková bitva – čistá fyzika (bez three.js): terén, krátery, laviny, balistika, chování šišek.
export const W = 160;
export const N = 481;
export const DX = W / (N - 1);
export const G = 30;
export const MIN_Y = 3;
export const MAX_SLOPE = Math.tan((62 * Math.PI) / 180); // výška na jednotku šířky
export const STEP = 1 / 120;
export const BODY_R = 2.4; // poloměr zásahu těla (zvířátko je ~7 jednotek vysoké)
export const BODY_CY = 3.0; // výška středu těla nad nohama
export const SLING_Y = 3.7; // výška praku nad nohama
export const SLING_X = 1.3; // posun praku ve směru střelby

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Terén: jedna velká hora s hlavním vrcholem (do y ~ 66), schodovité rovné plošiny pro veverky po obou stranách,
// nízký zvlněný sníh na okrajích. Vrací pole výšek; `h.pl` = plošiny [{x, y, w}] (jedna na hráče).
function ease(t) { // plynulý náběh a doběh, uprostřed stálý sklon (lichoběžník sklonu)
  if (t <= 0) return 0; if (t >= 1) return 1;
  const a = 0.2, v = 1 / (1 - a);
  if (t < a) return (v * t * t) / (2 * a);
  if (t > 1 - a) { const u = 1 - t; return 1 - (v * u * u) / (2 * a); }
  return (v * a) / 2 + v * (t - a);
}
export function genTerrain(seed, n = 8) {
  const r = mulberry32(seed | 0);
  n = Math.max(2, Math.min(8, n | 0));
  const nl = r() < 0.5 ? Math.ceil(n / 2) : Math.floor(n / 2), nr = n - nl;
  const pw = n >= 7 ? 9.5 : n >= 5 ? 11 : 13;
  const H = 60 + r() * 6;
  const hmax = Math.max(30, H * (n >= 7 ? 0.55 : 0.6));
  const bPk = (H - hmax) / 1.5;
  const stepW = (m) => m * (pw + 0.72 * ((hmax - 13) / Math.max(1, m)) + 0.5);
  let lo = Math.max(0.35 * W, stepW(nl) + bPk + 3), hi = Math.min(0.65 * W, W - stepW(nr) - bPk - 3);
  if (lo > hi) lo = hi = (lo + hi) / 2;
  const px = lo + r() * (hi - lo);
  const s2 = r() < 0.5 ? -1 : 1;
  const freeS2 = s2 < 0 ? px - bPk - stepW(nl) - 3 : W - px - bPk - stepW(nr) - 3;
  const p2 = n <= 5 && freeS2 > 24 ? { dir: s2, y: hmax + 5 + r() * 8, half: 9 } : null;
  const pl = [], nodes = [];
  const side = (dir, m) => {
    const inner = bPk + (p2 && p2.dir === dir ? 2 * p2.half + 2 : 0);
    const x0 = px + dir * inner, edge = dir < 0 ? 3 : W - 3;
    const avail = Math.abs(x0 - edge), dy = (hmax - 13) / Math.max(1, m);
    const run = Math.max(0.62 * dy, Math.min(0.72 * dy + 0.5, (avail - m * pw) / Math.max(1, m)));
    const gap = Math.max(0, (avail - m * pw - m * run) / Math.max(1, m));
    const out = []; let x = x0;
    for (let i = 0; i < m; i++) {
      const y = 13 + (m - i) * dy - dy * 0.3 + (r() - 0.5) * Math.min(2.4, dy * 0.3) + (i === m - 1 ? r() * 3 : 0);
      const xs = dir < 0 ? x - pw : x;
      out.push({ x0: xs, x1: xs + pw, y });
      x += dir * (pw + run + gap * 0.5);
    }
    return out;
  };
  const Ls = side(-1, nl).reverse(), Rs = side(1, nr);
  Ls.concat(Rs).forEach((p) => pl.push({ x: (p.x0 + p.x1) / 2, y: p.y, w: pw }));
  const plat = (p) => ({ x0: p.x0, x1: p.x1, y: p.y, pk: 0 });
  Ls.forEach((p) => nodes.push(plat(p)));
  const apex = (x, y) => ({ x0: x, x1: x, y, pk: 1 });
  const saddle = (x, y) => ({ x0: x - 0.5, x1: x + 0.5, y, pk: 0 });
  if (p2 && p2.dir < 0) { const xa = px - bPk - p2.half; nodes.push(apex(xa, p2.y), saddle(xa + p2.half + 1, hmax + 1)); }
  nodes.push(apex(px, H));
  if (p2 && p2.dir > 0) { const xa = px + bPk + p2.half; nodes.push(saddle(xa - p2.half - 1, hmax + 1), apex(xa, p2.y)); }
  Rs.forEach((p) => nodes.push(plat(p)));
  nodes.unshift({ x0: -2, x1: 1, y: 12 + r() * 4, pk: 0 });
  nodes.push({ x0: W - 1, x1: W + 2, y: 12 + r() * 4, pk: 0 });
  const h = new Float32Array(N);
  const first = nodes[0], last = nodes[nodes.length - 1];
  const f1 = r() * 6.28, f2 = r() * 6.28;
  for (let i = 0; i < N; i++) {
    const x = i * DX;
    let y;
    if (x < first.x0) y = first.y + Math.sin(x * 0.4 + f1) * 0.9 * (1 - x / Math.max(1, first.x0));
    else if (x > last.x1) y = last.y + Math.sin(x * 0.35 + f2) * 0.9 * ((x - last.x1) / Math.max(1, W - last.x1));
    else {
      let k = 0; while (k < nodes.length - 1 && nodes[k + 1].x0 <= x) k++;
      const a = nodes[k], b = nodes[k + 1];
      if (x <= a.x1 || !b) y = a.y;
      else {
        const t = (x - a.x1) / Math.max(1e-6, b.x0 - a.x1);
        if (b.pk && !a.pk) y = a.y + (b.y - a.y) * Math.pow(t, 1.15);
        else if (a.pk && !b.pk) y = b.y + (a.y - b.y) * Math.pow(1 - t, 1.15);
        else y = a.y + (b.y - a.y) * ease(t);
      }
    }
    h[i] = Math.max(MIN_Y + 4, y);
  }
  relax(h, MAX_SLOPE, 600);
  for (const p of pl) p.y = heightAt(h, p.x);
  h.pl = pl;
  return h;
}

export function heightAt(h, x) {
  let f = x / DX;
  if (f <= 0) return h[0];
  if (f >= N - 1) return h[N - 1];
  const i = f | 0; f -= i;
  return h[i] * (1 - f) + h[i + 1] * f;
}

export function slopeAt(h, x) {
  let i = Math.round(x / DX);
  if (i < 1) i = 1; if (i > N - 2) i = N - 2;
  return (h[i + 1] - h[i - 1]) / (2 * DX);
}

// Kráter: kulaté vykousnutí se středem v místě výbuchu; malá část sněhu se vytlačí do nízkého valu.
export function crater(h, cx, r, cy, rimShare = 0.12) {
  if (cy === undefined || cy === null) cy = heightAt(h, cx);
  // střed nejvýš na povrchu a nejvýš kousek pod ním, aby se vždy ukrojil pořádný kus
  const hc = heightAt(h, cx); cy = Math.max(hc - r * 0.35, Math.min(hc + r * 0.25, cy));
  const c0 = Math.max(0, Math.floor((cx - r) / DX)), c1 = Math.min(N - 1, Math.ceil((cx + r) / DX));
  let removed = 0;
  for (let i = c0; i <= c1; i++) {
    const d = Math.abs(i * DX - cx);
    if (d >= r) continue;
    const dno = cy - Math.sqrt(r * r - d * d);
    const nh = Math.max(MIN_Y, Math.min(h[i], dno));
    removed += (h[i] - nh) * DX;
    h[i] = nh;
  }
  // val
  const rw = r * 0.6;
  const e0 = Math.max(0, Math.floor((cx - r - rw) / DX)), e1 = Math.min(N - 1, Math.ceil((cx + r + rw) / DX));
  let shape = 0;
  for (let i = e0; i <= e1; i++) {
    const d = Math.abs(i * DX - cx);
    if (d < r || d >= r + rw) continue;
    { const q = Math.sin((Math.PI * (d - r)) / rw); shape += q * q * DX; }
  }
  let added = 0;
  if (shape > 0) {
    const k = (removed * rimShare) / shape;
    for (let i = e0; i <= e1; i++) {
      const d = Math.abs(i * DX - cx);
      if (d < r || d >= r + rw) continue;
      const q = Math.sin((Math.PI * (d - r)) / rw); const add = q * q * k;
      h[i] += add;
      added += add * DX;
    }
  }
  return { removed, added };
}

export function mound(h, cx, r, height) {
  const c0 = Math.max(0, Math.floor((cx - r) / DX)), c1 = Math.min(N - 1, Math.ceil((cx + r) / DX));
  let added = 0;
  for (let i = c0; i <= c1; i++) {
    const d = Math.abs(i * DX - cx);
    if (d >= r) continue;
    const a = height * 0.5 * (1 + Math.cos((Math.PI * d) / r));
    h[i] += a;
    added += a * DX;
  }
  return added;
}

// Jedna iterace laviny: svah strmější než limit se zploští přesunem materiálu dolů. Vrací největší překročení.
export function relax(h, limit = MAX_SLOPE, iters = 1, rate = 0.5) {
  const lim = limit * DX;
  let worst = 0;
  for (let it = 0; it < iters; it++) {
    worst = 0;
    for (let i = 0; i < N - 1; i++) {
      const d = h[i] - h[i + 1];
      const ex = Math.abs(d) - lim;
      if (ex > 0) {
        if (ex > worst) worst = ex;
        const m = ex * 0.5 * rate;
        if (d > 0) { h[i] -= m; h[i + 1] += m; } else { h[i] += m; h[i + 1] -= m; }
      }
    }
    for (let i = N - 2; i >= 0; i--) {
      const d = h[i] - h[i + 1];
      const ex = Math.abs(d) - lim;
      if (ex > 0) {
        const m = ex * 0.5 * rate;
        if (d > 0) { h[i] -= m; h[i + 1] += m; } else { h[i] += m; h[i + 1] -= m; }
      }
    }
    if (worst < 1e-4) break;
  }
  // ostré špičky se zaoblí (zachovává objem), plastelína netvoří hroty
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < N - 1; i++) {
      const c = h[i - 1] + h[i + 1] - 2 * h[i];
      if (c < -0.04) { const m = (-c - 0.04) * 0.4; h[i] -= m; h[i - 1] += m * 0.5; h[i + 1] += m * 0.5; }
      else if (c > 0.05) { const m = (c - 0.05) * 0.3; h[i] += m; h[i - 1] -= m * 0.5; h[i + 1] -= m * 0.5; }
    }
  }
  for (let i = 0; i < N; i++) if (h[i] < MIN_Y) h[i] = MIN_Y;
  return worst;
}

export function maxSlopeExcess(h, limit = MAX_SLOPE) {
  let w = 0;
  const lim = limit * DX;
  for (let i = 0; i < N - 1; i++) w = Math.max(w, Math.abs(h[i] - h[i + 1]) - lim);
  return w;
}

export function volume(h) { let s = 0; for (let i = 0; i < N; i++) s += h[i] * DX; return s; }

// ---- Balistika ----
export const SPEC = {
  s: { r: 5, krok: 'crater' },
  b: { r: 6, krok: 'crater' },
  o: { r: 12, krok: 'crater' },
  z: { r: 5, krok: 'crater' },
  r: { r: 3, krok: 'crater' },
  q: { r: 3, krok: 'crater' }, // šupina po rozpadu
  m: { r: 8, v: 6, krok: 'mound' },
  x: { r: 16, krok: 'crater', bomba: true, hatR: 15 }, // Šišková bomba: po dopadu doutná 1 s
  y: { r: 2.5, krok: 'crater' },                        // žalud z Žaludového rozptylu
  k: { r: 6.5, krok: 'crater' },                          // Kaštan
  p: { r: 7, krok: 'crater' },                          // Padavka
  n: { r: 4, krok: 'crater' },                          // Rolnička (po třech odrazech)
  g: { r: 5, krok: 'crater' },                          // Perníček
  c: { r: 3, krok: 'crater' },                          // Kapr (cákanec na konci skluzu)
  h: { r: 0, krok: 'crater' },                          // Cukrová hůl (bez kráteru)
  j: { r: 2, krok: 'crater' },                          // jiskra z Prskavky
  u: { r: 7, krok: 'mound', v: 5 },                     // Sněhová koule (kupa podle velikosti)
  i: { r: 1.5, krok: 'crater', zmrz: 4, led: true },    // Mrznoucí rampouch
  e: { r: 2.2, v: 1.4, krok: 'splat' },                 // Sněhová koule: bez kráteru, nalepí hromádku sněhu
  f: { r: 2.5, krok: 'crater' },                        // Kouzelná vločka
  l: { r: 3, krok: 'crater', saze: true },              // Uhlík
};
export const VSECHNY = 'sbozrmxakpngchjuiefl';
// vliv větru a gravitace podle druhu střely (vit = násobek větru, g = násobek gravitace)
export const LET = { i: { vit: 0.5, g: 0.8 }, e: { vit: 1.25, g: 1 }, f: { vit: 0, g: 0.6 }, l: { vit: 0.5, g: 1.3 } };
// nalepená hromádka sněhu (Sněhová koule): největší celkový přírůstek nad původní výškou úrovně
export const SPLAT = { r: 2.2, v: 1.4, strop: 4 };
export const KOULE = { r0: 1.2, rMax: 6, rust: 0.16, rynha: 0.15 };
export const LUNTA = 1.0;
export const DASH = { t: 0.5, k: 2.2 };

export function launchSpeed(p, typ) { return (18 + p * 60) * (typ === 'o' ? 0.75 : typ === 'i' ? 1.15 : 1); }
// led rybníka je platný jen tam, kde je povrch ještě celistvý (kráter ho prorazil -> voda, ne led)
function ledPlatny(ctx, r, x) {
  if (x < r[0] || x > r[1]) return false;
  if (ctx.objekty) for (const o of ctx.objekty) if (o.typ === 'rybnik' && o.x0 === r[0] && o.x1 === r[1]) return heightAt(ctx.h, x) >= o.y - 0.15;
  return true;
}
function naLede(ctx, x) { if (ctx.led) for (const r of ctx.led) if (ledPlatny(ctx, r, x)) return true; return false; }

// ---- voda v kotlině: jedna vodorovná hladina L, kotlina = souvislý úsek, kde dno < L ----
// dno rybníka je miska (do 2,3 u hluboká), mimo rybník je dnem povrch terénu h
export const RYB_HLOUBKA = 2.3;
export function dnoVody(h, rb, x) {
  const hv = heightAt(h, x);
  if (x < rb.x0 || x > rb.x1) return hv;
  const t = Math.abs((x - (rb.x0 + rb.x1) / 2) / ((rb.x1 - rb.x0) / 2));
  return Math.min(hv, rb.y - RYB_HLOUBKA * (1 - t * t * t));
}
// nová hladina: nikdy nestoupá; břeh prořízlý kráterem nad nižším terénem ji sníží na nejnižší břeh
export function vodniHladina(h, rb, Lprev) {
  const L0 = Math.min(rb.y, Lprev === undefined ? rb.y : Lprev), ci = Math.round((rb.x0 + rb.x1) / 2 / DX);
  const strana = (d) => {
    let m = -1e9, i = ci;
    while (i >= 0 && i < N && i * DX >= rb.x0 && i * DX <= rb.x1) i += d;
    for (; i >= 0 && i < N; i += d) {
      const f = h[i];
      if (f > m) m = f;
      if (m >= L0) return L0;
      if (f < m - 1.0) return m;
    }
    return Math.min(m, L0);
  };
  return Math.min(L0, strana(-1), strana(1));
}
// vodorovný rozsah kotliny pro hladinu L: {xa, xb} nebo null
export function vodniRozsah(h, rb, L) {
  const ci = Math.round((rb.x0 + rb.x1) / 2 / DX);
  if (dnoVody(h, rb, ci * DX) >= L - 1e-3) return null;
  const hrana = (d) => {
    let i = ci;
    while (i + d >= 0 && i + d < N && dnoVody(h, rb, (i + d) * DX) < L - 1e-3) i += d;
    const x = i * DX, j = i + d;
    if (j < 0 || j >= N) return d < 0 ? 0 : W;
    const fi = dnoVody(h, rb, x), fj = dnoVody(h, rb, j * DX);
    if (fj <= fi) return x;
    return x + d * DX * Math.max(0, Math.min(1, (L - fi) / (fj - fi)));
  };
  return { xa: hrana(-1), xb: hrana(1) };
}

export function makeCone(x, y, a, p, typ, pid, shotId) {
  const v = launchSpeed(p, typ);
  return {
    typ, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, pid, shotId,
    mrtva: false, stav: 'let', kontakty: 0, roll: 0, rollStill: 0, rozpad: false, spin: 0, ang: 0,
  };
}

function pip(poly, x, y) { // bod v polygonu
  let in_ = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) in_ = !in_;
  }
  return in_;
}

// Jeden pevný krok kužele. `ctx`: {h, vitr, veverky:[{pid,x,y,zije}]}. Vrací pole událostí.
export function stepCone(c, dt, ctx) {
  const ev = [];
  if (c.mrtva) return ev;
  c.t += dt;
  const h = ctx.h;
  const lt = LET[c.typ], ax = ctx.vitr * 8 * (lt ? lt.vit : 1), Gc = lt ? G * lt.g : G;
  let dotyk = false; // vločka: právě je uvnitř zdi / stromu
  if (c.stav === 'let') {
    const px = c.x, py = c.y;
    if (c.dash > 0) { // kaštan: přímý výpad bez gravitace a větru
      c.dash -= dt; c.x += c.vx * dt; c.y += c.vy * dt;
      if (c.dash <= 0 && c.v0) { const m = Math.hypot(c.vx, c.vy) || 1; c.vx *= c.v0 / m; c.vy *= c.v0 / m; }
    } else {
      c.x += c.vx * dt + 0.5 * ax * dt * dt;
      c.y += c.vy * dt - 0.5 * Gc * dt * dt;
      c.vx += ax * dt;
      c.vy -= Gc * dt;
    }
    c.ang = Math.atan2(c.vy, c.vx);
    if (c.typ === 'f') c.spin += dt * 9;
    if (c.typ === 'j' && !c.jisk && c.vy <= 0) { ev.push(...spustJiskry(c, ctx)); return ev; }
    // rozpad na vrcholu
    if (c.typ === 'r' && !c.rozpad && c.vy <= 0) {
      c.rozpad = true; c.mrtva = true;
      ev.push({ t: 'rozpad', x: c.x, y: c.y, vx: c.vx, vy: c.vy, pid: c.pid, shotId: c.shotId });
      return ev;
    }
    // přímý zásah veverky
    for (const v of ctx.veverky) {
      if (!v.zije) continue;
      if (v.pid === c.pid && (c.t < 0.4 || c.typ === 'h' || c.typ === 'i')) continue;
      const dx = c.x - v.x, dy = c.y - (v.y + BODY_CY), R = c.typ === 'h' ? 3.8 : BODY_R;
      if (dx * dx + dy * dy < R * R) {
        ev.push(...boom(c, ctx, v.pid));
        return ev;
      }
    }
    if (c.x < -10 || c.x > W + 10 || c.y < 0) { c.mrtva = true; ev.push({ t: 'mimo', x: c.x, y: c.y }); return ev; }
    if (ctx.cile) for (const t of ctx.cile) {
      if (!t.zije) continue;
      const dx = c.x - t.x, dy = c.y - (t.y + (t.lev || 0) + t.dy);
      if (dx * dx + dy * dy < (t.r + 0.4) * (t.r + 0.4)) ev.push({ t: 'cil', id: t.id, pid: c.pid });
    }
    // bloky (stěny)
    const bl = ctx.bloky;
    if (bl) for (let i = 0; i < bl.length; i++) {
      const b = bl[i];
      if (b.mrtvy || c.x < b.x - 1.4 || c.x > b.x + 1.4 || c.y < b.y - 0.3 || c.y > b.y + 2.5) continue;
      if (c.typ === 'k' && !c.smashed) { c.smashed = true; ev.push({ t: 'smash', id: b.id, pid: c.pid, x: b.x, y: b.y }); continue; } // kaštan projde jedním blokem
      if (c.typ === 'f' && !c.prosel) { dotyk = true; continue; } // vločka projde první zdí
      ev.push(...boom(c, ctx, null, b.id));
      return ev;
    }
    // objekty úrovně: kmen smrku, koruna (spadne sníh), střecha a komín chalupy
    if (ctx.objekty) for (const o of ctx.objekty) {
      if (o.typ === 'smrk') {
        const k = o.kmen;
        if (c.x > k.x0 - 0.3 && c.x < k.x1 + 0.3 && c.y > k.y0 && c.y < k.y1) { if (c.typ === 'f' && !c.prosel) dotyk = true; else { ev.push(...boom(c, ctx, null)); return ev; } }
        if (c.y > k.y1 - 2 && c.x > o.x - 10 && c.x < o.x + 10 && pip(o.koruna, c.x, c.y)) { if (!c.kor) c.kor = {}; if (!c.kor[o.x]) { c.kor[o.x] = 1; if (!ctx.sim) ev.push({ t: 'koruna', x: o.x, y: o.y, cx: c.x, cy: c.y, pid: c.pid, id: o.x }); } }
      } else if (o.typ === 'chalupa') {
        const km = o.komin;
        if (c.x > km.x0 - 0.2 && c.x < km.x1 + 0.2 && c.y > km.y0 && c.y < km.y1) { c.mrtva = true; ev.push({ t: 'komin', x: km.x, y: km.y1, pid: c.pid }); return ev; }
        if (pip(o.strecha, c.x, c.y)) { if (c.typ === 'f' && !c.prosel) dotyk = true; else { ev.push(...boom(c, ctx, null)); return ev; } }
      }
    }
    if (c.typ === 'f') {
      if (dotyk && !c.vPrekazce) { c.vPrekazce = true; ev.push({ t: 'jiskraSkrz', x: c.x, y: c.y, vstup: true }); }
      else if (!dotyk && c.vPrekazce) { c.vPrekazce = false; c.prosel = true; ev.push({ t: 'jiskraSkrz', x: c.x, y: c.y }); }
    }
    // terén
    const gy = (c.x <= 0 || c.x >= W) ? -99 : heightAt(h, c.x);
    if (c.y <= gy) {
      // přesný dopad: interpolace mezi předchozí a novou polohou
      const k = (py - heightAt(h, px)) / Math.max(1e-6, (py - heightAt(h, px)) - (c.y - gy));
      if (isFinite(k) && k > 0 && k < 1) { c.x = px + (c.x - px) * k; }
      c.y = heightAt(h, c.x);
      c.kontakty++;
      if (ctx.led && !c.ledOdraz && 'zxpngchjuif'.indexOf(c.typ) < 0 && c.vy < 0) {
        let na = false; for (const r of ctx.led) if (ledPlatny(ctx, r, c.x)) na = true;
        if (na) { c.ledOdraz = true; c.vy = Math.abs(c.vy) * 0.55; c.vx *= 0.85; c.y += 0.08; ev.push({ t: 'odraz', x: c.x, y: c.y }); return ev; }
      }
      if (c.typ === 'n') {
        const led = naLede(ctx, c.x);
        if (c.kontakty > 3) ev.push(...boom(c, ctx, null, undefined, true));
        else {
          const s = slopeAt(h, c.x), nl = Math.hypot(s, 1), nx = -s / nl, ny = 1 / nl, dot = Math.min(0, c.vx * nx + c.vy * ny), e = led ? 0.85 : 0.65;
          c.vx -= (1 + e) * dot * nx; c.vy -= (1 + e) * dot * ny; if (c.vy < 3) c.vy = 3; c.y += 0.05;
          ev.push({ t: 'vybuch', typ: 'n', krok: 'crater', x: c.x, y: c.y, r: 2.5, v: 0, pid: c.pid, shotId: c.shotId, primo: null, odraz: c.kontakty });
        }
      } else if (c.typ === 'g') {
        c.stav = 'kraci'; c.chod = 3; c.vx = 0; c.vy = 0; ev.push({ t: 'dopad', x: c.x, y: c.y, typ: 'g' });
      } else if (c.typ === 'c') {
        c.stav = 'klouze'; c.dir = c.vx >= 0 ? 1 : -1; c.v = 12; c.slide = 0; c.max = 25; c.hit = {}; c.vx = 0; c.vy = 0;
        ev.push({ t: 'dopad', x: c.x, y: c.y, typ: 'c', led: naLede(ctx, c.x) });
      } else if (c.typ === 'u') {
        let sl = slopeAt(h, c.x); for (let d = -2; d <= 2; d += 1) if (Math.abs(slopeAt(h, c.x + d)) > Math.abs(sl)) sl = slopeAt(h, c.x + d);
        if (Math.abs(sl) < 0.06) { c.mrtva = true; ev.push({ t: 'vybuch', typ: 'u', krok: 'mound', x: c.x, y: c.y, r: 3, v: 1.3, pid: c.pid, shotId: c.shotId, primo: null, plop: true }); }
        else {
          c.stav = 'koule'; c.dir = sl < 0 ? 1 : -1; c.r = KOULE.r0; c.v = 3; c.dist = 0; c.lastI = Math.round(c.x / DX); c.hit = {}; c.sm = {}; c.sid = {}; c.nese = null; c.stopT = 0; c.vx = 0; c.vy = 0; c.skok = 0;
          ev.push({ t: 'dopad', x: c.x, y: c.y, typ: 'u' });
        }
      } else if (c.typ === 'b') { c.stav = 'kutalí'; c.vx = c.vx * 0.35; c.vy = 0; ev.push({ t: 'dopad', x: c.x, y: c.y, typ: c.typ }); }
      else if (c.typ === 'z' && c.kontakty < 3) {
        const s = slopeAt(h, c.x), nl = Math.hypot(s, 1), nx = -s / nl, ny = 1 / nl;
        const dot = c.vx * nx + c.vy * ny;
        c.vx -= 1.65 * dot * nx; c.vy -= 1.65 * dot * ny;
        c.y += 0.05;
        ev.push({ t: 'odraz', x: c.x, y: c.y });
      } else ev.push(...boom(c, ctx, null, undefined, true));
    }
  } else if (c.stav === 'kraci') {
    ev.push(...krok_g(c, dt, ctx));
  } else if (c.stav === 'klouze') {
    ev.push(...krok_c(c, dt, ctx));
  } else if (c.stav === 'koule') {
    ev.push(...krok_u(c, dt, ctx));
  } else if (c.stav === 'jiskri') {
    ev.push(...krok_j(c, dt, ctx));
  } else if (c.stav === 'zapalka') {
    c.fuse -= dt;
    const gy = heightAt(h, c.x);
    if (c.y > gy + 0.02) { c.vy -= G * dt; c.y = Math.max(gy, c.y + c.vy * dt); if (c.y <= gy) c.vy = 0; } else c.y = gy;
    if (c.fuse <= 0) ev.push(...vybuch(c, ctx, null));
  } else if (c.stav === 'kutalí') {
    c.roll += dt;
    const s = slopeAt(h, c.x);
    c.vx += -s * 26 * dt;
    c.vx -= c.vx * 0.5 * dt;
    c.x += c.vx * dt;
    if (c.x < 0) { c.x = 0; c.vx = Math.abs(c.vx) * 0.3; }
    if (c.x > W) { c.x = W; c.vx = -Math.abs(c.vx) * 0.3; }
    c.y = heightAt(h, c.x);
    c.ang += (c.vx * dt) / 1.6;
    if (Math.abs(c.vx) < 0.4) c.rollStill += dt; else c.rollStill = 0;
    for (const v of ctx.veverky) {
      if (!v.zije) continue;
      const dx = c.x - v.x, dy = c.y + 1 - (v.y + BODY_CY);
      if (dx * dx + dy * dy < BODY_R * BODY_R) { ev.push(...vybuch(c, ctx, v.pid)); return ev; }
    }
    if (ctx.cile) for (const t of ctx.cile) {
      if (!t.zije) continue;
      const dx = c.x - t.x, dy = c.y + 1 - (t.y + (t.lev || 0) + t.dy);
      if (dx * dx + dy * dy < (t.r + 0.4) * (t.r + 0.4)) ev.push({ t: 'cil', id: t.id, pid: c.pid });
    }
    if (ctx.bloky) for (const b of ctx.bloky) {
      if (b.mrtvy || c.x < b.x - 1.4 || c.x > b.x + 1.4 || c.y + 0.5 < b.y - 0.3 || c.y > b.y + 2.5) continue;
      ev.push(...vybuch(c, ctx, null, b.id)); return ev;
    }
    if (c.roll >= 3 || c.rollStill > 0.45) ev.push(...vybuch(c, ctx, null));
  }
  return ev;
}


// ---- vánoční zbraně: kroky stavů ----
function blokNaCeste(ctx, x, y) {
  if (ctx.bloky) for (const b of ctx.bloky) if (!b.mrtvy && Math.abs(x - b.x) < 1.4 && y + 0.5 >= b.y - 0.3 && y <= b.y + 2.5) return b;
  return null;
}

// Perníček: chodí po povrchu k nejbližšímu soupeři (max 3 s), pak bouchne
function krok_g(c, dt, ctx) {
  const h = ctx.h; c.chod -= dt;
  let best = null;
  for (const v of ctx.veverky) { if (!v.zije || v.pid === c.pid) continue; const d = Math.abs(v.x - c.x); if (!best || d < best.d) best = { d, v }; }
  if (!best || c.chod <= 0) return vybuch(c, ctx, null);
  const dir = best.v.x >= c.x ? 1 : -1; c.dir = dir;
  const nx = c.x + dir * 7 * dt;
  if (nx < 1 || nx > W - 1 || Math.abs(slopeAt(h, nx)) > 1.43 || blokNaCeste(ctx, nx, c.y)) return vybuch(c, ctx, null);
  c.x = nx; c.y = heightAt(h, c.x);
  const dx = c.x - best.v.x, dy = c.y + 1.2 - (best.v.y + BODY_CY);
  if (dx * dx + dy * dy < BODY_R * BODY_R) return vybuch(c, ctx, best.v.pid);
  return [];
}

// Kapr: klouže po zemi ve směru letu (max 25 u, na ledu dvakrát tolik), shodí čepici každému, kolem koho projede
function krok_c(c, dt, ctx) {
  const h = ctx.h, ev = [];
  const led = naLede(ctx, c.x), s = slopeAt(h, c.x) * c.dir;
  if (s > 0.577 || c.slide >= c.max) return vybuch(c, ctx, null);
  c.v = Math.max(5, Math.min(26, 12 - s * 22)) * (led ? 1.4 : 1);
  const nx = c.x + c.dir * c.v * dt;
  if (nx < 0.5 || nx > W - 0.5) return vybuch(c, ctx, null);
  const b = blokNaCeste(ctx, nx + c.dir * 0.8, c.y);
  if (b) { ev.push({ t: 'smash', id: b.id, pid: c.pid, x: b.x, y: b.y }); ev.push(...vybuch(c, ctx, null)); return ev; }
  c.slide += Math.abs(nx - c.x) * (led ? 0.5 : 1); c.x = nx; c.y = heightAt(h, c.x);
  c.ang = c.dir * Math.sin(c.t * 22) * 0.4;
  for (const v of ctx.veverky) {
    if (!v.zije || v.pid === c.pid || c.hit[v.pid]) continue;
    if (Math.abs(v.x - c.x) < 2.2 && Math.abs(v.y - c.y) < 5) { c.hit[v.pid] = 1; ev.push({ t: 'kaprhat', pid: v.pid, kdo: c.pid, x: v.x, y: v.y, shotId: c.shotId }); }
  }
  if (ctx.sim && Math.floor(c.slide) !== c.simS) { c.simS = Math.floor(c.slide); ev.push({ t: 'klouze', x: c.x, y: c.y }); }
  return ev;
}

// Sněhová koule: kutálí se z kopce, dokud terén klesá, nabaluje sníh a rýhuje terén
function krok_u(c, dt, ctx) {
  const h = ctx.h, ev = [], dir = c.dir;
  const sd = (heightAt(h, c.x + dir * 2.2) - heightAt(h, c.x + dir * 1.2)) * dir; // > 0 = do kopce (měří se před koulí, rýha za ní zkresluje)
  c.v += (-sd * 30 - 0.15 * c.v) * dt;
  if (sd > -0.05) c.v -= 8 * dt;
  if (sd < -0.05 && c.v < 4) c.v = 4;
  if (c.v > 18) c.v = 18;
  if (c.v < 0) c.v = 0;
  if (c.v < 0.5) c.stopT += dt; else c.stopT = 0;
  if (c.stopT > 0.25 || c.t > 16) return burstKoule(c, ctx);
  if (c.skok > 0) c.skok -= dt;
  const step = c.v * dt, nx = c.x + dir * step;
  if (nx <= 0.3 || nx >= W - 0.3) return burstKoule(c, ctx);
  // bloky
  if (ctx.bloky) {
    for (const b of ctx.bloky) {
      if (b.mrtvy || c.sid[b.id] || Math.abs(nx - b.x) > 1.4 + c.r * 0.5 || c.y + c.r * 1.2 < b.y || c.y > b.y + 2.5) continue;
      const key = Math.round(b.x * 2);
      if (c.sm[key] && c.r < 4.5) continue;
      if (c.r < 3) return burstKoule(c, ctx, b.id);
      if (c.r >= 4.5) { for (const q of ctx.bloky) if (!q.mrtvy && !c.sid[q.id] && Math.abs(q.x - b.x) < 0.1) { c.sid[q.id] = 1; ev.push({ t: 'smash', id: q.id, pid: c.pid, x: q.x, y: q.y }); } c.sm[key] = 1; c.v *= 0.85; continue; }
      let zbytek = false; for (const q of ctx.bloky) if (q !== b && !q.mrtvy && !c.sid[q.id] && Math.abs(q.x - b.x) < 0.1) zbytek = true;
      c.sid[b.id] = 1; ev.push({ t: 'smash', id: b.id, pid: c.pid, x: b.x, y: b.y }); c.sm[key] = 1;
      if (zbytek) { ev.push(...burstKoule(c, ctx)); return ev; }
      c.v *= 0.7;
    }
  }
  if (ctx.objekty) for (const o of ctx.objekty) if (o.typ === 'smrk') { const k = o.kmen; if (nx > k.x0 - c.r * 0.5 && nx < k.x1 + c.r * 0.5 && c.y < k.y1 && c.y + c.r > k.y0) return burstKoule(c, ctx); }
  c.x = nx; c.dist += step;
  c.r = Math.min(KOULE.rMax, KOULE.r0 + KOULE.rust * c.dist);
  const i1 = Math.max(0, Math.min(N - 1, Math.round(c.x / DX)));
  if (!ctx.sim) { // rýha hluboká 15 % poloměru
    const a = c.lastI, d = Math.sign(i1 - a);
    for (let i = a + d; d && i !== i1 + d; i += d) { if (i >= 0 && i < N) h[i] = Math.max(MIN_Y, h[i] - KOULE.rynha * c.r); }
    if (d) ctx.zmenaH = true;
  }
  c.lastI = i1; c.y = heightAt(h, c.x);
  c.ang += dir * (step / Math.max(0.8, c.r));
  for (const v of ctx.veverky) {
    if (!v.zije || c.hit[v.pid] || v.pid === c.nese || (v.pid === c.pid && c.dist < 8)) continue;
    if (Math.abs(v.x - c.x) < c.r * 0.7 + 1.6) {
      c.hit[v.pid] = 1;
      const nese = c.r >= 2.5 && !c.nese && (v.cep === undefined || v.cep > 1);
      if (nese) c.nese = v.pid; else c.skok = 0.45;
      ev.push({ t: 'kouleZasah', pid: v.pid, kdo: c.pid, x: v.x, y: v.y, nese, r: c.r, dir, shotId: c.shotId });
    }
  }
  if (ctx.cile) for (const q of ctx.cile) {
    if (!q.zije) continue;
    const dx = c.x - q.x, dy = c.y + c.r * 0.6 - (q.y + q.dy);
    if (dx * dx + dy * dy < (q.r + c.r * 0.7) * (q.r + c.r * 0.7)) ev.push({ t: 'cil', id: q.id, pid: c.pid });
  }
  return ev;
}
function burstKoule(c, ctx, blok) {
  c.mrtva = true;
  return [{ t: 'vybuch', typ: 'u', krok: 'mound', x: c.x, y: c.y, r: Math.max(3, c.r * 1.5), v: c.r * 0.8, pid: c.pid, shotId: c.shotId, primo: null, blok, nese: c.nese, kr: c.r }];
}

// Prskavka: sedm jisker padá svisle podél příštích 14 u dráhy, každá dělá kráter r 2
function spustJiskry(c, ctx) {
  c.jisk = true; c.tuk = true;
  const ax = ctx.vitr * 8, pts = [];
  let x = c.x, y = c.y, vx = c.vx, vy = c.vy, len = 0, guard = 0;
  while (pts.length < 7 && guard++ < 6000) {
    const nx = x + vx * STEP + 0.5 * ax * STEP * STEP, ny = y + vy * STEP - 0.5 * G * STEP * STEP;
    len += Math.hypot(nx - x, ny - y); x = nx; y = ny; vx += ax * STEP; vy -= G * STEP;
    if (len >= 2 * (pts.length + 1)) pts.push({ x, y });
  }
  c.stav = 'jiskri';
  c.iskry = pts.map((p, i) => ({ x: p.x, y: p.y, vy: 0, d: 0.03 + i * 0.07, zije: true }));
  return [{ t: 'jiskry', x: c.x, y: c.y, vx: c.vx, vy: c.vy, pid: c.pid, pts }];
}
function krok_j(c, dt, ctx) {
  const ev = [], h = ctx.h;
  let zbyva = 0;
  for (const q of c.iskry) {
    if (!q.zije) continue;
    zbyva++;
    if (q.d > 0) { q.d -= dt; continue; }
    q.vy -= 40 * dt; q.y += q.vy * dt;
    let primo = null, blok = null, dop = false;
    if (q.x < 0 || q.x > W) { q.zije = false; continue; }
    for (const v of ctx.veverky) if (v.zije && v.pid !== c.pid && Math.abs(q.x - v.x) < 1.8 && q.y < v.y + BODY_CY + BODY_R && q.y > v.y - 0.5) { primo = v.pid; dop = true; break; }
    if (!dop) { const b = blokNaCeste(ctx, q.x, q.y); if (b) { blok = b.id; dop = true; } }
    if (!dop && q.y <= heightAt(h, q.x)) { q.y = heightAt(h, q.x); dop = true; }
    if (dop) { q.zije = false; ev.push({ t: 'vybuch', typ: 'j', krok: 'crater', x: q.x, y: q.y, r: 2, v: 0, pid: c.pid, shotId: c.shotId, primo, blok, iskra: true }); }
  }
  if (!c.iskry.some((q) => q.zije)) c.mrtva = true;
  return ev;
}

// bomba po prvním kontaktu zapálí lunt (1 s), ostatní šišky praskají hned
function boom(c, ctx, primo, blok, teren) {
  if (c.typ === 'h') { c.mrtva = true; return [primo ? { t: 'kradez', pid: primo, kdo: c.pid, x: c.x, y: c.y, shotId: c.shotId } : { t: 'zapich', x: c.x, y: c.y, pid: c.pid }]; }
  if (c.typ === 'x' && !c.zapalka) {
    c.zapalka = true; c.stav = 'zapalka'; c.fuse = LUNTA; c.vx = 0; c.vy = 0;
    return [{ t: 'zapalka', x: c.x, y: c.y, pid: c.pid }];
  }
  return vybuch(c, ctx, primo, blok, teren);
}

// Ťuknutí během letu. Vrací události; mění šišku. Jednou za výstřel (hlídá pravidla).
export function tukMuze(c) {
  if (c.mrtva || c.tuk) return false;
  if (c.typ === 'g') return c.stav === 'kraci';
  if (c.stav !== 'let') return false;
  return (c.typ === 'j' && !c.jisk) || (c.typ === 'r' && !c.rozpad && c.vy > 0) || c.typ === 'x' || (c.typ === 'k' && !(c.dash > 0)) || c.typ === 'p';
}
export function tuknout(c, ctx) {
  const ev = [];
  if (!tukMuze(c)) return ev;
  c.tuk = true;
  if (c.typ === 'r') { c.rozpad = true; c.mrtva = true; ev.push({ t: 'rozpad', x: c.x, y: c.y, vx: c.vx, vy: c.vy, pid: c.pid, shotId: c.shotId }); }
  else if (c.typ === 'x') { c.zapalka = true; ev.push(...vybuch(c, ctx, null)); }
  else if (c.typ === 'k') { c.v0 = Math.hypot(c.vx, c.vy); c.vx *= DASH.k; c.vy *= DASH.k; c.dash = DASH.t; ev.push({ t: 'tuk', typ: 'k', x: c.x, y: c.y }); }
  else if (c.typ === 'p') { c.vx = 0; c.vy = -72; c.dive = true; ev.push({ t: 'tuk', typ: 'p', x: c.x, y: c.y }); }
  else if (c.typ === 'g') { ev.push({ t: 'tuk', typ: 'g', x: c.x, y: c.y }); ev.push(...vybuch(c, ctx, null)); }
  else if (c.typ === 'j') { ev.push({ t: 'tuk', typ: 'j', x: c.x, y: c.y }); ev.push(...spustJiskry(c, ctx)); }
  return ev;
}

function vybuch(c, ctx, primo, blok, teren) {
  c.mrtva = true;
  const sp = SPEC[c.typ] || SPEC.s;
  const out = [{ t: 'vybuch', typ: c.typ, krok: sp.krok, x: c.x, y: c.y, r: sp.r, v: sp.v || 0, pid: c.pid, shotId: c.shotId, primo, blok, hatR: sp.hatR, bomba: sp.bomba, zmrz: sp.zmrz, led: !!(sp.led && teren), teren: !!teren }];
  return out;
}

// Rozpad: 5 šupin vějířem.
export function splitScales(e) {
  const out = [];
  const sp = Math.hypot(e.vx, e.vy);
  for (let k = 0; k < 5; k++) {
    const f = (k - 2) / 2; // -1..1
    const ang = Math.atan2(e.vy, e.vx) + f * 0.55;
    const v = Math.max(6, sp * 0.7) * (1 + 0.1 * f * f);
    out.push({
      typ: 'q', x: e.x, y: e.y, vx: Math.cos(ang) * v + f * 6, vy: Math.sin(ang) * v - 6, t: 0, pid: e.pid, shotId: e.shotId,
      mrtva: false, stav: 'let', kontakty: 0, roll: 0, rollStill: 0, rozpad: true, ang: 0,
    });
  }
  return out;
}

// Jeden lehký vyhlazovací průchod [1 2 1]/4 (plastelína nemá hrany), konce zůstávají.
function smoothRange(h, x0, x1) {
  const c0 = Math.max(1, Math.floor(x0 / DX)), c1 = Math.min(N - 2, Math.ceil(x1 / DX));
  let p = h[c0 - 1];
  for (let i = c0; i <= c1; i++) {
    const cur = h[i];
    h[i] = Math.max(MIN_Y, (p + 2 * cur + h[i + 1]) * 0.25);
    p = cur;
  }
}

// Aplikuje výbuch na terén. Vrací {removed, added}
// Hromádka sněhu z Sněhové koule: hladká kupka, celkový přírůstek nad h0 nejvýš SPLAT.strop. Vrací {added}.
export function splat(h, cx, h0, r = SPLAT.r, vyska = SPLAT.v) {
  const c0 = Math.max(0, Math.floor((cx - r) / DX)), c1 = Math.min(N - 1, Math.ceil((cx + r) / DX));
  let added = 0;
  for (let i = c0; i <= c1; i++) {
    const d = Math.abs(i * DX - cx);
    if (d >= r) continue;
    let a = vyska * 0.5 * (1 + Math.cos((Math.PI * d) / r));
    if (h0) a = Math.max(0, Math.min(a, h0[i] + SPLAT.strop - h[i]));
    h[i] += a; added += a * DX;
  }
  return added;
}

export function applyBurst(h, e, h0) {
  let res;
  if (e.krok === 'splat') return { removed: 0, added: e.teren ? splat(h, e.x, h0, e.r, e.v) : 0 };
  if (e.krok === 'mound') res = { removed: 0, added: mound(h, e.x, e.r, e.v) };
  else res = crater(h, e.x, e.r, e.y);
  smoothRange(h, e.x - e.r * 2.3 - 2, e.x + e.r * 2.3 + 2);
  smoothRange(h, e.x - e.r * 2.0, e.x + e.r * 2.0);
  smoothRange(h, e.x - e.r * 1.8, e.x + e.r * 1.8);
  return res;
}

// Uzavřený tvar paraboly: bez větru a terénu, pro testy. Vrací y v čase t.
export function closedForm(x0, y0, a, p, typ, wind, t) {
  const v = launchSpeed(p, typ), ax = wind * 8;
  return { x: x0 + Math.cos(a) * v * t + 0.5 * ax * t * t, y: y0 + Math.sin(a) * v * t - 0.5 * G * t * t };
}

// Simulace dolétu pro boty a testy. veverky (volitelně): [{pid,x,y,zije}] pro zbraně, které se chovají podle soupeřů.
// Vrací první událost (x, y, ev) a `all` = všechny události s polohou (výbuchy, zapíchnutí, průjezd kapra).
export function simulateShot(h, x0, y0, a, p, typ, wind, maxT = 12, bloky, veverky, led, objekty) {
  const c = makeCone(x0, y0, a, p, typ, 'x', 0);
  const ctx = { h, vitr: wind, veverky: veverky || [], bloky, sim: true, led, objekty };
  if (typ === 'u' && maxT < 18) maxT = 18;
  let t = 0, first = null; const all = [];
  while (t < maxT && !c.mrtva) {
    const ev = stepCone(c, STEP, ctx);
    t += STEP;
    for (const e of ev) if (e.x !== undefined && (e.t === 'vybuch' || e.t === 'kradez' || e.t === 'zapich' || e.t === 'klouze')) { all.push(e); if (!first && e.t !== 'klouze') first = e; }
  }
  if (first) return { x: first.x, y: first.y, t, ev: first.t === 'vybuch' ? first : null, all };
  return { x: c.x, y: c.y, t, ev: null, all };
}
