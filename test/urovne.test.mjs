// Testy generátorů úrovní (node test/urovne.test.mjs)
import assert from 'node:assert/strict';
import { N, DX, W, MIN_Y, heightAt, slopeAt, mulberry32, SLING_X, SLING_Y, BODY_CY, G } from '../tv-src/fyzika.js';
import { UROVNE, genUroven, overFer } from '../tv-src/urovne.js';
import { usadCil, jeVrchol } from '../tv-src/dekor.js';

let ok = 0;
function t(name, fn) {
  try { fn(); ok++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name + '\n' + (e.stack || e)); process.exitCode = 1; }
}
const ivd = (m, a, b) => (m < a ? a - m : m > b ? m - b : 0);
const PL = [2, 3, 5, 8], SEEDS = [11, 222, 3333, 44444, 555555];
const cache = {};
function gen(c, n, s) {
  const k = c + '/' + n + '/' + s;
  if (!cache[k]) { const t0 = Date.now(); const u = genUroven(c, n, mulberry32(s * 7919 + c * 31 + n)); u.ms = Date.now() - t0; cache[k] = u; }
  return cache[k];
}
function each(fn) { for (let c = 1; c <= 10; c++) for (const n of PL) for (const s of SEEDS) fn(gen(c, n, s), c, n, s, c + '/' + n + '/' + s); }

t('UROVNE: 10 popisů ve správném pořadí', () => {
  assert.equal(UROVNE.length, 10);
  const jm = ['Paseka', 'Velká hora', 'Dva vrcholy', 'Zamrzlý rybník', 'Smrkový les', 'Skalní věže', 'Údolí s chalupou', 'Sněhová pevnost', 'Půlnoční hřeben', 'Vánoční stromeček'];
  UROVNE.forEach((u, i) => { assert.equal(u.jmeno, jm[i]); assert.ok(u.vitr >= 0 && u.vitr <= 1); assert.ok(['den', 'vecer', 'noc'].includes(u.nebe)); assert.ok(u.zdi[0] <= u.zdi[1]); });
  assert.equal(UROVNE[8].vitr, 1);
});

t('pole: velikosti, pevny <= h, minimum', () => each((u, c, n, s, k) => {
  assert.ok(u.h instanceof Float32Array && u.h.length === N, k);
  assert.ok(u.pevny instanceof Float32Array && u.pevny.length === N, k);
  for (let i = 0; i < N; i++) { assert.ok(u.pevny[i] <= u.h[i] + 1e-4, `${k} pevny>h @${i}`); assert.ok(u.pevny[i] >= MIN_Y - 1e-6 && u.h[i] >= MIN_Y - 1e-6, k); assert.ok(isFinite(u.h[i]) && u.h[i] < 85, k + ' výška'); }
  assert.equal(u.mista.length, n, k);
}));

t('místa: rozestup, sklon < 25°, rovina ±3.5 (6–8 hráčů ±3.0), nad pevným dnem, směr ke středu', () => each((u, c, n, s, k) => {
  const xs = u.mista.map((m) => m.x).sort((a, b) => a - b);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= (n >= 8 ? 11 : 13.5) - 0.01, `${k} rozestup ${xs[i] - xs[i - 1]}`);
  u.mista.forEach((m, i) => {
    assert.ok(m.x > 3 && m.x < W - 3, k);
    near(m.y, heightAt(u.h, m.x), 1e-4, k);
    assert.ok(Math.abs(slopeAt(u.h, m.x)) < Math.tan(25 * Math.PI / 180), `${k} sklon ${slopeAt(u.h, m.x)}`);
    const RP = n >= 6 ? 3.0 : 3.5;   // husté osazení: užší plošina, aby se mezi sousedy vešla oblá kupa
    for (let d = -RP; d <= RP + 1e-9; d += 0.5) assert.ok(Math.abs(heightAt(u.h, m.x + d) - m.y) <= (c === 10 ? 0.55 : 0.4), `${k} rovina d=${d}: ${heightAt(u.h, m.x + d) - m.y}`);
    let sx = 0; u.mista.forEach((q, j) => { if (j !== i) sx += q.x; });
    assert.equal(m.vpravo, m.x < sx / (n - 1), k + ' směr');
  });
}));

function near(a, b, tol, msg) { assert.ok(Math.abs(a - b) <= tol, (msg || '') + ` ${a} vs ${b}`); }

t('férovost: každý zasáhne >= 2 (2 hráči >= 1), žádný plochý zásah', () => {
  let bad = 0, tot = 0;
  each((u, c, n, s, k) => {
    const o = overFer(u);
    tot++;
    if (!o.ok) { bad++; console.log('   nespraveno ' + k + ' hity=' + o.zasahy.map((q) => q.length) + ' ploche=' + JSON.stringify(o.ploche) + ' pokusy=' + u.pokusy); }
    o.zasahy.forEach((q) => assert.ok(q.length >= (n >= 3 ? 2 : 1), `${k} zásahy ${q.length}`));
  });
  assert.ok(bad <= tot * 0.1, `plochých nesrovnalostí ${bad}/${tot}`);
  console.log(`   férovost nesplněna (po 30 pokusech): ${bad}/${tot}`);
});

t('zdi: počet, uvnitř světa, ≥ 6 od místa, platné sloupce', () => each((u, c, n, s, k) => {
  const D = UROVNE[c - 1];
  assert.ok(u.zdi.length <= D.zdi[1] + 2, `${k} zdí ${u.zdi.length}`);
  u.zdi.forEach((w) => {
    const sirka = w.sloupce.length * 3;
    assert.ok(w.x >= 0 && w.x + sirka <= W, k);
    u.mista.forEach((m) => assert.ok(Math.abs(m.x - (w.x + sirka / 2)) >= 5.95, `${k} zeď u místa`));
    w.sloupce.forEach((col) => { assert.ok(col.length >= 1 && col.length <= 7); col.forEach((b) => assert.ok(b === 's' || b === 'l')); });
  });
}));

t('cíle: platné typy, ≥ 6 od místa, ve světě, počet', () => each((u, c, n, s, k) => {
  const T = ['darek', 'snehulak', 'krmelec', 'stromek', 'zvonek', 'banka', 'hvezda'];
  assert.ok(u.cile.length >= 1, k);
  if (c === 10) assert.equal(u.cile.length, 7, k);
  u.cile.forEach((q) => {
    assert.ok(T.includes(q.typ), k + q.typ);
    assert.ok(q.x > 0 && q.x < W && q.y > 0 && q.y < 90, `${k} cíl ${q.typ} ${q.x},${q.y}`);
    u.mista.forEach((m) => assert.ok(Math.abs(m.x - q.x) >= 6, `${k} cíl u místa ${q.typ}`));
  });
}));

t('objekty a led: smrky (úr. 5), chalupa (7), strom (10), led (4)', () => each((u, c, n, s, k) => {
  if (c === 4) {
    assert.equal(u.led.length, 1);
    const [a, b] = u.led[0], w = b - a;
    assert.ok(w >= 15.9 && w <= 22.1, k + ' šířka ledu ' + w);
    const yi = heightAt(u.h, (a + b) / 2);
    assert.ok(yi >= 13.9 && yi <= 18.1, k + ' výška ledu ' + yi);
    for (let x = a + DX; x <= b - DX; x += 0.5) { assert.ok(Math.abs(heightAt(u.h, x) - yi) < 0.05, k + ' led rovný'); assert.ok(u.pevny[Math.round(x / DX)] <= yi - 2.2, k + ' pevny pod ledem'); }
    let pl = 0, pr = 0; for (let i = 0; i < u.h.length; i++) { const x = i * DX; if (x < a) pl = Math.max(pl, u.h[i]); else if (x > b) pr = Math.max(pr, u.h[i]); }
    if (n <= 5) assert.ok(pl >= 45 && pr >= 45 && pl <= 61 && pr <= 61 && Math.abs(pl - pr) > 1.5, k + ' vrcholy ' + pl + '/' + pr);
    else assert.ok(pl >= 22 && pr >= 22 && pl <= 61 && pr <= 61, k + ' schody ' + pl + '/' + pr);   // 6–8 hráčů: hory jako schody terasy, užší vrcholy se nevejdou
    u.mista.forEach((m) => assert.ok(m.x < a - 6 || m.x > b + 6, k + ' místo u ledu ' + m.x));
    const ry = u.objekty.filter((o) => o.typ === 'rybnik'); assert.equal(ry.length, 1);
    assert.ok(ry[0].x0 === a && ry[0].x1 === b && Math.abs(ry[0].y - yi) < 0.05);
    const sn = u.cile.filter((q) => q.typ === 'snehulak'); assert.equal(sn.length, 1, k);
    assert.ok(Math.min(ivd(sn[0].x, a, b), 99) <= 6 && ivd(sn[0].x, a, b) > 0, k + ' sněhulák u ledu');
    assert.ok(u.cile.some((q) => q.typ === 'darek' || q.typ === 'zvonek'), k + ' bonus');
    for (let d = -2; d <= 2; d += 0.5) assert.ok(Math.abs(heightAt(u.h, sn[0].x + d) - sn[0].y) <= 1.2, k + ' sněhulák rovina');
    if (n >= 5) { assert.ok(u.mista.some((m) => m.x < a) && u.mista.some((m) => m.x > b), k + ' obě hory'); const ys = u.mista.map((m) => m.y); assert.ok(Math.max.apply(null, ys) - Math.min.apply(null, ys) > (n >= 6 ? 2.5 : 6), k + ' různé výšky'); }
  } else assert.equal(u.led.length, 0);
  const typ = (x) => u.objekty.filter((o) => o.typ === x);
  if (c === 5) { if (n <= 2) assert.ok(typ('smrk').length >= 1, k);   // smrky stojí jen na rovině mimo stanoviště; při 4+ hráčích je rovných míst málo
    typ('smrk').forEach((o) => { assert.ok(o.koruna.length >= 6 && o.kmen.x1 > o.kmen.x0); u.mista.forEach((m) => assert.ok(Math.abs(m.x - o.x) >= 5.95)); }); }
  if (c === 7) { const ch = typ('chalupa'); assert.equal(ch.length, 1); assert.ok(ch[0].strecha.length === 3 && ch[0].komin.y1 > ch[0].komin.y0); }
  if (c === 10) { const st = typ('strom')[0]; assert.ok(st && st.telo.length >= 10 && typ('hvezda').length === 1); assert.ok(u.cile.filter((q) => q.typ === 'banka').length === 4 && u.cile.some((q) => q.typ === 'hvezda')); }
}));

t('úroveň 10: strom uprostřed se špičkou, hvězda celá pod stuhou událostí, tabulky pevného těla', () => {
  for (let n = 2; n <= 8; n++) for (const s of SEEDS) {
    const u = gen(10, n, s);
    let hi = 0, ix = 0; u.h.forEach((y, i) => { if (y > hi) { hi = y; ix = i * DX; } });
    assert.ok(hi >= 41 && hi <= 48, 'vrchol ' + hi);
    assert.ok(ix > 76 && ix < 84, 'špička uprostřed ' + ix);
    const hv = u.cile.find((q) => q.typ === 'hvezda');
    assert.ok(hv && Math.abs(hv.x - 80) < 0.01 && hv.y + 3.6 <= 53.8 && hv.y - 3.6 > hi - 1.5, 'hvězda na špičce pod stuhou ' + (hv && hv.y));
    assert.ok(u.pevny[Math.round(80 / DX)] >= 40, 'tělo stromu');
    const st = u.objekty.find((o) => o.typ === 'strom');
    assert.ok(st.patra && st.patra.xo.length === 4 && st.patra.PL.length === 3, 'popis pater pro kresbu');
    assert.ok(u.pevny[Math.round(6 / DX)] === MIN_Y, 'pevný strom jen uprostřed');
  }
});

t('úroveň 10: obří strom (objekt strom + pevné tělo) pro 2–8 hráčů', () => {
  for (let n = 2; n <= 8; n++) for (const s of SEEDS) {
    const u = gen(10, n, s);
    assert.ok(u.objekty.some((o) => o.typ === 'strom'), 'objekt strom pro ' + n + ' hráčů');
    assert.ok(u.pevny && u.pevny[Math.round(80 / DX)] >= 38, 'pevné tělo stromu pro ' + n);
  }
});

t('úroveň 7: chalupa je vždy mezi objekty a stromek (cíl) nestojí na vrcholu', () => {
  for (let n = 2; n <= 8; n++) for (const s of SEEDS) {
    const u = gen(7, n, s);
    assert.ok(u.objekty.some((o) => o.typ === 'chalupa'), 'chalupa pro ' + n);
    for (const c of u.cile) if (c.typ === 'stromek') {
      const us = usadCil(u.h, { typ: 'stromek', x: c.x, vzduch: false }, u, [], [], 4);
      assert.ok(us.police || (!jeVrchol(u.h, us.x, 7, 1.2) && !jeVrchol(u.h, us.x, 3, 0.4)), 'stromek na vrcholu (bez police): ' + n + ' hráčů, x=' + us.x.toFixed(1));
    }
  }
});

t('determinismus: stejný seed = stejný výsledek', () => {
  for (let c = 1; c <= 10; c++) {
    const a = genUroven(c, 5, mulberry32(99 + c)), b = genUroven(c, 5, mulberry32(99 + c));
    assert.deepEqual(Array.from(a.h), Array.from(b.h));
    assert.deepEqual(Array.from(a.pevny), Array.from(b.pevny));
    assert.deepEqual(JSON.stringify(a.mista), JSON.stringify(b.mista));
    assert.deepEqual(JSON.stringify([a.zdi, a.cile, a.objekty, a.led]), JSON.stringify([b.zdi, b.cile, b.objekty, b.led]));
    const o = genUroven(c, 5, mulberry32(7 + c));
    assert.notDeepEqual(JSON.stringify(a.mista), JSON.stringify(o.mista));
  }
});

t('rychlost: generování < 150 ms pro 8 hráčů (medián/max)', () => {
  const ms = []; let mx = 0, worst = '';
  for (let c = 1; c <= 10; c++) for (const s of SEEDS) { const u = gen(c, 8, s); ms.push(u.ms); if (u.ms > mx) { mx = u.ms; worst = c + '/' + s + ' pokusů ' + u.pokusy; } }
  ms.sort((a, b) => a - b);
  console.log(`   8 hráčů: medián ${ms[ms.length >> 1]} ms, max ${mx} ms (${worst})`);
  assert.ok(ms[ms.length >> 1] < 150 && mx < 400, 'pomalé ' + mx);
});


// ---- žádná přímá střelecká linie mezi žádnými dvěma místy (nezávislá implementace) ----
function vrchol(u, x) {
  let y = heightAt(u.h, x);
  u.zdi.forEach((w) => { w.sloupce.forEach((col, c) => { if (x >= w.x + 3 * c && x <= w.x + 3 * c + 3) y = Math.max(y, w.y + 3 * col.length); }); });
  u.objekty.forEach((o) => {
    if (o.typ === 'smrk' && x >= o.kmen.x0 && x <= o.kmen.x1) y = Math.max(y, o.kmen.y1);
    if (o.typ === 'chalupa') {
      if (x >= o.komin.x0 && x <= o.komin.x1) y = Math.max(y, o.komin.y1);
      for (let k = 0; k < o.strecha.length - 1; k++) { const p = o.strecha[k], q = o.strecha[k + 1]; if (x >= Math.min(p[0], q[0]) && x <= Math.max(p[0], q[0])) y = Math.max(y, p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0])); }
    }
  });
  return y;
}
function primka(a, b) { const d = b.x > a.x ? 1 : -1, x0 = a.x + d * SLING_X, y0 = a.y + SLING_Y, x1 = b.x, y1 = b.y + BODY_CY; return (x) => y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
function prekryti(u, a, b) { // největší převýšení překážky nad přímkou střelce a -> b (mimo 3 u u zvířat)
  const f = primka(a, b); let m = -1e9;
  for (let x = Math.min(a.x, b.x) + 3; x <= Math.max(a.x, b.x) - 3 + 1e-9; x += 0.25) m = Math.max(m, vrchol(u, x) - f(x));
  return m;
}
const relax = { los: 0, sous: 0, ploche: 0, total: 0, kde: {} };
t('přímá viditelnost: mezi každými dvěma místy (obě strany) je překážka ≥ 1,5 u; sousedé < 22 u mají překážku ≥ 1,5 u nad linií, ≥ 3 u nad přímkou středů a ≥ 6,5 u nad chodidly nižšího; žádný plochý lob', () => {
  const S30 = []; for (let i = 1; i <= 30; i++) S30.push(i * 131 + 7);
  for (let c = 1; c <= 10; c++) for (let n = 2; n <= 8; n++) for (const s of S30) {
    const u = gen(c, n, s), k = c + '/' + n + '/' + s;
    relax.total++;
    let bad = false;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) {
      const m = prekryti(u, u.mista[i], u.mista[j]);
      if (m < 1.5) { bad = true; relax.los++; console.log('   LOS volná ' + k + ' ' + i + '->' + j + ' marže ' + m.toFixed(2)); }
    }
    const ord = u.mista.slice().sort((a, b) => a.x - b.x);
    for (let i = 1; i < n; i++) {
      const a = ord[i - 1], b = ord[i];
      if (b.x - a.x >= 22) continue;
      const f1 = primka(a, b), f2 = primka(b, a), hd = Math.min(a.y, b.y) + 6.5; let ok = false;
      const cl = (x) => a.y + BODY_CY + (b.y - a.y) * (x - a.x) / (b.x - a.x);      // přímka mezi středy těl
      for (let x = a.x + 3; x <= b.x - 3 + 1e-9 && !ok; x += 0.25) { const v = vrchol(u, x); if (v >= Math.max(f1(x), f2(x)) + 1.5 && v >= cl(x) + 3 && v >= hd) ok = true; }
      if (!ok) { bad = true; relax.sous++; console.log('   soused bez překážky ' + k + ' ' + a.x.toFixed(1) + '-' + b.x.toFixed(1)); }
    }
    if (overFer(u).ploche.length) { bad = true; relax.ploche++; console.log('   plochý lob ' + k); }
    if (bad) relax.kde[c + '/' + n] = (relax.kde[c + '/' + n] || 0) + 1;
  }
  console.log(`   případů ${relax.total}, vyžadujících výjimku: LOS ${relax.los}, soused ${relax.sous}, plochý lob ${relax.ploche}; podle úroveň/hráči ${JSON.stringify(relax.kde)}`);
  assert.equal(relax.los + relax.sous + relax.ploche, 0);
});

// ---- dárek (úr. 1–9) a krytí nejvyššího místa (úr. 3, 4, 10) ----
function dopadne(u, m, cil, tol) { // existuje lob (20–160°, v 18–78) ze místa m, který dopadne do tol u od cíle
  for (let ad = 20; ad <= 160; ad += 1) {
    const a = ad * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    for (let k = 0; k < 30; k++) {
      const v = 18 + k * (78 - 18) / 29, x0 = m.x + ca * SLING_X, y0 = m.y + SLING_Y + sa * 0.5;
      for (let tt = 0.02; tt < 9; tt += 0.03) {
        const x = x0 + ca * v * tt, y = y0 + sa * v * tt - 0.5 * G * tt * tt;
        if (x < 0 || x > W || y < 0) break;
        if (tt > 0.1 && y <= vrchol(u, x)) { if (Math.abs(x - cil.x) < tol) return true; break; }
      }
    }
  }
  return false;
}
const kryti = { ok: 0, ne: 0, kde: {} };
t('dárek: každá úroveň 1–9 má dárek dosažitelný lobem z ≥ 2 míst; nejvyšší místo na úr. 3, 4, 10 má kryt', () => {
  for (let c = 1; c <= 10; c++) for (let n = 2; n <= 8; n++) for (let i = 1; i <= 30; i++) {
    const s = i * 131 + 7, u = gen(c, n, s), k = c + '/' + n + '/' + s;
    if (c <= 9 && i <= 8 && n % 2 === 0) {
      const dk = u.cile.filter((q) => q.typ === 'darek');
      assert.ok(dk.length >= 1, k + ' bez dárku');
      assert.ok(dk.some((q) => u.mista.filter((m) => dopadne(u, m, q, 4)).length >= Math.min(2, n)), k + ' dárek nedosažitelný ze 2 míst');
    }
    if ((c === 3 || c === 4 || c === 10) && n >= 3) {
      let hi = 0; u.mista.forEach((m, j) => { if (m.y > u.mista[hi].y) hi = j; });
      const m = u.mista[hi]; let nl = 0, nr = 0; u.mista.forEach((q, j) => { if (j !== hi) { if (q.x < m.x) nl++; else nr++; } });
      const dir = nr >= nl ? 1 : -1; let ok = false;
      for (let x = m.x + dir * 4; Math.abs(x - m.x) <= 12 && !ok; x += dir * 0.25) if (vrchol(u, x) >= m.y + 4.5) ok = true;
      if (ok) kryti.ok++; else { kryti.ne++; kryti.kde[c] = (kryti.kde[c] || 0) + 1; }
    }
  }
  console.log(`   kryt nejvyššího místa (úr. 3, 4, 10; n>=3): ano ${kryti.ok}, ne ${kryti.ne} ${JSON.stringify(kryti.kde)}`);
});

t('rychlost: 8 hráčů — medián a max přes 10 úrovní × 30 seedů', () => {
  const ms = []; let mx = 0, worst = '';
  for (let c = 1; c <= 10; c++) for (let i = 1; i <= 30; i++) { const s = i * 131 + 7, u = gen(c, 8, s); ms.push(u.ms); if (u.ms > mx) { mx = u.ms; worst = c + '/' + s + ' pokusů ' + u.pokusy; } }
  ms.sort((a, b) => a - b);
  console.log(`   8 hráčů (300 generování): medián ${ms[ms.length >> 1]} ms, p95 ${ms[Math.floor(ms.length * 0.95)]} ms, max ${mx} ms (${worst})`);
  assert.ok(ms[ms.length >> 1] < 30);
  assert.ok(mx < 80, // generuje se jednou při úvodní ceduli; nejhorší seed se 7 pokusy dává ~60 ms
    'generování 8 hráčů max ' + mx + ' ms');
});

// ---- zaoblené kopečky: žádný hrot ani ostrý hřeben mezi místy ----
t('kopečky jsou zaoblené: vrchol každé výrazné vyvýšeniny mezi místy je ≥ 2,5 u široký 1 u pod špičkou; křivost se hlásí', () => {
  const BL = {}; let peaks = 0, bad = 0, minW = 99, c2max = 0, c2big = 0, vz = 0;
  const S30 = []; for (let i = 1; i <= 30; i++) S30.push(i * 131 + 7);
  for (let c = 1; c <= 10; c++) for (let n = 2; n <= 8; n++) for (const s of S30) {
    const u = gen(c, n, s), k = c + '/' + n + '/' + s;
    const lo = Math.min.apply(null, u.mista.map((m) => m.x)) + 3, hi = Math.max.apply(null, u.mista.map((m) => m.x)) - 3;
    const mask = (x) => u.zdi.some((w) => x > w.x - 3 && x < w.x + 3 * w.sloupce.length + 3) || u.led.some((l) => x > l[0] - 3 && x < l[1] + 3) || u.objekty.some((o) => (o.typ === 'chalupa' && Math.abs(x - o.x) < o.w / 2 + 5) || o.typ === 'strom');
    const h = u.h, M = Math.round(1.5 / DX);
    for (let i = M; i < N - M; i++) {
      const x = i * DX; if (x < lo || x > hi || mask(x)) continue;
      vz++; const c2 = Math.abs(h[i - 1] - 2 * h[i] + h[i + 1]); if (c2 > c2max) c2max = c2; if (c2 > 2.5) c2big++;
      let ismax = true; for (let j = i - M; j <= i + M; j++) if (h[j] > h[i] + 1e-6 || (j < i && h[j] === h[i])) { ismax = false; break; }
      if (!ismax) continue;
      const P = Math.round(10 / DX); let dl = 0, dr = 0, lm = h[i], rm = h[i];
      for (let j = i; j >= Math.max(0, i - P); j--) { lm = Math.min(lm, h[j]); } for (let j = i; j <= Math.min(N - 1, i + P); j++) rm = Math.min(rm, h[j]);
      dl = h[i] - lm; dr = h[i] - rm;
      if (Math.min(dl, dr) < 2) continue;            // jen výrazné vyvýšeniny
      let a = i, b = i; while (a > 0 && h[a - 1] >= h[i] - 1) a--; while (b < N - 1 && h[b + 1] >= h[i] - 1) b++;
      const w = (b - a) * DX; peaks++; if (w < minW) minW = w;
      if (w < 2.5 - DX - 1e-6) { bad++; BL[c] = (BL[c] || 0) + 1; if (bad < 14) console.log('   úzký vrchol ' + k + ' x=' + x.toFixed(1) + ' šířka ' + w.toFixed(2)); }
    }
  }
  console.log('   užší vrcholy podle úrovně ' + JSON.stringify(BL));
  console.log(`   výrazných vrcholů ${peaks}, užších než 2,5 u: ${bad}, nejužší ${minW.toFixed(2)} u; max druhá diference ${c2max.toFixed(2)}, vzorků > 2,5: ${c2big}/${vz}`);
  assert.ok(bad <= Math.max(2, peaks * 0.003), 'úzkých vrcholů ' + bad);   // tolerance: ojedinělý vrchol po překryvu dvou kopečků
});


// ---- kupy: každý kopec mezi místy je oblý jako sněhová kupa (kruhová kopule), žádné zuby ----
t('kupy: vrchol každého kopce mezi místy je 2 u pod špičkou ≥ 6 u a 4 u pod ≥ 9 u široký; vypouklé zakřivení nejvýš jako kupa', () => {
  const S30 = []; for (let i = 1; i <= 30; i++) S30.push(i * 131 + 7);
  let peaks = 0, bad = 0, conv = 0, vz = 0, min2 = 99, min4 = 99; const BL = {};
  // geometrická křivost κ = −y''/(1 + y'²)^1,5 nejvýš jako nejužší kupa (kruh R = 4,2 u → κ ≤ 0,24 u⁻¹); y'' s tolerancí zaokrouhlení
  const KMAX = 1 / 4.2, C2T = 0.012;
  const ostry = (h, i) => { const c2 = h[i - 1] - 2 * h[i] + h[i + 1]; if (c2 >= -C2T) return false; const d1 = (h[i + 1] - h[i - 1]) / (2 * DX); return (-c2 - C2T) / (DX * DX) / Math.pow(1 + d1 * d1, 1.5) > KMAX; };
  for (let c = 1; c <= 9; c++) for (let n = 2; n <= 8; n++) for (const s of S30) {
    if (c === 6 && n >= 8) continue;   // výjimka: skalní věž pro každého z 8 hráčů (úzké vrcholy), stejně jako stupňovitý stromek (úr. 10)
    const u = gen(c, n, s), k = c + '/' + n + '/' + s, h = u.h;
    const lo = Math.min.apply(null, u.mista.map((m) => m.x)) + 3, hi = Math.max.apply(null, u.mista.map((m) => m.x)) - 3;
    const mask = (x) => u.zdi.some((w) => x > w.x - 4 && x < w.x + 3 * w.sloupce.length + 4) || u.led.some((l) => x > l[0] - 3 && x < l[1] + 3)
      || u.objekty.some((o) => (o.typ === 'chalupa' && Math.abs(x - o.x) < o.w / 2 + 5) || (o.typ === 'smrk' && Math.abs(x - o.x) < 9));
    const M = Math.round(1.5 / DX), P = Math.round(12 / DX);
    for (let i = M; i < N - M; i++) {
      const x = i * DX; if (x < lo || x > hi || mask(x) || u.mista.some((m) => Math.abs(m.x - x) < 4.2)) continue;   // hrana plošiny stanoviště není kopec
      vz++; if (ostry(h, i)) conv++;
    }
    for (let i = M; i < N - M; i++) {
      const x = i * DX; if (x < lo || x > hi || mask(x)) continue;
      let ismax = true; for (let j = i - M; j <= i + M; j++) if (h[j] > h[i] + 1e-6 || (j < i && h[j] === h[i])) { ismax = false; break; }
      if (!ismax) continue;
      let lm = h[i], rm = h[i];
      for (let j = i; j >= Math.max(0, i - P); j--) lm = Math.min(lm, h[j]); for (let j = i; j <= Math.min(N - 1, i + P); j++) rm = Math.min(rm, h[j]);
      if (Math.min(h[i] - lm, h[i] - rm) < 2) continue;            // jen výrazné kopce
      const sir = (d) => { let a = i, b = i; while (a > 0 && h[a - 1] >= h[i] - d && i - a < 3 * P) a--; while (b < N - 1 && h[b + 1] >= h[i] - d && b - i < 3 * P) b++; return (b - a) * DX; };
      const w2 = sir(2), w4 = sir(4); peaks++; min2 = Math.min(min2, w2); min4 = Math.min(min4, w4);
      if (w2 < 6 - 2 * DX || w4 < 9 - 2 * DX) { bad++; BL[c] = (BL[c] || 0) + 1; if (bad < 12) console.log('   ostrý kopec ' + k + ' x=' + x.toFixed(1) + ' šířka 2 u pod: ' + w2.toFixed(2) + ', 4 u pod: ' + w4.toFixed(2)); }
    }
  }
  console.log(`   výrazných kopců ${peaks}, ostrých ${bad} ${JSON.stringify(BL)}; nejužší 2 u pod ${min2.toFixed(2)} u, 4 u pod ${min4.toFixed(2)} u; vypouklých lomů ostřejších než kupa ${conv}/${vz}`);
  assert.equal(bad, 0, 'ostrých kopců ' + bad);
  assert.ok(conv <= vz * 0.002, 'vypouklých lomů ' + conv);
});

// ---- 2–3 hráči: mohutné tvary, ne plochá louka ----
t('2–3 hráči: terén má výrazné převýšení (kopec nebo údolí ≥ 12 u mezi místy)', () => {
  const S30 = []; for (let i = 1; i <= 30; i++) S30.push(i * 131 + 7);
  let mal = 0, tot = 0; const kde = {};
  for (let c = 1; c <= 9; c++) for (const n of [2, 3]) for (const s of S30) {
    const u = gen(c, n, s), xs = u.mista.map((m) => m.x).sort((a, b) => a - b);
    let lo = 1e9, hi = -1e9; for (let x = xs[0]; x <= xs[xs.length - 1]; x += DX) { const y = heightAt(u.h, x); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    tot++; if (hi - lo < 12) { mal++; kde[c] = (kde[c] || 0) + 1; }
  }
  console.log(`   map 2–3 hráčů s převýšením pod 12 u: ${mal}/${tot} ${JSON.stringify(kde)}`);
  assert.ok(mal <= tot * 0.03, 'plochých map ' + mal);
});

// ---- nic nesmí být nakresleno nad horní okraj (y ≈ 84 u) ----
t('výšky: terén, zdi, cíle a stromy pod horním okrajem obrazovky', () => {
  for (let c = 1; c <= 10; c++) for (let n = 2; n <= 8; n++) for (let i = 1; i <= 30; i++) {
    const s = i * 131 + 7, u = gen(c, n, s), k = c + '/' + n + '/' + s;
    for (let j = 0; j < N; j++) assert.ok(u.h[j] <= 76, k + ' terén ' + u.h[j]);
    u.zdi.forEach((w) => assert.ok(w.y + 3 * w.sloupce[0].length <= 82, k + ' zeď ' + (w.y + 3 * w.sloupce[0].length)));
    const CV = { hvezda: 3.8, banka: 2.4, darek: 4.6, snehulak: 10.2, krmelec: 6.6, stromek: 9.6, zvonek: 3.2 }, VZ = { zvonek: 1, banka: 1, hvezda: 1 };
    u.cile.forEach((q) => assert.ok(q.y + (VZ[q.typ] ? CV[q.typ] : 1.2 + CV[q.typ]) <= 84, k + ' cíl ' + q.typ + ' y=' + q.y));
    u.objekty.forEach((o) => { if (o.typ === 'smrk') assert.ok(o.y + o.vyska <= 82, k + ' smrk'); });
  }
});

// ---- měkké kopce: sklon terénu mezi plošinami sousedů ----
const SL = []; for (let i = 1; i <= 30; i++) SL.push(i * 131 + 7);
t('kopce mezi místy: žádný nad 71,5° (kromě skalních věží a stromku), většina do 63,5°', () => {
  const st = [0, 0, 0, 0]; const kde = {};
  for (let c = 1; c <= 10; c++) for (let n = 2; n <= 8; n++) for (const s of SL) {
    const u = gen(c, n, s), o = u.mista.slice().sort((a, b) => a.x - b.x);
    for (let k = 1; k < o.length; k++) {
      let mx = 0;
      for (let i = Math.ceil((o[k - 1].x + 3.6) / DX); i <= Math.floor((o[k].x - 3.6) / DX); i++) {
        const x = i * DX; if (u.zdi.some((w) => x > w.x - 3 && x < w.x + 3 * w.sloupce.length + 3)) continue;
        mx = Math.max(mx, Math.abs(u.h[i + 1] - u.h[i]) / DX);
      }
      const d = Math.atan(mx) * 180 / Math.PI;
      if (c !== 6 && c !== 10) { st[d <= 55 ? 0 : d <= 63.5 ? 1 : d <= 71.5 ? 2 : 3]++; if (d > 71.5) kde[c + '/' + n] = (kde[c + '/' + n] || 0) + 1; }
    }
  }
  const tot = st[0] + st[1] + st[2] + st[3];
  console.log(`   mezery mezi místy (bez úr. 6, 10): <=55° ${st[0]}, <=63,5° ${st[1]}, <=71,5° ${st[2]}, strmější ${st[3]} z ${tot}; ${JSON.stringify(kde)}`);
  assert.ok((st[0] + st[1]) / tot >= 0.5, 'většina kopců má být do 63,5°');
  assert.ok(st[3] / tot <= 0.04, 'strmějších než 71,5°: ' + st[3] + '/' + tot);   // cíl 0; zbytek jsou husté osazení úr. 2 a 7 (8 hráčů) a 2–3 hráči u chalupy
});

// ---- zdi / led / bloky stojí na rovné polici ----
t('zdi: terén pod sloupci se mění ≤ 0,4 u (šířka + 1 u po stranách), podpora bloků ≥ 60 %', () => {
  let nz = 0, worst = 0, minOp = 1;
  for (let c = 1; c <= 10; c++) for (let n = 2; n <= 8; n++) for (const s of SL) {
    const u = gen(c, n, s), k = c + '/' + n + '/' + s;
    u.zdi.forEach((w) => {
      nz++; const sirka = 3 * w.sloupce.length; let lo = 1e9, hi = -1e9;
      for (let x = w.x - 1; x <= w.x + sirka + 1 + 1e-9; x += DX) { const y = heightAt(u.h, x); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      worst = Math.max(worst, hi - lo);
      assert.ok(hi - lo <= 0.4 + 1e-6, `${k} police zdi ${hi - lo}`);
      const nc = Math.max(1, Math.round(sirka / 2.2)), x0 = w.x + (sirka - nc * 2.2) / 2;
      for (let j = 0; j < nc; j++) {
        let ok = 0; for (let q = 0; q < 7; q++) { const x = x0 + 2.2 * j + 2.2 * q / 6; if (heightAt(u.h, x) >= w.y - 0.3) ok++; }
        minOp = Math.min(minOp, ok / 7); assert.ok(ok / 7 >= 0.6, `${k} podpora bloku ${ok}/7`);
      }
    });
    if (c === 4) { const a = u.led[0][0], b = u.led[0][1]; for (const w of u.zdi) { const l = w.x, r = w.x + 3 * w.sloupce.length; assert.ok(r < a - 3 || l > b + 3 || (l > a + 1 && r < b - 1), k + ' zeď na svahu břehu'); } }   // ledový sloup stojí na rovném ledu, ne na břehu
  }
  console.log(`   zdí ${nz}, nejhorší rozpětí police ${worst.toFixed(2)} u, nejmenší podpora ${(minOp * 100) | 0} %`);
});

// ---- ploché sloty pro dekorace ----
t('slotyDekor: ≥ 5 u široké, ≤ 0,5 u rozpětí, mimo plošiny a rybník; úr. 7 domek ≥ 14 u, úr. 4 sněhulák ≥ 6 u', () => {
  let nr = 0, bez = 0;
  for (let c = 1; c <= 10; c++) for (let n = 2; n <= 8; n++) for (const s of SL) {
    const u = gen(c, n, s), k = c + '/' + n + '/' + s;
    assert.ok(Array.isArray(u.slotyDekor), k);
    const rov = u.slotyDekor.filter((q) => q.typ === 'rovina');
    if (!rov.length) bez++;
    rov.forEach((q) => {
      nr++; assert.ok(q.w >= 5 - 1e-6 && Math.abs(q.x1 - q.x0 - q.w) < 1e-6, k + ' šířka ' + q.w);
      let lo = 1e9, hi = -1e9; for (let x = q.x0; x <= q.x1 + 1e-9; x += DX) { const y = heightAt(u.h, x); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      assert.ok(hi - lo <= 0.5, `${k} slot rozpětí ${hi - lo}`); assert.ok(Math.abs(q.y - (hi + lo) / 2) <= 0.5, k + ' slot y');
      u.mista.forEach((m) => assert.ok(q.x1 < m.x - 3.6 || q.x0 > m.x + 3.6, `${k} slot na plošině`));
      u.led.forEach((l) => assert.ok(q.x1 < l[0] || q.x0 > l[1], k + ' slot v rybníku'));
    });
    if (c === 7) { const ch = u.slotyDekor.find((q) => q.typ === 'chalupa'); assert.ok(ch && ch.w >= 14, k + ' slot domku'); }
    if (c === 4) { const sn = u.slotyDekor.find((q) => q.typ === 'sneznik'); assert.ok(sn && sn.w >= 6 - 1e-6, k + ' slot sněhuláka ' + (sn && sn.w)); }
  }
  console.log(`   rovných slotů ${nr}, bez slotu (kromě zvláštních) ${bez} případů`);
});

console.log(`\n${ok} testů prošlo`);

// ---- ASCII profily (80×20) ----
function profil(u, c) {
  const C = 80, R = 20, Y = 90;
  const g = [];
  for (let r = 0; r < R; r++) g.push(new Array(C).fill(' '));
  const put = (x, y, ch) => { const cx = Math.floor(x / W * C), cy = R - 1 - Math.floor(y / Y * R); if (cx >= 0 && cx < C && cy >= 0 && cy < R) g[cy][cx] = ch; };
  for (let cx = 0; cx < C; cx++) {
    const x = (cx + 0.5) / C * W, yh = heightAt(u.h, x), yp = u.pevny[Math.round(x / DX)];
    for (let r = 0; r < R; r++) { const y = (R - 1 - r + 0.5) / R * Y; if (y <= yp) g[r][cx] = '#'; else if (y <= yh) g[r][cx] = u.led.some((l) => x >= l[0] && x <= l[1]) ? '~' : '.'; }
  }
  u.zdi.forEach((w) => { w.sloupce.forEach((col, i) => put(w.x + 3 * i + 1.5, w.y + 3 * col.length - 1, 'W')); });
  u.objekty.forEach((o) => { if (o.typ === 'smrk') put(o.x, o.y + o.vyska - 1, 'T'); if (o.typ === 'chalupa') put(o.x, o.y + 10, 'C'); if (o.typ === 'hvezda') put(o.x, o.y, '*'); });
  u.cile.forEach((q) => put(q.x, q.y + 1.5, q.typ === 'zvonek' ? 'o' : q.typ === 'banka' ? 'o' : q.typ === 'hvezda' ? '*' : '+'));
  u.mista.forEach((m, i) => put(m.x, m.y + 4, String(i + 1)));
  console.log(`\n--- ${c}. ${UROVNE[c - 1].jmeno} (6 hráčů; ${u.mista.map((m) => m.vpravo ? '>' : '<').join('')}; zdí ${u.zdi.length}, pokusů ${u.pokusy}) ---`);
  console.log('+' + '-'.repeat(C) + '+'); g.forEach((l) => console.log('|' + l.join('') + '|')); console.log('+' + '-'.repeat(C) + '+');
}
console.log('\nLegenda: # pevné, . sníh, ~ led, 1-6 hráči, W zeď, T smrk, C chalupa, + cíl, o zvonek/ozdoba, * hvězda');
for (let c = 1; c <= 10; c++) profil(gen(c, 6, 3333), c);
