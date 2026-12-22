// Čisté rozvržení jmenovek nad zvířátky (bez DOM, testovatelné v Node). Návrhový prostor 1280×720.
import { N, DX, heightAt } from './fyzika.js';

export const LIFT_U = 11;
const VYS_ZVIRE = { 2: 12.6, 6: 12.4, 5: 10.2, 1: 10.8, 9: 10.2 };
const CIL_VYSKA = { hvezda: 3.8, banka: 2.4, darek: 4.6, snehulak: 10.2, krmelec: 6.6, stromek: 9.6, zvonek: 3.2 };

// měřítko světa tak, aby nejvyšší věci nelezly pod horní HUD
export function fitK(h, pevny, objekty, cile, mista) {
  let k = 1;
  if (!h) return k;
  const lim = (x) => { const d = x * 8; return d > 350 && d < 930 ? 120 : 98; };
  const need = (x, top) => { if (top <= 1) return; const kk = (632 - lim(x)) / (top * 8); if (kk < k) k = kk; };
  for (let x = 0; x <= 160; x += 2) {
    let top = heightAt(h, x);
    if (pevny) top = Math.max(top, pevny[Math.min(N - 1, Math.round(x / DX))] || 0);
    need(x, top + 1);
  }
  for (const o of objekty || []) {
    if (o.typ === 'smrk') need(o.x, o.y + o.vyska + 0.5);
    else if (o.typ === 'chalupa') need(o.x, o.y + 17);
  }
  for (const c of cile || []) need(c.x, c.y + (CIL_VYSKA[c.typ] || 4));
  for (const m of mista || []) { need(m.x - 3, m.y + 11); need(m.x + 3, m.y + 11); }
  return Math.max(0.78, Math.min(1, k));
}

export function hudRects(faze) {
  return faze === 'hra' ? [[0, 0, 360, 112], [350, 0, 930, 118], [1050, 0, 1280, 84], [0, 628, 1280, 700]] : faze === 'lobby' ? [[0, 0, 1280, 110], [30, 128, 330, 465], [940, 120, 1280, 670], [330, 568, 950, 650]] : [];
}
const hit = (r1, r2) => r1[0] < r2[2] && r1[2] > r2[0] && r1[1] < r2[3] && r1[3] > r2[1];

// ents: [{pid, x, y, zv, jmeno, robot, dead, tah, hop, sink}] (x, y ve světových jednotkách); vrací tags s polohou {x, y, w, h, vis, pd}
export function sestavJmenovky(ents, k, faze, vitez, real, prekazky) {
  real = real || {}; prekazky = prekazky || [];
  const dx = (x) => 640 + (x * 8 - 640) * k, dy = (y) => 720 - LIFT_U * 8 - y * 8 * k;
  const tags = [], zrect = [];
  for (const e of ents) {
    const top = VYS_ZVIRE[e.zv] || 10.0, hop = e.hop || 0, sink = e.sink || 0;
    const rr = real[e.pid];
    zrect.push(rr ? [rr[0] - 3, rr[1] - 3, rr[2] + 3, rr[3] + 3] : [dx(e.x) - 4.4 * 8 * k, dy(e.y + top + hop - sink), dx(e.x) + 4.4 * 8 * k, dy(e.y - 0.4 - sink)]);
    const jm = e.jmeno || '';
    const t = { pid: e.pid, x: dx(e.x), y0: dy(e.y + top + 0.8 + hop - sink), yf: dy(e.y - 0.8) + 30, w: e.tw ? e.tw + 4 : Math.min(170, 66 + jm.length * 9 + (e.robot ? 18 : 0)), h: 26, jmeno: jm, vis: true, tah: !!e.tah, robot: e.robot, dead: !!e.dead };
    t.yb = (rr ? Math.max(rr[3] - 3, dy(e.y - sink)) : dy(e.y - sink)) + 5 + 7 + t.h;
    if (rr) t.y0 = rr[1] - 5;
    else if (e.dead) t.y0 = dy(e.y + 7.5 - sink);
    tags.push(t);
  }
  if (faze === 'konec') for (const t of tags) if (t.pid !== vitez) t.vis = false;
  const HR = hudRects(faze), placed = [];
  tags.sort((a, b) => a.x - b.x);
  for (const t of tags) {
    let ok = false;
    // pod = tag pod zvířetem (špička nahoru), jinak nad ním (špička dolů); obdélník zahrnuje špičku
    const tryAt = (y, d, pod) => {
      const x0 = Math.max(16, Math.min(1264 - t.w, t.x + d - t.w / 2)), r = [x0, y - t.h - (pod ? 7 : 0), x0 + t.w, y + (pod ? 0 : 7)];
      if (r[1] < 6 || r[3] > 716 || HR.some((q) => hit(r, q)) || placed.some((q) => hit(r, q)) || zrect.some((q) => hit(r, q)) || prekazky.some((q) => hit(r, q))) return false;
      t.rx = x0 + t.w / 2; t.y = y; t.pd = t.x - t.rx; t.pod = !!pod; placed.push(r); return true;
    };
    const DS = [0, -14, 14, -28, 28, -42, 42, -56, 56, -84, 84, -112, 112, -140, 140];
    const pods = (lifts) => { for (const lift of lifts) for (const d of DS) if (tryAt(t.yb + lift, d, true)) return true; return false; };
    const nad = (lifts) => { for (const lift of lifts) for (const d of DS) if (tryAt(t.y0 - lift, d, false)) return true; return false; };
    // nejblíž pod zvířetem (malé posuny do stran a nejvýš ~36 px níž), pak nad hlavou, teprve potom dál
    ok = pods([0, 12, 24, 36]) || nad([0, 12, 24, 48]) || pods([48, 72, 96]) || nad([72, 96, 120]);
    if (!ok) for (const lift of [28, 56, 84, 112]) { for (const d of [-100, 100, -128, 128, -156, 156]) if (tryAt(t.y0 + lift, d, false)) { ok = true; break; } if (ok) break; }
    if (!ok) ok = tryAt(t.yf, 0, false) || tryAt(t.yf + 28, 0, false) || tryAt(t.yf - 30, 0, false) || tryAt(t.yf - 60, 0, false);
    if (!ok) t.vis = false; else t.x = t.rx;
  }
  return { tags, zrect, hud: HR };
}

// kontrola: vrací seznam kolizí viditelných jmenovek (mezi sebou, se zvířaty, s HUD)
export function kolizeJmenovek(res) {
  const out = [], v = res.tags.filter((t) => t.vis), R = (t) => [t.x - t.w / 2, t.y - t.h - (t.pod ? 7 : 0), t.x + t.w / 2, t.y + (t.pod ? 0 : 7)];
  for (let i = 0; i < v.length; i++) {
    const a = R(v[i]);
    for (let j = i + 1; j < v.length; j++) if (hit(a, R(v[j]))) out.push('jmenovka ' + v[i].jmeno + ' x ' + v[j].jmeno);
    res.zrect.forEach((q, k) => { if (hit(a, q)) out.push('jmenovka ' + v[i].jmeno + ' x zvíře ' + k); });
    res.hud.forEach((q) => { if (hit(a, q)) out.push('jmenovka ' + v[i].jmeno + ' x HUD'); });
    if (a[0] < 0 || a[2] > 1280 || a[1] < 0) out.push('jmenovka ' + v[i].jmeno + ' mimo obraz');
  }
  return out;
}
