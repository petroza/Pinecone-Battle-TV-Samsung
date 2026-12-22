// Úroveň 10: obří vánoční jedle. Kresba vychází z popisu pater (obj.patra z urovne.js) a z počátečního terénu h0:
//  * každé patro = „sukně" převislých větví: zepředu kopíruje herní schod (h0), dole převislé zubaté špičky, uvnitř tři vrstvy
//    jehličí (světlá / střední / tmavá) s obloučky, mezi patry tmavý vnitřní stín;
//  * koruna = tři menší sukně až ke špičce, nahoře zlatá špice pod hvězdou (hvězda je cíl, kreslí ji plocha.js);
//  * ozdoby (girlandy, baňky, cukrové hole, perníčky, slaměné hvězdičky) a žárovky světelného řetězu jsou v cache,
//    blikání je levná vrstva svatozáří (plocha.js → svetlaZare).
// Sníh na patrech (h nad větví) je dynamický – kreslí ho plocha.js mezi max(pevny, ycut) a h; pod ycut je větev.
import { INK } from './kresba.js';
import { N, DX, heightAt } from './fyzika.js';

export const SVETLA_BARVY = ['#e0352b', '#ffc93c', '#2f9bff', '#ff5fa2'];
const ZEL = { svetla: '#37ad72', stred: '#25915e', tmava: '#1b7650', hluboka: '#11573a', stin: '#0b3f2a', lem: '#6fd6a0', jehla: 'rgba(8,52,32,0.55)', jehlaS: 'rgba(160,240,190,0.45)' };
const BANKY = ['#e0352b', '#1f4fc4', '#ffc93c', '#ff5fa2', '#8a3fd6', '#e8eef8'];
const lipf = (d, wi) => { const q = d >= 0 ? d / wi : -d / 2.6; return q >= 1 ? 0 : Math.pow(1 - Math.pow(q, 2.2), 0.5); };   // jako v urovne.js (bStromek)
function mkRnd(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// popis jedné strany: patra (sukně) v „levých" souřadnicích (x roste ke kmeni, 80 = osa); pravá strana je zrcadlo
function strana(p, h0, sd) {
  // výšky pater se strany od strany liší o kus: k ose (od x = 72) se plynule srovnají na průměr, ať pásy v ose navazují
  const P0 = sd < 0 ? p.PL : p.PR, T = sd < 0 ? p.tL : p.tR;
  const osa = (xl) => { const u = Math.max(0, Math.min(1, (xl - 72) / 7)); return u * u * (3 - 2 * u); };
  const Pb = (k, xl) => P0[k] + ((p.PL[k] + p.PR[k]) / 2 - P0[k]) * osa(xl), P = P0;
  const wx = (xl) => (sd < 0 ? xl : 160 - xl), hL = (xl) => heightAt(h0, wx(xl));
  const sukne = [];
  for (let k = 0; k < 3; k++) {
    const xr = p.xo[k], xc = xr + p.face, Pk = P[k];
    const top = (xl) => Pb(k, xl) + p.LIPP * lipf(xl - (xc + p.CL), p.WI);
    const ybOut = k === 0 ? p.G0 + 1.0 : P[k - 1] + T[k - 1] + 0.35, ybIn = k === 0 ? p.G0 + 0.6 : P[k - 1] + 0.6;
    const yb = (xl) => {
      let y;
      const yi = k === 0 ? ybIn : Pb(k - 1, xl) + 0.6;
      if (xl <= xc + 1.2) y = ybOut; else if (xl >= xc + 5.5) y = yi; else { const u = (xl - xc - 1.2) / 4.3, s = u * u * (3 - 2 * u); y = ybOut + (yi - ybOut) * s; }
      if (k === 0) { const d = Math.abs(xl - 80); if (d < 5.2) y = Math.max(y, p.G0 + 3.4 - 1.6 * (d / 5.2) * (d / 5.2)); } // oblouček nad kmenem
      return y;
    };
    // čelo: herní schod (h0) posunutý ven – nahoře 0,3 u, u špiček 1,25 u (větve převisají); končí, kde h0 přeroste vršek větve (poduška sněhu)
    const front = []; let xs = xc;
    for (let xl = xr - 1.6; xl <= xc + 2.4; xl += 0.1) {
      const hv = hL(xl);
      if (hv < ybOut) continue;
      const tp = top(xl), s = Math.min(1, Math.max(0, (hv - ybOut) / Math.max(1, Pk - ybOut))), off = 0.3 + 0.95 * (1 - s) * (1 - s);
      if (hv >= tp) { front.push([xl - 0.3, tp]); xs = xl; break; }
      front.push([xl - off, hv]);
    }
    if (!front.length) front.push([xr - 1, ybOut], [xr - 0.3, Pk]);
    const hrana = []; for (let xl = xs; xl < 80; xl += 0.5) hrana.push([xl, top(xl)]); hrana.push([80, top(80)]);
    sukne.push({ k, xr, xc, Pk, top, yb, ybOut, ybIn, front, hrana, xs, xTip: front[0][0] });
  }
  return { sd, P, T, hL, sukne };
}

// koruna: siluetu bere z h0 (včetně případné návěje), tři řady menších sukní až ke špičce
function koruna(p, h0) {
  const tip = heightAt(h0, 80), x3 = p.xo[3];
  const wL = (y) => { for (let xl = x3; xl <= 80; xl += 0.1) if (heightAt(h0, xl) >= y) return 80 - xl; return 0; };
  const wR = (y) => { for (let xr = 160 - x3; xr >= 80; xr -= 0.1) if (heightAt(h0, xr) >= y) return xr - 80; return 0; };
  const y0 = heightAt(h0, x3 + 1.6) + 0.1, Hc = tip - y0;
  const rady = [[0, 0.42], [0.3, 0.7], [0.6, 1]].map((q) => ({ yb: y0 + q[0] * Hc, yt: y0 + q[1] * Hc, vrch: q[1] === 1 }));
  return { tip, y0, Hc, wL, wR, rady };
}

export function geoStromu(obj, h0) {
  const p = obj.patra, L = strana(p, h0, -1), R = strana(p, h0, 1), kr = koruna(p, h0);
  // ycut: od jaké výšky se kreslí dynamický sníh (pod ní je větev); 999 = koruna (sníh je v kresbě), −1 = mimo strom
  const ycut = new Float32Array(N).fill(-1);
  for (let i = 0; i < N; i++) {
    const x = i * DX, xl = x <= 80 ? x : 160 - x, S = x <= 80 ? L : R;
    if (xl < p.xo[0]) continue;
    if (xl >= p.xo[3] + 1.6) { ycut[i] = 999; continue; }
    let k = 0; while (k < 2 && xl >= p.xo[k + 1]) k++;
    ycut[i] = S.sukne[k].top(xl);
  }
  return { p, L, R, kr, ycut };
}

// ---------------------------------------------------------------------------------------------------------------------------
export function postavStrom(S, W, H, obj, h0, pevny, pal) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const geo = geoStromu(obj, h0), p = geo.p;
  const X = (x) => x * S, Y = (y) => H - y * S, lw = (u) => Math.max(1, u * S);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const lights = [];
  const snih = (pal && pal.sA) || '#ffffff', snihS = (pal && pal.sB) || '#d7e8fa';

  // ---- tmavé tělo (vnitřní stín mezi patry) ----
  g.beginPath(); g.moveTo(X(p.xo[0] - 0.5), Y(p.G0 - 0.5));
  for (let i = Math.floor(p.xo[0] / DX); i <= Math.ceil((160 - p.xo[0]) / DX); i++) g.lineTo(X(i * DX), Y(Math.max(p.G0, pevny[i] - 0.2)));
  g.lineTo(X(160 - p.xo[0] + 0.5), Y(p.G0 - 0.5)); g.closePath(); g.fillStyle = ZEL.hluboka; g.fill();

  // ---- kmen (vykukuje jen mezi dárky) ----
  {
    const x0 = 77.3, x1 = 82.7, y0 = p.G0 - 0.5, y1 = p.G0 + 5;
    g.beginPath(); g.moveTo(X(x0), Y(y0)); g.lineTo(X(x0 + 0.4), Y(y1)); g.lineTo(X(x1 - 0.4), Y(y1)); g.lineTo(X(x1), Y(y0)); g.closePath();
    g.fillStyle = '#8a5530'; g.fill();
    g.save(); g.clip(); g.fillStyle = '#6a3f22'; g.fillRect(X(80.4), Y(y1), X(3), (y1 - y0) * S);
    g.strokeStyle = 'rgba(40,20,8,0.5)'; g.lineWidth = lw(0.1);
    for (let i = 0; i < 4; i++) { const xx = x0 + 0.9 + i * 1.2; g.beginPath(); g.moveTo(X(xx), Y(y0)); g.lineTo(X(xx + 0.15), Y(y1)); g.stroke(); }
    g.restore();
  }

  // ---- sukně: obrys (polygon v levých souřadnicích; pravá strana zrcadlem plátna) ----
  const zrc = (sd) => { if (sd > 0) g.setTransform(-1, 0, 0, 1, X(160), 0); else g.setTransform(1, 0, 0, 1, 0, 0); };
  // spodní okraj sukně: velké převislé laloky větví (~6 u) a v každém drobné zuby jehličí; body od osy (x0) ven ke špičce (x1)
  const spodek = (x0, x1, yb, wl, mala) => {
    const len = Math.abs(x1 - x0), n = Math.max(1, Math.round(len / wl)), w = (x1 - x0) / n, pts = [], hl = mala ? 0.8 : 1.35;
    for (let j = 0; j < n; j++) {
      const xa = x0 + j * w, last = j === n - 1, m = Math.max(3, Math.round(Math.abs(w) / (mala ? 0.75 : 0.9)));
      for (let q = 0; q <= m; q++) {
        if (q === 0 && j > 0) continue;
        const t = q / m, x = xa + w * t, tt = Math.pow(t, 0.75);           // nejnižší bod laloku posunutý ven (větev převisá)
        let y = yb(x) + hl * (1 - Math.pow(Math.sin(Math.PI * tt), 0.8));
        if (last && t > 0.5) y = Math.min(y, yb(x) + hl * (1 - t) * 1.2);  // poslední lalok končí špičkou
        pts.push([x, y, q % 2 === 1 && q < m]);                              // liché body = zub dolů
      }
    }
    pts[pts.length - 1] = [x1, yb(x1), false];
    return pts;
  };
  const zubyCesta = (x0, x1, yb, wl, mala) => {
    const pts = spodek(x0, x1, yb, wl, mala);
    for (let i = 1; i < pts.length; i++) { const q = pts[i], pr = pts[i - 1]; if (q[2]) g.quadraticCurveTo(X((pr[0] + q[0]) / 2), Y(Math.max(pr[1], q[1]) + 0.1), X(q[0]), Y(q[1] - 0.42)); else g.quadraticCurveTo(X((pr[0] + q[0]) / 2 + (q[0] - pr[0]) * 0.2), Y(pr[1] - 0.2), X(q[0]), Y(q[1])); }
    return pts;
  };
  const cestaSukne = (s, posun) => { // od osy dole po zubech ven ke špičce → čelem nahoru → vrškem zpět k ose (fill uzavře osou, stroke ne)
    const o = posun || [0, 0];
    g.save(); g.translate(X(o[0]), -o[1] * S);
    g.beginPath();
    g.moveTo(X(80.02), Y(s.yb(80) + (s.mala ? 0.8 : 1.35)));
    zubyCesta(80.02, s.xTip, s.yb, s.lalok || 6.4, s.mala);
    for (let i = 1; i < s.front.length; i++) g.lineTo(X(s.front[i][0]), Y(s.front[i][1]));
    for (const q of s.hrana) g.lineTo(X(q[0]), Y(q[1]));
    g.restore();
  };
  const obrysSukne = (s) => { cestaSukne(s); g.lineWidth = lw(0.17); g.strokeStyle = INK; g.stroke(); };
  // vnitřek: tři vrstvy jehličí s obloučky (vrstvy symetricky od osy, ať na sebe strany navazují), čárky jehličí, lem
  const vnitrek = (s, rnd) => {
    const x0 = Math.min(s.xTip, s.front[s.front.length - 1][0]) - 1, topF = (xl) => (xl < s.xs ? s.front[s.front.length - 1][1] : s.top(xl));
    g.fillStyle = ZEL.svetla; g.fillRect(X(x0), Y(s.Pk + p.LIPP + 1), X(81) - X(x0), (s.Pk + p.LIPP + 1 - s.ybOut + 4) * S);
    const vrstvy = [[0.66, ZEL.stred, 4.4], [0.38, ZEL.tmava, 3.4], [0.14, ZEL.hluboka, 2.6]];
    for (const v of vrstvy) {
      const yf = (xl) => s.yb(xl) + v[0] * Math.max(1.5, topF(xl) - s.yb(xl));
      const n = Math.max(1, Math.ceil((80 - x0) / v[2]));
      g.beginPath(); g.moveTo(X(80.02), Y(yf(80)));
      for (let j = 0; j < n; j++) { const xa = 80 - j * v[2], xb = xa - v[2], m = (xa + xb) / 2; g.quadraticCurveTo(X(m), Y(yf(m) - 1.25), X(xb), Y(yf(xb))); }
      g.lineTo(X(x0 - 2), Y(s.ybOut - 3)); g.lineTo(X(80.02), Y(s.ybOut - 3)); g.closePath();
      g.fillStyle = v[1]; g.fill();
      // jehličí na obloučcích vrstvy nad touto hranou: krátké čárky dolů-ven
      g.strokeStyle = v[0] > 0.5 ? ZEL.jehla : ZEL.jehlaS; g.lineWidth = lw(0.1);
      g.beginPath();
      for (let j = 0; j < n; j++) {
        const xa = 80 - j * v[2], m = xa - v[2] / 2, yy = yf(m) - 0.9;
        for (let q = -1; q <= 1; q++) { const bx = m + q * v[2] * 0.26, by = yy + 0.75 + Math.abs(q) * -0.25; g.moveTo(X(bx), Y(by)); g.lineTo(X(bx - 0.35 - q * 0.1), Y(by - 0.75)); }
      }
      g.stroke();
      // světlý lem (měsíc shora): tenký oblouček na horní straně každého laloku spodní vrstvy
      g.strokeStyle = 'rgba(111,214,160,0.55)'; g.lineWidth = lw(0.12);
      g.beginPath();
      for (let j = 0; j < n; j++) { const xa = 80 - j * v[2], xb = xa - v[2], m = (xa + xb) / 2; g.moveTo(X(xa - v[2] * 0.2), Y(yf(xa) - 0.05)); g.quadraticCurveTo(X(m + v[2] * 0.1), Y(yf(m) - 0.55), X(m - v[2] * 0.05), Y(yf(m) - 0.62)); }
      g.stroke();
    }
    // páteře převislých větví: z vnitřku dolů do každého velkého laloku, s jehličím do stromečku
    {
      const wl = s.lalok || 6.4, len = 80.02 - s.xTip, n = Math.max(1, Math.round(len / wl)), w = -len / n;
      for (let j = 0; j < n; j++) {
        const xa = 80.02 + j * w, xb = xa + w * 0.4, yb0 = s.yb(xb) + 0.55, x0s = xb - w * 0.55, yt0 = s.yb(x0s) + 0.82 * Math.max(1.5, topF(x0s) - s.yb(x0s));
        if (yt0 - yb0 < 1.2) continue;
        const cx = xb - w * 0.45, cy = yt0 - 0.15 * (yt0 - yb0);
        const P = (t) => [(1 - t) * (1 - t) * x0s + 2 * t * (1 - t) * cx + t * t * xb, (1 - t) * (1 - t) * yt0 + 2 * t * (1 - t) * cy + t * t * yb0];
        g.beginPath(); for (let t = 0; t <= 1.0001; t += 0.1) { const q = P(t); if (t === 0) g.moveTo(X(q[0]), Y(q[1])); else g.lineTo(X(q[0]), Y(q[1])); }
        g.strokeStyle = 'rgba(10,58,36,0.55)'; g.lineWidth = lw(0.16); g.stroke();
        g.beginPath();
        for (let t = 0.08; t < 0.97; t += 0.075) {
          const q = P(t), q2 = P(t + 0.02), dx = q2[0] - q[0], dy = q2[1] - q[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nl = 0.75 * (1 - t * 0.45);
          for (const sg of [-1, 1]) { const nx = -uy * sg, ny = ux * sg; g.moveTo(X(q[0]), Y(q[1])); g.lineTo(X(q[0] + (ux * 0.7 + nx * 0.7) * nl), Y(q[1] + (uy * 0.7 + ny * 0.7) * nl)); }
        }
        g.strokeStyle = 'rgba(12,64,40,0.42)'; g.lineWidth = lw(0.09); g.stroke();
      }
    }
    // jehličí ve světlé vrstvě nahoře
    g.strokeStyle = ZEL.jehla; g.lineWidth = lw(0.09); g.beginPath();
    for (let xl = x0 + 0.6; xl < 80; xl += 1.35) {
      const yt = topF(xl) - 0.7 - rnd() * 0.5, yy = Math.max(s.yb(xl) + 0.64 * (topF(xl) - s.yb(xl)) + 0.5, yt - 1.6);
      if (yy > yt) continue;
      g.moveTo(X(xl), Y(yt)); g.lineTo(X(xl - 0.45), Y(yt - 0.7));
      g.moveTo(X(xl + 0.6), Y(yy + 0.6)); g.lineTo(X(xl + 0.2), Y(yy - 0.1));
    }
    g.stroke();
  };

  // sněhová čepice na zahnuté špičce větve (zůstává v kresbě, i když herní sníh sklouzne nebo ho někdo sestřelí)
  const capka = (s) => {
    const xp = s.xc + p.CL, xa = xp - 2.2, xb = xp + p.WI * 0.8;
    const hor = (x) => { const u = (x - xa) / (xb - xa), b = Math.sin(Math.PI * Math.min(1, Math.max(0, u))); return s.top(x) + 1.25 * Math.pow(b, 0.6) + 0.08; };
    const dol = (x) => s.top(x) - 0.3 - 0.45 * Math.pow(Math.max(0, Math.sin((x - xa) * 2.6)), 3) * (x > xa + 0.3 && x < xb - 0.3 ? 1 : 0);
    g.beginPath(); g.moveTo(X(xa), Y(s.top(xa)));
    for (let x = xa; x <= xb + 1e-6; x += 0.1) g.lineTo(X(x), Y(hor(x)));
    for (let x = xb; x >= xa - 1e-6; x -= 0.1) g.lineTo(X(x), Y(dol(x)));
    g.closePath(); g.fillStyle = snih; g.fill();
    g.save(); g.clip(); g.beginPath(); for (let x = xa; x <= xb + 1e-6; x += 0.1) g.lineTo(X(x), Y(dol(x) + 0.35)); for (let x = xb; x >= xa - 1e-6; x -= 0.1) g.lineTo(X(x), Y(dol(x) - 0.5)); g.closePath(); g.fillStyle = snihS; g.fill(); g.restore();
    g.lineWidth = lw(0.13); g.strokeStyle = INK;
    g.beginPath(); g.moveTo(X(xa), Y(s.top(xa))); for (let x = xa; x <= xb + 1e-6; x += 0.1) g.lineTo(X(x), Y(hor(x))); g.stroke();
    g.beginPath(); for (let x = xa; x <= xb + 1e-6; x += 0.1) { if (x === xa) g.moveTo(X(x), Y(dol(x))); else g.lineTo(X(x), Y(dol(x))); } g.lineWidth = lw(0.1); g.stroke();
  };
  const rnd = mkRnd(4242);
  const stinSukne = (s) => { cestaSukne(s, [0.22, -0.6]); g.fillStyle = 'rgba(4,26,18,0.5)'; g.fill(); };
  for (let k = 0; k < 3; k++) {
    for (const st of [geo.L, geo.R]) { zrc(st.sd); stinSukne(st.sukne[k]); }
    for (const st of [geo.L, geo.R]) {
      const s = st.sukne[k];
      zrc(st.sd);
      cestaSukne(s); g.save(); g.clip(); vnitrek(s, rnd); g.restore();
      obrysSukne(s);
      capka(s);
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);

  // ---- koruna ----
  const kr = geo.kr;
  for (let j = 0; j < kr.rady.length; j++) {
    const r = kr.rady[j];
    for (const sd of [-1, 1]) {
      zrc(sd);
      const w = sd < 0 ? kr.wL : kr.wR, wb = w(r.yb) + 0.95, wt = r.vrch ? 0 : w(r.yt) + 0.3;
      const ybF = () => r.yb, xTip = 80 - wb;
      const front = [[xTip, r.yb]];
      for (let t = 0.08; t <= 1.0001; t += 0.08) { const y = r.yb + (r.yt - r.yb) * t, ww = r.vrch && t > 0.999 ? 0 : w(y) + 0.3 + (1 - t) * (1 - t) * 0.65; front.push([80 - ww, y]); }
      const s = { front, hrana: r.vrch ? [[80, kr.tip + 0.25]] : [[80 - wt, r.yt], [80, r.yt]], yb: ybF, xTip, xs: 80 - wt, top: () => r.yt, Pk: r.yt, ybOut: r.yb, lalok: 3.6, mala: true };
      cestaSukne(s, [0.2, -0.5]); g.fillStyle = 'rgba(4,26,18,0.5)'; g.fill();
      cestaSukne(s); g.save(); g.clip();
      g.fillStyle = ZEL.svetla; g.fillRect(X(xTip - 1), Y(r.yt + 1), X(82) - X(xTip - 1), (r.yt - r.yb + 4) * S);
      for (const v of [[0.5, ZEL.stred, 2.2], [0.2, ZEL.tmava, 1.8]]) {
        const yf = r.yb + v[0] * (r.yt - r.yb) * (r.vrch ? 0.6 : 1), n = Math.ceil((80 - xTip + 1) / v[2]);
        g.beginPath(); g.moveTo(X(80.02), Y(yf));
        for (let q = 0; q < n; q++) { const xa = 80 - q * v[2], xb = xa - v[2]; g.quadraticCurveTo(X((xa + xb) / 2), Y(yf - 1.0), X(xb), Y(yf)); }
        g.lineTo(X(xTip - 2), Y(r.yb - 3)); g.lineTo(X(80.02), Y(r.yb - 3)); g.closePath(); g.fillStyle = v[1]; g.fill();
      }
      g.restore();
      obrysSukne(s);
      // sníh na koruně: malé čepičky na špičkách větví řady (sníh je v kresbě koruny)
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
  }
  // sněhové čepičky na koruně (obě strany, mimo baňky na boku koruny)
  {
    const cap = (x, y, w) => { g.beginPath(); g.moveTo(X(x - w), Y(y)); g.quadraticCurveTo(X(x - w * 0.6), Y(y + 0.75), X(x), Y(y + 0.7)); g.quadraticCurveTo(X(x + w * 0.7), Y(y + 0.7), X(x + w), Y(y - 0.05)); g.quadraticCurveTo(X(x + w * 0.3), Y(y - 0.45), X(x - w), Y(y)); g.closePath(); g.fillStyle = snih; g.fill(); g.lineWidth = lw(0.1); g.strokeStyle = INK; g.stroke(); };
    for (const r of kr.rady) {
      if (r.vrch) continue;
      cap(80 - kr.wL(r.yt) - 0.1, r.yt - 0.05, 1.05); cap(80 + kr.wR(r.yt) + 0.1, r.yt - 0.05, 1.05);
    }
    cap(80, kr.tip - 0.2, 0.9);
  }

  // ---- zlatá špice na vrcholu (zůstane, i když hvězdu někdo sestřelí) ----
  {
    const y0 = kr.tip - 0.4, y1 = kr.tip + 2.3;
    g.beginPath(); g.moveTo(X(79.35), Y(y0)); g.quadraticCurveTo(X(79.5), Y(y0 + 1.2), X(80), Y(y1)); g.quadraticCurveTo(X(80.5), Y(y0 + 1.2), X(80.65), Y(y0)); g.closePath();
    g.fillStyle = '#ffc93c'; g.fill(); g.lineWidth = lw(0.12); g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.arc(X(80), Y(y0 + 0.75), 0.42 * S, 0, 6.2832); g.fillStyle = '#e8a91c'; g.fill(); g.stroke();
  }

  // ---- ozdoby na sukních ----
  const bulb = (x, y, ci) => { // žárovka v cache (svítivá svatozář se přidává za běhu)
    g.save(); g.translate(X(x), Y(y)); g.rotate((ci % 2 ? -1 : 1) * 0.25);
    g.fillStyle = '#3b4a3c'; g.fillRect(-0.18 * S, -0.62 * S, 0.36 * S, 0.3 * S);
    g.beginPath(); g.ellipse(0, 0, 0.3 * S, 0.42 * S, 0, 0, 6.2832); g.fillStyle = SVETLA_BARVY[ci]; g.fill();
    g.lineWidth = lw(0.07); g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.ellipse(-0.1 * S, -0.12 * S, 0.08 * S, 0.15 * S, 0, 0, 6.2832); g.fillStyle = 'rgba(255,255,255,0.85)'; g.fill();
    g.restore();
  };
  const banka = (x, y, r, col, druh) => {
    g.strokeStyle = 'rgba(34,48,90,0.75)'; g.lineWidth = lw(0.06); g.beginPath(); g.moveTo(X(x), Y(y + r + 0.9)); g.lineTo(X(x), Y(y + r)); g.stroke();
    g.fillStyle = '#ffc93c'; g.strokeStyle = INK; g.lineWidth = lw(0.07);
    g.fillRect(X(x - r * 0.32), Y(y + r * 1.18), r * 0.64 * S, r * 0.32 * S); g.strokeRect(X(x - r * 0.32), Y(y + r * 1.18), r * 0.64 * S, r * 0.32 * S);
    g.beginPath(); g.arc(X(x), Y(y), r * S, 0, 6.2832); g.fillStyle = col; g.fill();
    g.save(); g.clip();
    g.fillStyle = 'rgba(20,30,70,0.25)'; g.beginPath(); g.arc(X(x + r * 0.45), Y(y - r * 0.45), r * 0.95 * S, 0, 6.2832); g.fill();
    if (druh === 1) { g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = lw(r * 0.18); g.beginPath(); g.moveTo(X(x - r), Y(y + r * 0.1)); g.quadraticCurveTo(X(x), Y(y - r * 0.35), X(x + r), Y(y + r * 0.1)); g.stroke(); }
    if (druh === 2) { g.fillStyle = 'rgba(255,255,255,0.75)'; for (const d of [[-0.45, 0.2], [0.1, -0.35], [0.45, 0.35], [-0.05, 0.55]]) { g.beginPath(); g.arc(X(x + d[0] * r), Y(y + d[1] * r), r * 0.13 * S, 0, 6.2832); g.fill(); } }
    g.restore();
    g.beginPath(); g.arc(X(x), Y(y), r * S, 0, 6.2832); g.lineWidth = lw(0.1); g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.ellipse(X(x - r * 0.38), Y(y + r * 0.4), r * 0.17 * S, r * 0.28 * S, -0.7, 0, 6.2832); g.fillStyle = 'rgba(255,255,255,0.9)'; g.fill();
  };
  const hul = (x, y, s) => { // cukrová hůl visí háčkem nahoře
    const path = () => { g.beginPath(); g.moveTo(X(x), Y(y - 2.6 * s)); g.lineTo(X(x), Y(y)); g.arc(X(x - 0.75 * s), Y(y), 0.75 * s * S, 0, -Math.PI, true); };
    path(); g.strokeStyle = INK; g.lineWidth = lw(0.62 * s); g.stroke();
    path(); g.strokeStyle = '#ffffff'; g.lineWidth = lw(0.42 * s); g.stroke();
    path(); g.save(); g.setLineDash([0.32 * s * S, 0.36 * s * S]); g.strokeStyle = '#e0352b'; g.lineWidth = lw(0.42 * s); g.stroke(); g.restore();
  };
  const pernik = (x, y, s) => { // perníček na nitce
    g.strokeStyle = 'rgba(34,48,90,0.75)'; g.lineWidth = lw(0.06); g.beginPath(); g.moveTo(X(x), Y(y + 1.5 * s)); g.lineTo(X(x), Y(y + 0.9 * s)); g.stroke();
    g.save(); g.translate(X(x), Y(y)); g.scale(s * S, s * S);
    g.beginPath(); g.arc(0, -0.55, 0.38, 0, 6.2832);
    g.moveTo(-0.32, -0.2); g.lineTo(-0.78, -0.05); g.lineTo(-0.72, 0.2); g.lineTo(-0.28, 0.1); g.lineTo(-0.4, 0.82); g.lineTo(-0.12, 0.88); g.lineTo(0, 0.45);
    g.lineTo(0.12, 0.88); g.lineTo(0.4, 0.82); g.lineTo(0.28, 0.1); g.lineTo(0.72, 0.2); g.lineTo(0.78, -0.05); g.lineTo(0.32, -0.2); g.closePath();
    g.fillStyle = '#c47a3a'; g.fill(); g.lineWidth = 0.08; g.strokeStyle = INK; g.stroke();
    g.fillStyle = '#ffffff'; for (const d of [[-0.13, -0.6], [0.13, -0.6], [0, 0.0], [0, 0.25]]) { g.beginPath(); g.arc(d[0], d[1], 0.06, 0, 6.2832); g.fill(); }
    g.strokeStyle = '#ffffff'; g.lineWidth = 0.06; g.beginPath(); g.arc(0, -0.5, 0.16, 0.3, Math.PI - 0.3); g.stroke();
    g.restore();
  };
  const slama = (x, y, s) => { // slaměná hvězdička (osm paprsků, červená vázanka)
    g.strokeStyle = 'rgba(34,48,90,0.75)'; g.lineWidth = lw(0.06); g.beginPath(); g.moveTo(X(x), Y(y + 1.6 * s)); g.lineTo(X(x), Y(y + 0.95 * s)); g.stroke();
    g.save(); g.translate(X(x), Y(y)); g.scale(s * S, s * S);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, L = i % 2 ? 0.7 : 1.0; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.strokeStyle = INK; g.lineWidth = 0.26; g.stroke(); g.strokeStyle = '#f2d27a'; g.lineWidth = 0.14; g.stroke(); }
    g.beginPath(); g.arc(0, 0, 0.18, 0, 6.2832); g.fillStyle = '#e0352b'; g.fill(); g.lineWidth = 0.06; g.strokeStyle = INK; g.stroke();
    g.restore();
  };
  const oblouk = (xa, ya, xb, yb, sag) => (t) => [xa + (xb - xa) * t, ya + (yb - ya) * t - sag * 4 * t * (1 - t)];
  const kresliOblouk = (f, barva, sirka) => {
    g.beginPath(); for (let t = 0; t <= 1.0001; t += 0.05) { const q = f(t); if (t === 0) g.moveTo(X(q[0]), Y(q[1])); else g.lineTo(X(q[0]), Y(q[1])); }
    if (barva === 'zlato') { g.strokeStyle = INK; g.lineWidth = lw(sirka + 0.12); g.stroke(); g.strokeStyle = '#ffc93c'; g.lineWidth = lw(sirka); g.stroke(); g.save(); g.setLineDash([0.12 * S, 0.42 * S]); g.strokeStyle = '#fff3b8'; g.lineWidth = lw(sirka * 0.55); g.stroke(); g.restore(); }
    else { g.strokeStyle = barva; g.lineWidth = lw(sirka); g.stroke(); }
  };
  // cíle (baňky na stromě) – ozdoby se jim vyhnou
  const cile = obj.cileXY || [];
  const volno = (x, y, r) => cile.every((q) => Math.abs(q[0] - x) > r + 2.2 || Math.abs(q[1] - y) > r + 2.6);
  let li = 0, bi = 0;
  for (const st of [geo.L, geo.R]) {
    const rd = mkRnd(st.sd < 0 ? 91 : 173), wx = (xl) => (st.sd < 0 ? xl : 160 - xl);
    for (const s of st.sukne) {
      const xF = s.xr + 3.2, topIn = s.Pk;
      // světelný řetěz: háčky po ~7 u těsně pod hranou větve
      const hz = Math.max(1, Math.round((80 - xF) / 7.2)), wz = (80 - xF) / hz;
      for (let j = 0; j < hz; j++) {
        const xa = xF + j * wz, xb = xa + wz, ya = s.top(xa) - 1.25 - (xa < s.xc + 2 ? 0.4 : 0), yb2 = s.top(xb) - 1.25, f = oblouk(xa, ya, xb, yb2, 1.25);
        g.setTransform(1, 0, 0, 1, 0, 0);
        const fw = (t) => { const q = f(t); return [wx(q[0]), q[1]]; };
        kresliOblouk(fw, 'rgba(18,40,28,0.9)', 0.1);
        const nb = Math.max(2, Math.round(wz / 1.55));
        for (let q = 0; q < nb; q++) { const t = (q + 0.5) / nb, pt = fw(t); const ci = (li + (st.sd > 0 ? 2 : 0)) % 4; lights.push({ x: pt[0], y: pt[1] - 0.25, c: ci, ph: rd() }); bulb(pt[0], pt[1] - 0.25, ci); li++; }
      }
      // zlatá girlanda o patro níž, posunutá o půl háčku; baňky na háčcích
      const yG = (xl) => s.top(xl) - 3.5, okG = (xl) => yG(xl) - 1.9 > s.yb(xl) + 0.4;
      const hg = Math.max(1, Math.round((80 - xF) / 9)), wg = (80 - xF) / hg;
      for (let j = 0; j < hg; j++) {
        const xa = xF + (j + 0.5) * wg - wg * 0.5, xb = Math.min(80, xa + wg);
        if (!okG(xa) || !okG(xb) || !okG((xa + xb) / 2)) continue;
        const f = oblouk(xa, yG(xa), xb, yG(xb), 1.4), fw = (t) => { const q = f(t); return [wx(q[0]), q[1]]; };
        kresliOblouk(fw, 'zlato', 0.26);
      }
      for (let j = 0; j <= hg; j++) {
        const xl = xF + j * wg; if (xl > 79.3) continue;
        const r = 0.85 + rd() * 0.25, y = yG(xl) - 0.35 - r;
        if (y - r < s.yb(xl) + 0.5 || !volno(wx(xl), y, r)) continue;
        banka(wx(xl), y, r, BANKY[(bi + (st.sd > 0 ? 3 : 0)) % BANKY.length], bi % 3); bi++;
      }
      // cukrová hůl, perníček, slaměná hvězdička mezi háčky
      const mez = []; for (let j = 0; j < hg; j++) mez.push(xF + (j + 0.5) * wg);
      mez.forEach((xl, j) => {
        const y = yG(xl) - 1.4, druh = (j + s.k + (st.sd > 0 ? 1 : 0)) % 3;
        if (y - 1.6 < s.yb(xl) + 0.3 || !volno(wx(xl), y, 1.2)) return;
        if (druh === 0) hul(wx(xl), y + 0.9, 0.8); else if (druh === 1) pernik(wx(xl), y, 1.05); else slama(wx(xl), y, 0.85);
      });
    }
  }
  // koruna: světelný řetěz přes každou řadu a pár baněk
  {
    const rd = mkRnd(555);
    kr.rady.forEach((r, j) => {
      const y = r.yb + (r.yt - r.yb) * (r.vrch ? 0.35 : 0.55), wl = kr.wL(y) - 0.6, wr = kr.wR(y) - 0.6;
      if (wl < 1.2 || wr < 1.2) return;
      const f = oblouk(80 - wl, y + 0.4, 80 + wr, y + 0.4, 0.9);
      kresliOblouk(f, 'rgba(18,40,28,0.9)', 0.1);
      const nb = Math.max(2, Math.round((wl + wr) / 1.6));
      for (let q = 0; q < nb; q++) { const pt = f((q + 0.5) / nb), ci = (li + j) % 4; lights.push({ x: pt[0], y: pt[1] - 0.25, c: ci, ph: rd() }); bulb(pt[0], pt[1] - 0.25, ci); li++; }
      if (!r.vrch) { const yb = r.yb + (r.yt - r.yb) * 0.22; for (const xx of [80 - (kr.wL(yb) - 1.6) * 0.45, 80 + (kr.wR(yb) - 1.6) * 0.45]) if (volno(xx, yb, 0.75)) { banka(xx, yb, 0.72, BANKY[(bi++) % BANKY.length], 0); } }
    });
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  return { cv: c, lights, ycut: geo.ycut, geo, snih, snihS };
}

// výška závěje u paty stromu (vizuální zem pod korunou); mimo půdorys null
export function zavej(geo, x) {
  const p = geo.p, a = p.xo[0] - 1.2, b = 160 - p.xo[0] + 1.2;
  if (x < a || x > b) return null;
  return p.G0 + 1.55 + 0.4 * Math.sin(x * 0.63 + 0.4) + 0.22 * Math.sin(x * 1.7 + 1.3);
}

// svatozáře světýlek: [barva] → plátno s měkkou září (kreslí se s 'lighter') a jasným jádrem
export function spriteSvetel(S) {
  const R = Math.max(4, Math.round(1.5 * S)), out = [];
  for (let c = 0; c < SVETLA_BARVY.length; c++) {
    const sz = R * 2 + 2, cv = document.createElement('canvas'); cv.width = sz; cv.height = sz;
    const g = cv.getContext('2d'), m = sz / 2;
    const col = [[255, 90, 70], [255, 214, 90], [110, 190, 255], [255, 130, 200]][c];
    const gr = g.createRadialGradient(m, m, 0, m, m, R);
    gr.addColorStop(0, 'rgba(255,250,235,0.95)'); gr.addColorStop(0.16, 'rgba(' + col.join(',') + ',0.75)'); gr.addColorStop(0.45, 'rgba(' + col.join(',') + ',0.22)'); gr.addColorStop(1, 'rgba(' + col.join(',') + ',0)');
    g.fillStyle = gr; g.fillRect(0, 0, sz, sz);
    out.push(cv);
  }
  return out;
}
