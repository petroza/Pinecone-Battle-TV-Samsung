// Automatická kontrola vizuální korektnosti za běhu (?kontrola=1, vždy v demu). Čisté geometrické funkce jsou
// testovatelné v Node (test/kontrola.test.mjs); DOM část se používá jen v prohlížeči.
// Pozor: cíl esbuild chrome63 – žádné ?. ?? ani class fields.
import { DX, N, heightAt, slopeAt } from './fyzika.js';
import { BS } from './bloky.js';

export const LIM = {
  still: 0.6,        // s, po kolika sekundách klidu se kontroluje spočinutí na zemi
  zvireNoha: 0.4,    // u, odchylka nohou zvířete od terénu
  zvireNohaSirka: 1.0, // u, poloviční šířka chodidel (přesah přes svah)
  zvireNohaPresah: 1.0, // u, o kolik smí být nejnižší terén pod chodidly níž než nohy
  zvireStrmost: 1.6,  // |sklon| nad tímto (≈58°) = stojí na příliš strmém svahu
  blokOpora: 0.6,    // minimální podíl podepřené šířky bloku
  patka: 0.5,        // u, patka stromu/rekvizity od nejnižšího terénu pod šířkou
  patkaRozdil: 2.0,  // u, max rozdíl terénu pod patkou (jinak „sedí na hřebeni“)
  vznosMin: 0.8, vznosMax: 1.8, // u, bonusové cíle se vznášejí nad terénem
  stoup: 0.15,       // u, tolerovaný přírůstek y zvířete mezi kontrolami (po odečtení růstu terénu)
  stoupSvah: 1.0,    // sklon, nad nímž je „lezení do kopce“ chyba
  prekryv: 3,        // px, minimální průnik obdélníků, aby šlo o překryv
  pretok: 2,         // px, tolerance přetečení textu
};

// ---- čisté funkce (světové jednotky, obdélníky [x0,y0,x1,y1]) ----
export function minMaxTer(h, xc, polosirka) {
  const i0 = Math.max(0, Math.floor((xc - polosirka) / DX)), i1 = Math.min(N - 1, Math.ceil((xc + polosirka) / DX));
  let lo = 1e9, hi = -1e9;
  for (let i = i0; i <= i1; i++) { if (h[i] < lo) lo = h[i]; if (h[i] > hi) hi = h[i]; }
  // krajní body přesně (interpolace), ať úzké šířky nepřeskočí vzorky
  const a = heightAt(h, xc - polosirka), b = heightAt(h, xc + polosirka);
  lo = Math.min(lo, a, b); hi = Math.max(hi, a, b);
  return { lo, hi, rozdil: hi - lo };
}

// patka objektu (strom, rekvizita, cíl, chalupa): y je spodek objektu; vrací { mezera, rozdil, vznasi, hrebenovy }
export function kontrolaPatky(h, x, y, polosirka) {
  const t = minMaxTer(h, x, polosirka);
  return { mezera: y - t.lo, rozdil: t.rozdil, lo: t.lo, hi: t.hi };
}
export function patkaChyba(h, x, y, polosirka, lim) {
  lim = lim || LIM; const p = kontrolaPatky(h, x, y, polosirka), out = [];
  if (p.mezera > lim.patka) out.push('vznáší se ' + p.mezera.toFixed(1) + ' u nad nejnižším terénem');
  if (p.mezera < -(lim.patka + 0.9)) out.push('zabořen ' + (-p.mezera).toFixed(1) + ' u pod terén');
  if (p.rozdil >= lim.patkaRozdil) out.push('terén pod patkou kolísá o ' + p.rozdil.toFixed(1) + ' u (sedí na hřebeni/svahu)');
  return out;
}
export function vznosChyba(h, x, y, polosirka, lim) {
  lim = lim || LIM; const t = minMaxTer(h, x, polosirka), out = [];
  const vlo = y - t.hi; // nad nejvyšším terénem pod cílem
  if (y - t.lo < lim.vznosMin) out.push('zabořen/nízko: ' + (y - t.lo).toFixed(1) + ' u nad terénem (min ' + lim.vznosMin + ')');
  else if (vlo > lim.vznosMax) out.push('příliš vysoko: ' + vlo.toFixed(1) + ' u nad terénem (max ' + lim.vznosMax + ')');
  return out;
}

// bonusový cíl se vznáší nad poměrně rovnou zemí – ne nad strmým svahem ani špicí (rozpětí terénu pod šířkou ≤ 1,6 u)
export function cilSvah(h, x, polosirka) {
  const t = minMaxTer(h, x, polosirka);
  return t.rozdil > 1.6 ? ['vznáší se nad strmým svahem/vrcholem (terén pod ním kolísá o ' + t.rozdil.toFixed(1) + ' u)'] : [];
}

// podíl šířky bloku, který na něčem leží (terén nebo vrchol jiného bloku); vzorky po šířce
export function oporaBloku(h, bloky, b, vzorku) {
  vzorku = vzorku || 7; let ok = 0;
  for (let k = 0; k < vzorku; k++) {
    const x = b.x - BS / 2 + (k + 0.5) * BS / vzorku;
    let pod = heightAt(h, x) >= b.y - 0.3;
    if (!pod) for (const c of bloky) { if (c === b || c.mrtvy) continue; if (x >= c.x - BS / 2 && x <= c.x + BS / 2 && Math.abs(c.y + BS - b.y) < 0.3) { pod = true; break; } }
    if (pod) ok++;
  }
  return ok / vzorku;
}
// nic pod blokem: vzdálenost k nejbližší opoře (terén/blok) pod středem – kvůli „vznáší se“
export function mezeraBloku(h, bloky, b) {
  let top = podporaH(h, b.x);
  for (const c of bloky) { if (c === b || c.mrtvy) continue; if (Math.abs(c.x - b.x) < BS * 0.9 && c.y + BS <= b.y + 0.3 && c.y + BS > top) top = c.y + BS; }
  return b.y - top;
}
function podporaH(h, x) { const t = minMaxTer(h, x, BS / 2); return t.hi; }

// průnik dvou obdélníků (px); vrací {w,h} nebo null
export function prunik(a, b) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), hh = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return w > 0 && hh > 0 ? { w, h: hh } : null;
}
export function prekryva(a, b, min) { const p = prunik(a, b); const m = min === undefined ? LIM.prekryv : min; return !!(p && p.w > m && p.h > m); }
export function vObrazovce(r, w, h, spodek) { return r[0] >= -1 && r[1] >= -1 && r[2] <= (w || 1280) + 1 && r[3] <= (spodek === undefined ? (h || 720) : spodek) + 1; }
export function preteka(el) { return el.clientWidth > 0 && (el.scrollWidth > el.clientWidth + LIM.pretok || el.scrollHeight > el.clientHeight + 1); }

// zda zvíře stoupá: yNow-yPrev minus růst terénu pod ním; po výbuchu (knock) se toleruje
export function stoupani(yPrev, yNow, terPrev, terNow, dxm, sklon, knock, lim) {
  lim = lim || LIM; if (knock) return null;
  const nar = (yNow - yPrev) - (terNow - terPrev);
  if (Math.abs(dxm) < 0.05) return nar > lim.stoup ? 'samo stoupá o ' + nar.toFixed(2) + ' u' : null;
  return nar > 0.1 && Math.abs(sklon) > lim.stoupSvah ? 'leze do strmého svahu (sklon ' + sklon.toFixed(2) + ', +' + nar.toFixed(2) + ' u)' : null;
}

// ---- hlavní kontrola v prohlížeči ----
export function pripoj(api, ui, opt) {
  opt = opt || {};
  const hra = api.hra, pl = api.pl;
  const K = api.kontrola = { checks: 0, violations: 0, last: '', counts: {}, ms: 0, msMax: 0, fp: 0 };
  const sled = {}, minule = {}, trv = {}; // sled: klid; minule: předchozí hodnoty; trv: trvání porušení
  let boom = -99;
  const now = () => performance.now() / 1000;
  { const o = hra.emit.bind(hra); hra.emit = (e) => { if (e && (e.t === 'vybuch' || e.t === 'zasah' || e.t === 'hit')) boom = now(); return o(e); }; }

  function klid(key, x, y, t) {
    const s = sled[key];
    if (!s || Math.abs(s.x - x) > 0.01 || Math.abs(s.y - y) > 0.02) { sled[key] = { x, y, t0: t }; return 0; }
    return t - s.t0;
  }
  function hlas(kind, id, x, what, minor) {
    // porušení musí vydržet 2 kontroly po sobě (1 s), jinak je to přechodný stav
    const key = (hra.uroven || 0) + '|' + kind + '|' + id;
    const q = trv[key];
    if (q && q.vid === K.checks) return;
    trv[key] = { n: q && q.vid === K.checks - 1 ? q.n + 1 : 1, vid: K.checks };
    if (trv[key].n < 2) return;
    const c = K.counts[key];
    if (c) { c.n++; c.x = x; return; }
    const msg = 'L' + (hra.uroven || 0) + ' ' + kind + ' ' + id + ' x=' + (Math.round(x * 10) / 10) + ': ' + what;
    K.counts[key] = { n: 1, kind, id, x, msg, t: Math.round(now()), level: hra.uroven, minor: !!minor };
    if (minor) return;
    K.violations++; K.last = msg;
    if (api.errors.indexOf(msg) < 0) api.errors.push(msg);
    if (K.onNew) { try { K.onNew(K.counts[key]); } catch (e) { /* ladění */ } }
    console.warn('[kontrola] ' + msg);
  }

  function tik() {
    const t0 = performance.now(), t = now(), h = hra.h;
    K.checks++;
    const kvidy = K.checks;
    const hraje = hra.faze === 'hra';
    // 1) zvířata
    if (hra.faze !== 'lobby') for (const pid in hra.v) {
      const s = hra.v[pid]; if (!s || s.odesel || !s.zije) continue;
      const g = heightAt(h, s.x), sk = slopeAt(h, s.x);
      const m = minule['z' + pid];
      if (m && !s.nesen) {
        const r = stoupani(m.y, s.y, m.ter, heightAt(h, m.x), s.x - m.x, sk, t - boom < 1.5);
        if (r) hlas('zvire-stoupa', pid, s.x, r);
      }
      minule['z' + pid] = { x: s.x, y: s.y, ter: heightAt(h, s.x) };
      if (s.nesen || s.jede) { klid('z' + pid, -1e3 * Math.random(), 0, t); continue; }
      const st = klid('z' + pid, s.x, s.y, t);
      if (st >= LIM.still) {
        if (Math.abs(s.y - g) > LIM.zvireNoha) hlas('zvire-noha', pid, s.x, 'nohy ' + (s.y - g).toFixed(2) + ' u od terénu');
        const mm = minMaxTer(h, s.x, LIM.zvireNohaSirka);
        if (s.y - mm.lo > LIM.zvireNohaPresah) hlas('zvire-presah', pid, s.x, 'stojí přes hranu/svah, chodidla visí ' + (s.y - mm.lo).toFixed(1) + ' u nad terénem pod nimi (sklon ' + sk.toFixed(2) + ')');
        if (Math.abs(sk) > LIM.zvireStrmost) hlas('zvire-strmost', pid, s.x, 'stojí na strmém svahu (sklon ' + sk.toFixed(2) + ')');
      }
    }
    // 2) bloky
    const bl = hra.bloky.list;
    for (const b of bl) {
      if (b.mrtvy) continue;
      if (b.pada || hra.bloky.pad > 0) { klid('b' + b.id, -1e3 * Math.random(), 0, t); continue; }
      if (klid('b' + b.id, b.x, b.y, t) < LIM.still) continue;
      const op = oporaBloku(h, bl, b);
      if (op < LIM.blokOpora) hlas('blok-opora', 'x' + Math.round(b.x * 10) + 'y' + Math.round(b.y * 10) + b.typ, b.x, b.typ + ' blok y=' + b.y.toFixed(1) + ' leží jen z ' + Math.round(op * 100) + ' % šířky');
      const mz = mezeraBloku(h, bl, b);
      if (mz > 0.5) hlas('blok-vznasi', 'x' + Math.round(b.x * 10) + 'y' + Math.round(b.y * 10), b.x, b.typ + ' blok se vznáší ' + mz.toFixed(1) + ' u nad oporou');
    }
    // 3) stromy / rekvizity / chalupa (plocha.pads + padS, dekor)
    if (pl.pads && pl.padS) for (const q of pl.pads) {
      const s = pl.padS[q.id]; if (!s || s.gone) continue;
      const kl = klid('p' + q.id, q.x, s.y, t);
      if (kl < LIM.still || s.vy) continue;
      const hw = Math.max(1.5, 0.2 * (q.v || 10));
      for (const w of patkaChyba(h, q.x, s.y + 0.3, hw)) hlas('strom', q.id, q.x, 'smrk ' + q.typ + ': ' + w);
    }
    if (pl.dekor) pl.dekor.forEach((d, i) => {
      if (d.typ === 'smrk1' || d.typ === 'smrk2') return;
      const y = heightAt(h, d.x), sl = Math.abs(heightAt(h, d.x + 2.5) - heightAt(h, d.x - 2.5)) / 5;
      if (sl > 0.55 || y < d.y0 - 2.2 || y > d.y0 + 3) return; // plocha ji nekreslí
      if (klid('d' + i, d.x, y, t) < LIM.still) return;
      for (const w of patkaChyba(h, d.x, y - 0.25, Math.max(1, 0.3 * (d.v || 8)))) hlas('rekvizita', d.typ + i, d.x, d.typ + ': ' + w);
    });
    if (pl.objekty) pl.objekty.forEach((o, i) => {
      if (o.typ !== 'chalupa') return;
      // chalupa je zároveň pevný blok terénu (těleso stoupá v h nad základ), proto se základ měří na rovině hned vedle těla
      const pw = (o.w || 16) / 2 + 5.5;
      for (const sx of [o.x - pw, o.x + pw]) for (const w of patkaChyba(hra.h0 || h, sx, o.y - 0.1, 1.5)) hlas('chalupa', 'o' + i, o.x, 'chalupa: základ u x=' + Math.round(sx) + ' ' + w);
    });
    // 4) cíle: sněhulák na zemi, ostatní bonusy se vznášejí 0,8–1,8 u nad terénem
    // (strmost terénu se posuzuje jen tam, kde ho nevyrobil kráter/laviny: porovnání s výchozím tvarem h0)
    for (const c of hra.cile) {
      if (!c.zije) continue;
      const zmeneno = hra.h0 ? Math.abs(minMaxTer(h, c.x, 3).rozdil - minMaxTer(hra.h0, c.x, 3).rozdil) > 0.3 || Math.abs(heightAt(h, c.x) - heightAt(hra.h0, c.x)) > 0.3 : false;
      if (c.typ === 'snehulak') { if (klid('c' + c.id, c.x, c.y, t) >= LIM.still) for (const w of patkaChyba(h, c.x, c.y, 2.0)) { if (zmeneno && w.indexOf('kolísá') >= 0) continue; hlas('cil', c.typ + c.id, c.x, 'sněhulák: ' + w); } }
      else if (!c.vzduch && hraje) { if (klid('c' + c.id, c.x, c.y, t) >= LIM.still) for (const w of vznosChyba(h, c.x, c.y + (c.lev || 0), 1.5).concat(zmeneno ? [] : cilSvah(h, c.x, 1.5))) if (!(zmeneno && w.indexOf('kolísá') >= 0)) hlas('cil-vznos', c.typ + c.id, c.x, c.typ + ': ' + w); }
    }
    // 5) čepice a zbytky sněhuláka
    if (pl.hats) pl.hats.forEach((f, i) => { if (f.rest && klid('h' + i, f.x, f.y, t) >= LIM.still && Math.abs(f.y - (heightAt(h, f.x) + 0.3)) > 0.5) hlas('cepice', 'h' + i, f.x, 'ležící čepice ' + (f.y - heightAt(h, f.x)).toFixed(1) + ' u od terénu'); });
    if (pl.ruiny) pl.ruiny.forEach((q, i) => { if (q.rest && klid('r' + i, q.x, q.y, t) >= LIM.still && Math.abs(q.y - (heightAt(h, q.x) + (q.off || 0))) > 0.5) hlas('zbytek', q.typ + i, q.x, 'zbytek sněhuláka (' + q.typ + ') ' + (q.y - heightAt(h, q.x)).toFixed(1) + ' u od terénu'); });
    // 6) DOM: obrazovka, překryvy, ořezy
    if (ui && hraje) domKontrola(t);
    const ms = performance.now() - t0; K.ms = K.ms ? K.ms * 0.8 + ms * 0.2 : ms; if (ms > K.msMax) K.msMax = ms;
  }

  function domKontrola() {
    const ur = ui.getBoundingClientRect(), sc = ur.width / 1280 || 1;
    const R = (el) => { const r = el.getBoundingClientRect(); return [(r.left - ur.left) / sc, (r.top - ur.top) / sc, (r.right - ur.left) / sc, (r.bottom - ur.top) / sc]; };
    const viditelny = (el) => { if (!el || el.offsetWidth === 0 || el.offsetHeight === 0) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.3; };
    const k = pl.k || 1, zr = pl.zr || {};
    // zvířata a cíle v obrazovce
    for (const pid in zr) { const z = zr[pid]; if (!vObrazovce(z, 1280, 720)) hlas('zvire-mimo', pid, (hra.v[pid] && hra.v[pid].x) || 0, 'nakreslené zvíře mimo obrazovku [' + z.map(Math.round).join(',') + ']'); }
    const CV = { hvezda: 3.8, banka: 2.4, darek: 4.6, snehulak: 10.2, krmelec: 6.6, stromek: 9.6, zvonek: 3.2 };
    const cileR = [];
    for (const c of hra.cile) {
      if (!c.zije) continue;
      const cx = pl.dx(c.x), w = 3.2 * 8 * k, r = [cx - w, pl.dy(c.y + (CV[c.typ] || 4) + (c.dy || 0)) - 4, cx + w, pl.dy(c.y) + 4];
      cileR.push([c.typ + c.id, r]);
      if (!vObrazovce([cx - w * 0.5, r[1], cx + w * 0.5, r[3] - 4], 1280, 720, 720 - 8)) hlas('cil-mimo', c.typ + c.id, c.x, c.typ + ' mimo obrazovku/pod spodním pruhem [' + r.map(Math.round).join(',') + ']');
    }
    // jmenovky
    const tagy = []; const tg = ui.querySelectorAll('#hTags .tag');
    for (let i = 0; i < tg.length; i++) { const el = tg[i]; if (el.style.display === 'none') continue; let pid = ''; for (const p in api.hud.tagEls) if (api.hud.tagEls[p] === el) { pid = p; break; } tagy.push([pid, R(el), el]); }
    for (const T of tagy) {
      const r = T[1];
      if (!vObrazovce(r, 1280, 720)) hlas('jmenovka-mimo', T[0], (hra.v[T[0]] || { x: 0 }).x, 'jmenovka mimo obrazovku [' + r.map(Math.round).join(',') + ']');
      for (const q in zr) if (prekryva(r, zr[q])) hlas('jmenovka-zvire', T[0] + '>' + q, (hra.v[q] || { x: 0 }).x, 'jmenovka ' + T[0] + ' překrývá nakreslené zvíře ' + q);
      for (const C of cileR) if (prekryva(r, C[1])) hlas('jmenovka-cil', T[0] + '>' + C[0], (hra.v[T[0]] || { x: 0 }).x, 'jmenovka ' + T[0] + ' překrývá cíl ' + C[0]);
    }
    for (let i = 0; i < tagy.length; i++) for (let j = i + 1; j < tagy.length; j++) if (prekryva(tagy[i][1], tagy[j][1])) hlas('jmenovka-jmenovka', tagy[i][0] + '+' + tagy[j][0], (hra.v[tagy[i][0]] || { x: 0 }).x, 'jmenovky ' + tagy[i][0] + ' a ' + tagy[j][0] + ' se překrývají');
    // HUD karty mezi sebou
    const sel = [['kolo', '#hKolo'], ['tah', '#hTahC'], ['vitr', '#hVitr'], ['stuha', '#hBanner .rib'], ['toast', '#hToast']];
    const karty = [];
    for (const s of sel) { const el = ui.querySelector(s[1]); if (el && viditelny(el)) karty.push([s[0], R(el)]); }
    const por = ui.querySelectorAll('#hPoradi > *'); for (let i = 0; i < por.length; i++) if (viditelny(por[i])) karty.push(['poradi' + i, R(por[i])]);
    for (let i = 0; i < karty.length; i++) for (let j = i + 1; j < karty.length; j++) if (karty[i][0].slice(0, 6) !== 'poradi' || karty[j][0].slice(0, 6) !== 'poradi') if (prekryva(karty[i][1], karty[j][1])) hlas('hud-prekryv', karty[i][0] + '+' + karty[j][0], 0, 'HUD karty ' + karty[i][0] + ' [' + karty[i][1].map(Math.round) + '] a ' + karty[j][0] + ' [' + karty[j][1].map(Math.round) + '] se překrývají');
    for (const T of tagy) for (const C of karty) if (prekryva(T[1], C[1])) hlas('jmenovka-hud', T[0] + '>' + C[0], (hra.v[T[0]] || { x: 0 }).x, 'jmenovka ' + T[0] + ' překrývá HUD kartu ' + C[0]);
    // ořez/přetékání textu v HUD
    const els = ui.querySelectorAll('.card, .card *, #hBanner *');
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (el.clientWidth === 0 || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue;
      if (!(el.textContent || '').trim() && !el.children.length) continue;
      if (preteka(el) && viditelny(el)) {
        const cs = getComputedStyle(el), ořez = cs.overflowX !== 'visible' || cs.overflowY !== 'visible', sirka = el.scrollWidth > el.clientWidth + LIM.pretok;
        const idd = (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '') || el.tagName;
        // jen řádkování přesahuje o pár px, nic se neořízne; u jmenovky (.tag) počítá scrollHeight i šipku pod ní (::after, ~7 px)
        const tolV = /(^|\s)tag(\s|$)/.test(typeof el.className === 'string' ? el.className : '') ? 9 : 4;
        const drobny = !ořez && !sirka && el.scrollHeight - el.clientHeight <= tolV;
        hlas(drobny ? 'hud-presah-drobny' : 'hud-orez', idd + ':' + (el.textContent || '').trim().slice(0, 14), 0, 'text v ' + idd + (ořez ? ' je ořezán' : ' přetéká') + ' (' + el.scrollWidth + 'x' + el.scrollHeight + ' > ' + el.clientWidth + 'x' + el.clientHeight + ') „' + (el.textContent || '').trim().slice(0, 30) + '“', drobny);
      }
    }
  }

  K.tik = tik;
  K.id = setInterval(() => { try { tik(); } catch (e) { if (api.errors.length < 40) api.errors.push('kontrola selhala: ' + (e && e.stack ? e.stack : e)); } }, opt.perioda || 500);
  return K;
}
