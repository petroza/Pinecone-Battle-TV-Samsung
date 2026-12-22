// Šišková bitva – zbourat se dají sněhové a ledové bloky 3x3: sloupcová gravitace, poškození výbuchem, zasypání, pád sráží čepici.
import { DX, N, heightAt, BODY_CY, BODY_R, mulberry32 } from './fyzika.js';

export const BS = 2.2; // strana bloku ve světových jednotkách (majitel: blok zmenšit)
export const HP = { sneh: 1, led: 2 };

export function podpora(h, x) { // nejvyšší terén pod šířkou bloku
  const i0 = Math.max(0, Math.floor((x - BS / 2) / DX)), i1 = Math.min(N - 1, Math.ceil((x + BS / 2) / DX));
  let m = 0; for (let i = i0; i <= i1; i++) if (h[i] > m) m = h[i];
  return m;
}

export class Bloky {
  constructor() { this.list = []; this.nid = 1; this.zmen = true; this.pad = 0; }
  clear() { this.list = []; this.nid = 1; this.zmen = true; this.pad = 0; }
  padaji() { return this.pad > 0; }
  add(h, x, typ, y) {
    const b = { id: this.nid++, x, y: y === undefined ? podpora(h, x) : y, typ, hp: HP[typ] || 1, hp0: HP[typ] || 1, vy: 0, pada: false, mrtvy: false, hit: {} };
    this.list.push(b); this.zmen = true; return b;
  }
  // steny: [{x, cols, rows:['sneh','led',...]}]
  postav(h, steny) {
    this.clear();
    for (const w of steny || []) for (let c = 0; c < (w.cols || 1); c++) for (const typ of w.rows) this.add(h, w.x + c * BS, typ, undefined);
    this.srovnej(h, 0, null, null, true);
  }
  zivych() { return this.list.length; }

  // Poškození výbuchem. emit(ev) dostane blokdmg / blokrozbit.
  vybuch(e, emit) {
    if (e.krok === 'mound') return;
    for (const b of this.list) {
      if (b.mrtvy) continue;
      const d = Math.hypot(e.x - b.x, e.y - (b.y + BS / 2));
      if (d >= e.r * 0.85 + 1.5) continue;
      const dmg = (e.r >= 12 && d < e.r * 0.6) || b.id === e.blok && e.r >= 12 ? 2 : 1;
      this.uber(b, dmg, e.pid, emit);
    }
  }
  uber(b, dmg, pid, emit) {
    if (b.mrtvy) return;
    b.hp -= dmg;
    if (b.hp <= 0) { b.mrtvy = true; this.zmen = true; emit({ t: 'blokrozbit', x: b.x, y: b.y + BS / 2, typ: b.typ, pid }); }
    else emit({ t: 'blokdmg', x: b.x, y: b.y + BS / 2, typ: b.typ, hp: b.hp });
  }
  rozbij(b, pid, emit) { this.uber(b, 99, pid, emit); }
  terenZmena() { this.zmen = true; }

  // jeden krok: gravitace sloupců, zasypání, pád sráží čepice
  srovnej(h, dt, veverky, emit, init) {
    if (!this.zmen && this.pad === 0) return;
    if (this.list.some((b) => b.mrtvy)) this.list = this.list.filter((b) => !b.mrtvy);
    this.list.sort((a, b) => (a.x - b.x) || (a.y - b.y));
    let prevX = -1e9, prevTop = 0, padaji = 0;
    for (let k = 0; k < this.list.length; k++) {
      const b = this.list[k];
      if (Math.abs(b.x - prevX) > 0.05) { prevX = b.x; prevTop = 0; }
      const ter = podpora(h, b.x);
      if (!init && !b.pada && ter > b.y + BS - 0.15 && ter > prevTop - 0.01) { // zasypán celý
        b.mrtvy = true; if (emit) emit({ t: 'blokzasyp', x: b.x, y: b.y + BS / 2 });
        continue;
      }
      const sup = Math.max(ter, prevTop);
      if (b.y < sup - 1e-6) { b.y = sup; b.vy = 0; }
      else if (b.y > sup + 1e-3) {
        b.pada = true; b.vy -= 42 * dt; b.y += b.vy * dt;
        if (b.y <= sup) {
          b.y = sup;
          if (b.vy < -5 && emit) emit({ t: 'blokpad', x: b.x, y: b.y, v: -b.vy });
          b.vy = 0; b.pada = false; b.hit = {};
        } else {
          padaji++;
          if (b.vy < -4 && veverky) {
            for (const v of veverky) {
              if (!v.zije || b.hit[v.pid]) continue;
              if (Math.abs(v.x - b.x) < BS / 2 + BODY_R * 0.7 && v.y + BODY_CY > b.y - BODY_R * 0.6 && v.y + BODY_CY < b.y + BS + BODY_R * 0.6) {
                b.hit[v.pid] = 1;
                if (emit) emit({ t: 'blokzasah', pid: v.pid, odX: v.x >= b.x ? 1 : -1, x: b.x, y: b.y });
              }
            }
          }
        }
      } else { b.vy = 0; b.pada = false; }
      prevTop = b.y + BS;
    }
    if (this.list.some((b) => b.mrtvy)) this.list = this.list.filter((b) => !b.mrtvy);
    if (!init) padaji += this.naklon(h, dt, init, emit); // při postavení stěn (generátor je staví na rovině) se nenaklání
    this.pad = padaji;
    this.zmen = padaji > 0;
  }

  // Převis: když sloupec leží na terénu z < 5/7 šířky, celý sloupec sklouzne k podepřené straně
  // (rychlostí SKLUZ u/s, pak spadne přes běžnou gravitaci) a stojí s >= 5/7 opory. Vrací počet sloupců v pohybu.
  naklon(h, dt, init, emit) {
    const L = this.list; let hyb = 0, k = 0;
    while (k < L.length) {
      let e = k + 1; while (e < L.length && Math.abs(L[e].x - L[k].x) <= 0.05) e++;
      const col = L.slice(k, e); k = e;
      const b0 = col[0];
      if (b0.tx !== undefined) {
        const d = b0.tx - b0.x, st = init ? 1e9 : Math.max(SKLUZ, Math.abs(b0.tx - b0.x0) / 1.0) * dt;
        const nx = Math.abs(d) <= st ? b0.tx : b0.x + (d > 0 ? st : -st);
        const done = nx === b0.tx;
        for (const c of col) { c.x = nx; if (done) delete c.tx; }
        hyb++; // i po dojezdu ještě jeden krok, aby se přepočítal pád
        continue;
      }
      if (col.some((c) => c.pada || c.mrtvy)) continue;
      const ter = podpora(h, b0.x);
      if (Math.abs(b0.y - ter) > 0.05 || opora(h, b0.x, ter) >= OPORA_MIN) continue;
      const tx = this.najdiStabilni(h, b0.x, ter);
      if (tx === null) { // nikde poblíž stabilní místo (úzký hřeben): sloupec se rozsype, nikdy nevisí
        for (const c of col) { c.mrtvy = true; if (emit) emit({ t: 'blokzasyp', x: c.x, y: c.y + BS / 2 }); }
        hyb++; continue;
      }
      for (const c of col) { c.tx = tx; c.x0 = c.x; }
      hyb++;
      if (init) { for (const c of col) { c.x = tx; delete c.tx; } }
    }
    return hyb;
  }
  najdiStabilni(h, x, ter) {
    const kolize = (nx) => this.list.some((c) => Math.abs(c.x - x) > 0.05 && Math.abs(c.x - nx) < BS * 0.9);
    let best = null, bestS = 0;
    for (let i = 1; i <= 60 && bestS < OPORA_CIL; i++) {
      if (i > 30 && best !== null) break;
      for (const sg of [1, -1]) {
        const nx = x + sg * i * 0.2;
        if (nx < BS / 2 || nx > (N - 1) * DX - BS / 2 || kolize(nx)) continue;
        const ny = podpora(h, nx), s = opora(h, nx, ny);
        if (ny > ter + 3) continue; // nevyhoupnout příliš vysoko
        if (s >= OPORA_MIN && s > bestS) { best = nx; bestS = s; }
        if (bestS >= OPORA_CIL) break;
      }
    }
    return best;
  }
}

const SKLUZ = 7, OPORA_MIN = 5, OPORA_CIL = 6;
// počet podepřených vzorků ze 7 (stejné vzorky jako inspektor kontrola.js)
function opora(h, x, y) {
  let ok = 0;
  for (let k = 0; k < 7; k++) if (heightAt(h, x - BS / 2 + (k + 0.5) * BS / 7) >= y - 0.25) ok++;
  return ok;
}

// Generátor stěn: 3–6 stěn, aspoň jedna kryje nejníže stojícího hráče. hraci: [{x, y}]
export function genSteny(h, seed, hraci) {
  const r = mulberry32((seed | 0) ^ 0xb10c), out = [];
  const n = 3 + ((r() * 4) | 0);
  let pk = 0, hi = -1; for (let i = 0; i < N; i++) if (h[i] > hi) { hi = h[i]; pk = i * DX; }
  const rows = (k) => { const a = []; for (let i = 0; i < k; i++) a.push(r() < 0.35 ? 'led' : 'sneh'); return a; };
  const rovne = (x, c) => { let lo = 1e9, up = -1e9; for (let xx = x - BS / 2 - 0.4; xx <= x + BS * (c - 1) + BS / 2 + 0.4; xx += 0.25) { const i = Math.max(0, Math.min(N - 1, Math.round(xx / DX))); lo = Math.min(lo, h[i]); up = Math.max(up, h[i]); } return up - lo < 0.4; };
  const low = hraci.slice().sort((a, b) => a.y - b.y).slice(0, hraci.length >= 3 ? 2 : 1);
  for (const p of low) {
    const x0 = p.x + (pk > p.x ? 1 : -1) * 4.6; let bx = x0;
    for (let d = 0; d <= 4 && !rovne(bx, 1); d += 0.5) { const a = x0 + d, b2 = x0 - d; if (a > 6 && a < 154 && rovne(a, 1)) bx = a; else if (b2 > 6 && b2 < 154 && rovne(b2, 1)) bx = b2; }
    out.push({ x: bx, cols: 1, rows: rows(2) });
  }
  for (let k = 0; k < 300 && out.length < n; k++) {
    const x = 8 + r() * 144, cols = r() < 0.4 ? 2 : 1;
    if (x > 154 - BS * cols) continue;
    if (hraci.some((p) => Math.abs(p.x - x) < 8 || Math.abs(p.x - x - BS * (cols - 1)) < 8)) continue;
    if (out.some((w) => Math.abs(w.x - x) < 10)) continue;
    if (!rovne(x, cols)) continue;
    out.push({ x, cols, rows: rows(2 + ((r() * 3) | 0)) });
  }
  return out;
}
