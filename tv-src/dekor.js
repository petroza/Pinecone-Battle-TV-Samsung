// Šišková bitva – usazení kulis a cílů podle KONEČNÉHO terénu (čistá logika, bez DOM). Pozor: cíl esbuild chrome63 – žádné ?. ?? ani class fields.
// Pravidla majitele: nic se nevznáší, strom nikdy na hřebeni/vrcholu ani přes hranu, sněhulák a chalupa na rovině,
// bonusové cíle se vznášejí nad poměrně rovnou zemí, nic se nepřekrývá se zvířaty, jmenovkami, bloky, rybníkem ani s jiným objektem.
import { W, DX, heightAt } from './fyzika.js';

// rozpětí terénu (max − min) pod šířkou ±pol kolem x
export function rozptylTer(h, x, pol) {
  let lo = heightAt(h, x - pol), hi = lo;
  const a = heightAt(h, x + pol); if (a < lo) lo = a; if (a > hi) hi = a;
  const i0 = Math.max(0, Math.ceil((x - pol) / DX)), i1 = Math.min(Math.floor((x + pol) / DX), h.length - 1);
  for (let i = i0; i <= i1; i++) { const v = h[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  return { lo, hi, rozdil: hi - lo };
}

// vrchol/hřeben: terén po obou stranách (±d) je nižší než pod středem o víc než `o` (strom by stál na špici)
export function jeVrchol(h, x, d, o) {
  const c = heightAt(h, x), a = heightAt(h, x - d), b = heightAt(h, x + d);
  return a < c - o && b < c - o;
}

// rovná místa: [{ x, x0, x1, rozdil, y }] – středy oken šířky minW (krok 0,5 u), kde se terén mění nejvýš o maxVar
export function rovnaMista(h, minW, maxVar) {
  const out = [], pol = minW / 2;
  for (let x = pol + 0.5; x <= W - pol - 0.5 + 1e-9; x += 0.5) {
    const t = rozptylTer(h, x, pol);
    if (t.rozdil <= maxVar) out.push({ x, x0: x - pol, x1: x + pol, rozdil: t.rozdil, y: t.lo });
  }
  return out;
}

// zakázané úseky X pro kulisy a cíle z úrovně: stanoviště zvířat, zdi, bloky, rybník (+ případně cíle)
export function zakazaneUseky(u, bloky, vcetneCilu, tesne) {
  const z = [], mm = tesne ? 0 : 1; // tesne = jen skutečný obrys (cíle si dosah police hlídají samy)
  const mista = (u && u.mista) || [];
  mista.forEach((m) => z.push({ x0: m.x - 10, x1: m.x + 10, d: 'misto' }));
  ((u && u.zdi) || []).forEach((w) => z.push({ x0: w.x - 3 * mm, x1: w.x + 3 * (w.sloupce ? w.sloupce.length : 3) + 3 * mm, d: 'zed' }));
  (bloky || []).forEach((b) => { if (!b.mrtvy) z.push({ x0: b.x - 1.1 - 3 * mm, x1: b.x + 1.1 + 3 * mm, d: 'blok' }); });
  ((u && u.objekty) || []).forEach((o) => {
    if (o.typ === 'rybnik') z.push({ x0: o.x0 - 3, x1: o.x1 + 3, d: 'rybnik' });
    else if (o.typ === 'chalupa') z.push({ x0: o.x - (o.w || 16) / 2 - 3, x1: o.x + (o.w || 16) / 2 + 3, d: 'chalupa' });
    else if (o.typ === 'smrk') z.push({ x0: o.x - 3.2 - 1.5 * mm, x1: o.x + 3.2 + 1.5 * mm, d: 'smrk' });
  });
  ((u && u.led) || []).forEach((l) => z.push({ x0: l[0] - 3, x1: l[1] + 3, d: 'led' }));
  if (vcetneCilu) ((u && u.cile) || []).forEach((c) => z.push({ x0: c.x - 6, x1: c.x + 6, d: 'cil' }));
  return z;
}
const volno = (z, x, pol) => z.every((q) => x + pol < q.x0 || x - pol > q.x1);

// temeno: po srovnání pod stromem je to nejvyšší místo v ±10 u (nebo do 1,5 u pod ním) – kulisový strom na temeni kopce nikdy
export function jeTemeno(h, x, pol) {
  let su = 0, pc = 0; for (let xx = x - pol; xx <= x + pol + 1e-9; xx += 0.25) { su += heightAt(h, xx); pc++; }
  const ys = su / pc; let mo = -1e9;
  for (let dd = pol; dd <= 10 + 1e-9; dd += 0.25) { const a = heightAt(h, x - dd), b = heightAt(h, x + dd); if (a > mo) mo = a; if (b > mo) mo = b; }
  return mo - ys < 1.5;
}

// kulisy: smrky (v 9–13 u), chalupa + stromek jen na skutečně rovných místech; co nemá rovné místo, se zahodí
export function planDekor(h, u, bloky, r, opt) {
  opt = opt || {};
  const list = [], zak = zakazaneUseky(u, bloky, true);
  const pusti = (x, pol) => volno(zak, x, pol) && list.every((d) => Math.abs(d.x - x) > (d.pol || 4) + pol + 2);
  const vyber = (mista, pol, ok) => { // náhodné z kandidátů (od náhodného začátku), první vyhovující
    if (!mista.length) return null;
    const s = (r() * mista.length) | 0;
    for (let k = 0; k < mista.length; k++) { const m = mista[(s + k * 7) % mista.length]; if (ok(m)) return m; }
    return null;
  };
  // chalupa (16 u široká) – bere se jen opravdu rovná plocha
  const ch = opt.jenSmrky ? null : vyber(rovnaMista(h, 17, 0.5), 8.5, (m) => pusti(m.x, 8.5) && !jeVrchol(h, m.x, 13, 1.5));
  if (ch) {
    list.push({ typ: 'chalupa', x: ch.x, v: 11.5, pol: 8.5, y: ch.y });
    const st = vyber(rovnaMista(h, 7, 0.35).filter((m) => Math.abs(m.x - ch.x) > 12 && Math.abs(m.x - ch.x) < 20), 3.5, (m) => pusti(m.x, 3.5) && !jeVrchol(h, m.x, 6, 1.2) && !jeTemeno(h, m.x, 3.5));
    if (st) list.push({ typ: 'stromek', x: st.x, v: 9, pol: 3.5, y: st.y });
  }
  let n = 0;
  for (let k = 0; k < (opt.pocet ? 90 : 40) && n < (opt.pocet || 4); k++) {
    const v = 9 + r() * 4, hw = Math.max(1.5, 0.2 * v), pol = hw + 0.8;
    const m = vyber(rovnaMista(h, 2 * pol, opt.pocet ? 0.45 : 0.3), pol, (q) => pusti(q.x, pol) && !jeVrchol(h, q.x, 6, 1.0) && !jeTemeno(h, q.x, pol));
    if (!m) continue;
    list.push({ typ: r() < 0.5 ? 'smrk1' : 'smrk2', x: m.x, v, pol, y: m.y }); n++;
  }
  return list;
}

// usazení cílů: sněhulák (polovina šířky 2,0) a bonusy (1,5) se z původní polohy posunou nejvýš o `max` u
// na nejrovnější okolní místo (mimo stanoviště, zdi, bloky, rybník a jiné cíle). Vrací { x, police }: police = true, když ani
// nejlepší místo není dost rovné – pak se pod cílem udělá police (vyrovnaPolice), aby stál/vznášel se nad rovinou.
export function usadCil(h, c, u, bloky, ostatni, max) {
  if (c.vzduch) return { x: c.x, police: false };
  const sn = c.typ === 'snehulak', st = c.typ === 'stromek', pol = sn ? 2.0 : st ? 2.2 : 1.5, lim = sn ? 0.8 : st ? 0.8 : 1.2;
  const okraj = pol + 0.7; // rozptyl se měří i kousek za okrajem, ať cíl nestojí na hraně plošiny
  const zak = zakazaneUseky(u, bloky, false, true).filter((q) => q.d !== 'misto');
  const mista = ((u && u.mista) || []).map((m) => m.x);
  const R = pol + 0.5 + 2.0; // dosah případné police (s přechodem do terénu)
  const volne = (x) => x > R && x < W - R && volno(zak, x, R) && mista.every((m) => Math.abs(m - x) > (sn ? 9 : st ? pol + 0.5 + 5.5 + 0.4 : 8)) && ostatni.every((o) => Math.abs(o - x) > 6.5);
  // stromek (jako strom) nikdy na vrcholu ani hřebeni: i široká kupa (±7 u o 1,2 u) se počítá jako vrchol
  // + hřeben po úpravě policí: ±6 u od středu terén klesá o víc než 3 u na OBOU stranách (úzká kupa, jejíž špička by se srovnala na polici);
  // police může boky jen dosypat (sklon 1,8), takže měřeno proti hladině police (průměr pod stromkem) vychází stejně před i po
  const memH = {}, hrebenDrop = (x) => { const k = Math.round(x * 100); if (memH[k] === undefined) memH[k] = hrebenDrop0(x); return memH[k]; };
  const hrebenDrop0 = (x) => {
    if (!st) return 0;
    let su = 0, pc = 0; for (let xx = x - 2.7; xx <= x + 2.7 + 1e-9; xx += 0.25) { su += heightAt(h, xx); pc++; }
    const ys = su / pc, dl = ys - heightAt(h, x - 6), dr = ys - heightAt(h, x + 6);
    return Math.min(dl, dr);
  };
  const vrch = (x) => (jeVrchol(h, x, 4, 1.0) || (st && (jeVrchol(h, x, 7, 1.2) || jeVrchol(h, x, 3, 0.4) || hrebenDrop(x) > 3)) ? 2 : 0);
  // vrcholek (jen stromek): po vyrovnání police je to nejvyšší místo v ±10 u (nebo do 1,5 u pod ním) – okolí nikam nestoupá; vzestup = o kolik stoupá terén (±8 u) nad policí aspoň na jedné straně
  const mem = {}, stoup = (x) => { const k = Math.round(x * 100); return mem[k] || (mem[k] = stoup0(x)); };
  const stoup0 = (x) => {
    let su = 0, pc = 0; for (let xx = x - 2.7; xx <= x + 2.7 + 1e-9; xx += 0.25) { su += heightAt(h, xx); pc++; }
    const ys = su / pc; let mo = -1e9, ml = -1e9, mp = -1e9;
    for (let dd = 2.7; dd <= 10 + 1e-9; dd += 0.25) { const a = heightAt(h, x - dd), b = heightAt(h, x + dd); if (a > mo) mo = a; if (b > mo) mo = b; if (dd <= 8) { if (a > ml) ml = a; if (b > mp) mp = b; } }
    let m25 = mo; for (let dd = 10; dd <= 25 + 1e-9; dd += 0.5) { const a = heightAt(h, x - dd), b = heightAt(h, x + dd); if (a > m25) m25 = a; if (b > m25) m25 = b; }
    return { vrcholek: mo - ys < 1.5 || m25 - ys < 4.5, vzestup: Math.max(ml, mp) - ys };
  };
  const vrcholek = (x) => st && stoup(x).vrcholek;
  const rozdil0 = rozptylTer(h, c.x, okraj).rozdil;
  if (rozdil0 <= lim * 0.6 && !vrch(c.x) && !vrcholek(c.x)) return { x: c.x, police: false };
  let best = null, bs = 1e9, bd = 0;
  // nejdřív do ±max u; když tam není volné místo (hustě obsazeno), podruhé do ±2,5×max
  for (const strikt of st ? [true, false] : [false]) { // strikt: stromek ani na vrcholku; teprve když jinde není kam, smí na vrcholek (ne na hřeben)
  for (const mx of st ? [max, max * 2.5, max * 4, max * 7, max * 15] : [max, max * 2.5]) {
    for (let d = -mx; d <= mx + 1e-9; d += 0.25) {
      const x = c.x + d; if (!volne(x)) continue;
      if (st && vrch(x)) continue;
      let pen = 0;
      if (st) { const q = stoup(x); if (strikt && q.vrcholek) continue; pen = (q.vrcholek ? 3 : 0) + (q.vzestup < 2 ? 1.2 : 0); }
      const t = rozptylTer(h, x, okraj).rozdil, sc = t + Math.abs(d) * 0.12 + vrch(x) + pen + (st ? Math.max(0, hrebenDrop(x)) * 0.5 : 0);
      if (sc < bs - 0.05) { bs = sc; best = x; bd = t; }
    }
    if (best !== null) break;
  }
  if (best !== null) break;
  }
  if (best === null && st) { // hustě osazeno (8 hráčů): žádné místo s plným odstupem – nejméně špatné NEhřebenové místo (nejdál od stanovišť, nejraději v údolí), na polici
    let fs = 1e9; const chranU = chraneneUseky(u);
    for (let pas = 0; pas < 3 && best === null; pas++) for (let d = -max * 15; d <= max * 15 + 1e-9; d += 0.25) {
      const x = c.x + d;
      if (!(x > R && x < W - R && volno(zak, x, R) && ostatni.every((o) => Math.abs(o - x) > 6.5)) || vrch(x)) continue;
      const md = mista.reduce((m, q) => Math.min(m, Math.abs(q - x)), 99);
      if (pas === 0 && stoup(x).vrcholek) continue;
      if (pas < 2) { // 1.–2. průchod: po vyrovnání police musí zůstat rovné jádro (±1,5 u pod 1,5 u) i bez hřebenu – jinak se zkouší další místo
        const hc = Float32Array.from(h); vyrovnaPolice(hc, null, null, x, pol, chranU);
        if (rozptylTer(hc, x, 1.5).rozdil > 1.5) continue;
      }
      const sc = rozptylTer(h, x, okraj).rozdil * 0.5 + Math.abs(d) * 0.05 + Math.max(0, pol + 0.5 + 5.5 + 0.4 - md) * 0.8 + Math.max(0, hrebenDrop(x)) * 0.5 + (stoup(x).vzestup < 2 ? 1.2 : 0);
      if (sc < fs) { fs = sc; best = x; bd = 9; }
    }
    if (best !== null) return { x: best, police: true };
  }
  if (best === null) return { x: c.x, police: st && (vrch(c.x) > 0 || rozdil0 > lim) }; // není kam (hustě obsazeno) – zůstane, kde je (stromek na vrcholu dostane rovnou polici)
  return { x: best, police: bd > lim || vrch(best) > 0 };
}

// police pod cílem: terén v ±(pol+0,5) se srovná na průměrnou výšku (vrchol se seřízne, boky dosypou), dál se terén smí od
// police odchýlit nejvýš sklonem 1,8 (pod MAX_SLOPE 1,88, takže ho laviny/relax nerozpadnou). Pevné jádro (pevny) se nikdy neprokopne.
// Mění h i h0 (výchozí tvar pro krátery), vrací true při změně.
export function vyrovnaPolice(h, h0, pevny, x, pol, chran) {
  const hw = pol + 0.5, SK = 1.8, okno = hw + 10;
  const i0 = Math.max(0, Math.floor((x - okno) / DX)), i1 = Math.min(h.length - 1, Math.ceil((x + okno) / DX));
  let suma = 0, pocet = 0;
  for (let xx = x - hw; xx <= x + hw + 1e-9; xx += 0.25) { suma += heightAt(h, xx); pocet++; }
  const ys = suma / pocet;
  let zm = false;
  for (let i = i0; i <= i1; i++) {
    if (chran && chran.some((q) => i * DX > q[0] && i * DX < q[1])) continue; // stanoviště zvířat a rybník se nikdy nemění
    const dd = Math.max(0, Math.abs(i * DX - x) - hw), o = h[i], lo = ys - SK * dd, hi = ys + SK * dd;
    let v = o < lo ? lo : o > hi ? hi : o;
    if (pevny && v < pevny[i]) v = Math.max(o, pevny[i]);
    if (Math.abs(v - o) > 1e-4) { h[i] = v; if (h0) h0[i] = v; zm = true; }
  }
  return zm;
}

// úseky, které police nesmí zasáhnout: plošiny stanovišť (±6,5 u) a rybník
export function chraneneUseky(u) {
  const o = [];
  ((u && u.mista) || []).forEach((m) => o.push([m.x - 5.5, m.x + 5.5]));
  ((u && u.objekty) || []).forEach((q) => { if (q.typ === 'rybnik') o.push([q.x0 - 2, q.x1 + 2]); });
  return o;
}
