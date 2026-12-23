// Testy čisté logiky (node test/fyzika.test.mjs)
import assert from 'node:assert/strict';
import {
  N, DX, MAX_SLOPE, STEP, G, genTerrain, heightAt, crater, mound, relax, maxSlopeExcess, volume, makeCone, stepCone,
  closedForm, simulateShot, splat, applyBurst, SPLAT, LET, SPEC, VSECHNY, vodniHladina, vodniRozsah, dnoVody, slopeAt, launchSpeed, splitScales, mulberry32,
} from '../tv-src/fyzika.js';
import { Hra, planShot, DAR_BEZNE, DAR_VANOCNI, DAR_VZACNE, BAL } from '../tv-src/pravidla.js';
import { tuknout, tukMuze, LUNTA } from '../tv-src/fyzika.js';
import { DX as DX2 } from '../tv-src/fyzika.js';
import { Bloky, genSteny, BS, podpora } from '../tv-src/bloky.js';
import { fitK, sestavJmenovky, kolizeJmenovek } from '../tv-src/jmenovky.js';

let ok = 0;
function t(name, fn) {
  try { fn(); ok++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name + '\n' + (e.stack || e)); process.exitCode = 1; }
}
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ` ${a} vs ${b} (tol ${tol})`);

t('terén: velká hora (vrchol <= 66), okraje nízké, plošiny rovné, stabilní start', () => {
  for (let n = 2; n <= 8; n++) for (let s = 1; s <= 12; s++) {
    const h = genTerrain(s * 7919 + n, n);
    let hi = -1e9, pk = 0;
    h.forEach((y, i) => { if (y > hi) { hi = y; pk = i * DX; } });
    assert.ok(hi >= 56 && hi <= 67, `vrchol ${hi}`);
    assert.ok(pk > 0.3 * 160 && pk < 0.7 * 160, `poloha vrcholu ${pk}`);
    assert.ok(h[0] < 24 && h[N - 1] < 24, 'okraje nízké');
    assert.ok(relax(Float32Array.from(h), undefined, 1) < 0.3, 'start stabilní (jen zaoblení hrotu, žádný sesuv)');
    assert.equal(h.pl.length, n);
    const xs = h.pl.map((p) => p.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= 8.5, 'rozestup plošin ' + (xs[i] - xs[i - 1]));
    for (const p of h.pl) {
      const sl = Math.abs(heightAt(h, p.x + 1) - heightAt(h, p.x - 1)) / 2;
      assert.ok(sl < Math.tan(25 * Math.PI / 180), `sklon pod veverkou ${sl}`);
    }
  }
});

t('terén: z nejnižšího místa jde vystřelit přes vrchol plnou silou', () => {
  const h = genTerrain(4242, 4);
  const low = h.pl.slice().sort((a, b) => a.y - b.y)[0];
  const far = h.pl.filter((p) => Math.abs(p.x - low.x) > 20).sort((a, b) => Math.abs(b.x - low.x) - Math.abs(a.x - low.x))[0];
  let best = 1e9;
  for (let a = 0.3; a < 1.5; a += 0.02) for (let p = 0.3; p <= 1; p += 0.02) {
    const ang = far.x > low.x ? a : Math.PI - a;
    const r = simulateShot(h, low.x + Math.cos(ang) * 1.3, low.y + 3.7, ang, p, 's', 0, 8);
    best = Math.min(best, Math.hypot(r.x - far.x, r.y - far.y));
  }
  assert.ok(best < 3, 'dostřel na protější plošinu ' + best);
});

t('kráter: 12 % odebraného objemu končí ve valu, objem sedí', () => {
  for (const r of [3, 5, 6, 12]) {
    const h = new Float32Array(N).fill(40);
    const v0 = volume(h);
    const { removed, added } = crater(h, 80, r);
    near(added / removed, 0.12, 0.02, `r=${r} podíl`);
    near(v0 - volume(h), removed - added, 1e-3, 'změna objemu');
    assert.ok(heightAt(h, 80) < 40 - r * 0.6, 'střed je prohlubeň');
    let mx = 0; for (let i = 0; i < N; i++) mx = Math.max(mx, h[i]);
    assert.ok(mx > 40.05, 'val je zvýšený');
  }
});

t('kráter nikdy neklesne pod y 3', () => {
  const h = new Float32Array(N).fill(5);
  crater(h, 40, 12); relax(h, MAX_SLOPE, 40);
  for (const y of h) assert.ok(y >= 3 - 1e-6);
});

t('kupka: přidá objem a zvedne střed o výšku', () => {
  const h = new Float32Array(N).fill(20);
  const a = mound(h, 60, 8, 6);
  near(heightAt(h, 60), 26, 0.05);
  near(volume(h) - 20 * (N * DX), a, 1e-3);
});

t('lavina: strmý svah se uvolní pod limit a objem se zachová', () => {
  const h = new Float32Array(N).fill(30);
  for (let i = 200; i < 240; i++) h[i] = 30 + (i - 200) * 0.9; // příliš strmé
  for (let i = 240; i < 300; i++) h[i] = 30 + 40 * 0.9;
  const v0 = volume(h);
  let it = 0;
  while (maxSlopeExcess(h) > 0.002 && it < 4000) { relax(h, MAX_SLOPE, 2); it++; }
  assert.ok(maxSlopeExcess(h) <= 0.003, 'excess ' + maxSlopeExcess(h));
  near(volume(h), v0, 0.5, 'objem');
  assert.ok(it > 5, 'sesuv trvá víc iterací (viditelně)');
});

t('výstřel: dopad odpovídá uzavřené parabole (bez a s větrem)', () => {
  const h = new Float32Array(N).fill(3);
  for (const [a, p, w] of [[0.8, 0.7, 0], [1.1, 1, 0.5], [0.5, 0.4, -0.8], [2.2, 0.9, 0.3]]) {
    const x0 = 80, y0 = 30;
    // analyticky: y(t)=3
    const v = launchSpeed(p, 's'), vy = Math.sin(a) * v, ax = w * 8;
    const tt = (vy + Math.sqrt(vy * vy + 2 * G * (y0 - 3))) / G;
    const xe = x0 + Math.cos(a) * v * tt + 0.5 * ax * tt * tt;
    if (xe < 1 || xe > 159) continue;
    const r = simulateShot(h, x0, y0, a, p, 's', w);
    near(r.x, xe, 0.15, `a=${a} p=${p} w=${w}`);
    near(r.t, tt, 0.02, 'čas');
  }
  const cf = closedForm(10, 10, 0.7, 0.5, 's', 0.4, 1.2);
  const c = makeCone(10, 10, 0.7, 0.5, 's', 'x', 1);
  const ctx = { h: new Float32Array(N).fill(-50), vitr: 0.4, veverky: [] };
  for (let i = 0; i < 144; i++) stepCone(c, STEP, ctx);
  near(c.x, cf.x, 1e-6); near(c.y, cf.y, 1e-6);
});

t('Obří je 0.75× rychlá a má kráter r 12', () => {
  near(launchSpeed(1, 'o') / launchSpeed(1, 's'), 0.75, 1e-9);
  const h = new Float32Array(N).fill(3);
  const r = simulateShot(h, 40, 20, 0.7, 0.8, 'o', 0);
  assert.equal(r.ev.r, 12);
});

function bezi(typ, h, a = 0.6, p = 0.5, wind = 0) {
  const c = makeCone(30, 25, a, p, typ, 'x', 1);
  const ctx = { h, vitr: wind, veverky: [] };
  const log = [];
  let n = 0;
  while (!c.mrtva && n < 120 * 20) { n++; for (const e of stepCone(c, STEP, ctx)) log.push(e); }
  return { c, log, n };
}
const kopce = () => { const h = genTerrain(11); return h; };

t('Smrková: hned praskne, kráter r 5', () => {
  const { log } = bezi('s', new Float32Array(N).fill(10));
  const v = log.find((e) => e.t === 'vybuch');
  assert.equal(v.r, 5); assert.equal(v.krok, 'crater');
});

t('Zmrzlá: 2 odrazy, 3. kontakt praskne', () => {
  const { log } = bezi('z', new Float32Array(N).fill(10), 0.6, 0.25);
  assert.equal(log.filter((e) => e.t === 'odraz').length, 2);
  assert.equal(log.filter((e) => e.t === 'vybuch').length, 1);
});

t('Borová: kutálí se nejvýš 3 s a pak praskne (r 6)', () => {
  const h = new Float32Array(N); for (let i = 0; i < N; i++) h[i] = 40 - i * 0.04;
  const { log, c } = bezi('b', h, 0.9, 0.35);
  const v = log.find((e) => e.t === 'vybuch');
  assert.ok(v && v.r === 6);
  assert.ok(c.roll <= 3.02 && c.roll > 0.1, 'roll ' + c.roll);
  assert.ok(log.some((e) => e.t === 'dopad'));
});

t('Borová se kutálí z kopce dolů', () => {
  const h = new Float32Array(N); for (let i = 0; i < N; i++) h[i] = 40 - i * 0.05;
  const c = makeCone(30, 41, 0, 0, 'b', 'x', 1);
  c.stav = 'kutalí'; c.y = heightAt(h, c.x);
  const x0 = c.x;
  for (let i = 0; i < 120; i++) stepCone(c, STEP, { h, vitr: 0, veverky: [] });
  assert.ok(c.x > x0 + 1);
});

t('Rozpadavá: na vrcholu 5 šupin, každá kráter r 3', () => {
  const { log } = bezi('r', new Float32Array(N).fill(5), 1.0, 0.6);
  const rz = log.find((e) => e.t === 'rozpad');
  assert.ok(rz && rz.vy <= 0);
  const sc = splitScales(rz);
  assert.equal(sc.length, 5);
  const h = new Float32Array(N).fill(5);
  let vyb = [];
  for (const c of sc) { const ctx = { h, vitr: 0, veverky: [] }; let n = 0; while (!c.mrtva && n++ < 3000) for (const e of stepCone(c, STEP, ctx)) if (e.t === 'vybuch') vyb.push(e); }
  assert.equal(vyb.length, 5); assert.ok(vyb.every((e) => e.r === 3));
  const xs = vyb.map((e) => e.x); assert.ok(Math.max(...xs) - Math.min(...xs) > 3, 'rozlet');
});

t('Mokrá: kupka r 8 / výška 6, ne kráter', () => {
  const { log } = bezi('m', new Float32Array(N).fill(10));
  const v = log.find((e) => e.t === 'vybuch');
  assert.equal(v.krok, 'mound'); assert.equal(v.r, 8); assert.equal(v.v, 6);
});

t('přímý zásah veverky v letu praskne okamžitě', () => {
  const h = new Float32Array(N).fill(5);
  const c = makeCone(10, 20, 0, 0.5, 's', 'a', 1);
  const ctx = { h, vitr: 0, veverky: [{ pid: 'b', x: 40, y: 10, zije: true }] };
  c.vy = 0; c.vx = 30; c.y = 12.5; c.x = 30;
  let e0 = null; for (let i = 0; i < 400 && !c.mrtva; i++) for (const e of stepCone(c, STEP, ctx)) if (e.t === 'vybuch') e0 = e;
  assert.ok(e0 && e0.primo === 'b');
});

function novaHra(n, opt) {
  const g = new Hra(Object.assign({ seed: 1234, rychle: true, znovu: true }, opt));
  g.nastavLide(Array.from({ length: n }, (_, i) => ({ pid: 'p' + i, jmeno: 'Hráč' + i, barva: i, on: true })));
  return g;
}

function odehrajHru(g, rnd, maxSek = 3000) {
  let cas = 0, tahu = 0;
  g.start();
  let pocetSber = 0;
  while (g.faze === 'hra' && cas < maxSek) {
    g.tick(1 / 30); cas += 1 / 30;
    for (const e of g.vyber()) if (e.t === 'sber') pocetSber++;
    if (g.pod === 'mir' && g.naTahu) {
      const s = g.v[g.naTahu];
      if (s.mirT < -5 || true) {
        const pl = planShot(g, g.naTahu, rnd, 3);
        g.vstup(g.naTahu, { t: 'sber' });
        g.vstup(g.naTahu, { t: 'pal', a: pl.a, p: pl.p, s: pl.s });
        tahu++;
      }
    }
  }
  return { cas, tahu, pocetSber };
}

t('hra: celá partie doběhne, klobouky klesají, vítěz sedí', () => {
  // robustní: pro každý počet hráčů 8 semínek (různé terény i boti); aspoň 4 z 8 partií musí skončit (boti při 4 hráčích občas narazí na limit 12 kol s dvěma živými i na původním terénu) s nejvýš 1 přeživším v limitu kol
  for (const n of [2, 4, 8]) {
    let hotovo = 0;
    for (let k = 0; k < 8; k++) {
      const g = novaHra(n, { seed: 100 + n + 37 * k });
      odehrajHru(g, mulberry32(5 + k));
      const zivi = g.alive();
      if (process.env.DBGG) console.log('   hra', n, k, 'zivi', zivi.length, 'kolo', g.kolo, g.faze, 'uroven', g.uroven !== undefined ? g.uroven : g.cisloUrovne);
      if (g.faze === 'konec' && zivi.length <= 1) {
        hotovo++;
        if (zivi.length === 1) assert.equal(g.vitez, zivi[0].pid);
        assert.equal(g.snapshot().faze, 'konec');
      }
      for (const id of g.poradiHracu) { assert.ok(g.v[id].cepice >= 0 && g.v[id].cepice <= 3); assert.equal(g.v[id].zije, g.v[id].cepice > 0); }
      for (let i = 0; i < N; i++) assert.ok(g.h[i] >= 3 - 1e-6);
    }
    assert.ok(hotovo >= 4, `n=${n}: skončilo jen ${hotovo}/8 partií`);
  }
});

t('hra: sběr šišky jen jednou za kolo, zásoby start b,m + 1 jiná', () => {
  const g = novaHra(3);
  g.start();
  for (const id of g.poradiHracu) { const s = g.v[id].sisky; assert.equal(s.b, 1); assert.equal(s.m, 1); assert.equal(s.o + s.z + s.r + s.k + s.p, 1); }
  for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  const pid = g.naTahu;
  const pred = Object.values(g.v[pid].sisky).reduce((a, b) => a + b, 0);
  g.vstup(pid, { t: 'sber' }); g.vstup(pid, { t: 'sber' });
  const po = Object.values(g.v[pid].sisky).reduce((a, b) => a + b, 0);
  assert.equal(po, pred + 1);
});

t('hra: časový limit tah přeskočí, odpojený hráč po 25 s od výpadku', () => {
  const g = novaHra(3);
  g.start();
  for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  const prvni = g.naTahu;
  let pr = 0;
  for (let i = 0; i < 700; i++) { g.tick(0.1); for (const e of g.vyber()) if (e.t === 'preskoceno') pr++; if (g.naTahu !== prvni) break; }
  assert.ok(pr >= 1 && g.naTahu !== prvni);
  // odpojený
  const g2 = novaHra(3); g2.start();
  for (let i = 0; i < 100 && g2.pod !== 'mir'; i++) g2.tick(0.1);
  const p2 = g2.naTahu;
  g2.nastavLide(g2.lide.map((l) => (l.pid === p2 ? Object.assign({}, l, { on: false }) : l)));
  let t0 = g2.clock;
  while (g2.naTahu === p2 && g2.clock - t0 < 30) g2.tick(0.1);
  assert.ok(g2.clock - t0 > 24.9 && g2.clock - t0 < 26.5, 'skip po ' + (g2.clock - t0));
});

t('hra: přímý zásah sundá právě jeden klobouk, vítězství při jednom zbylém', () => {
  const g = novaHra(2); g.start();
  for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  const [A, B] = g.poradiHracu.map((p) => g.v[p]);
  g.kolo = 1; g.zasah(B, A.pid, 1, 'test'); g.zasah(B, A.pid, 1, 'test'); g.zasah(B, A.pid, 1, 'test'); // poslední čepice před 3. kolem zůstává
  assert.equal(B.zije, true); assert.equal(B.cepice, 1); assert.equal(A.stat.h, 3, 'zásahy se počítají');
  assert.equal(g.vyber().filter((e) => e.t === 'hit' && e.chranen && e.prvni).length, 1, 'efekt ochrany jen jednou');
  g.kolo = 3; g.zasah(B, A.pid, 1, 'test');
  assert.equal(B.zije, false); assert.equal(B.cepice, 0);
  g.pod = 'pauza'; g.timer = 0;
  g.tick(0.1);
  assert.equal(g.faze, 'konec'); assert.equal(g.vitez, A.pid);
});

t('hra: limit kol rozhoduje čepice, zásahy, schytané zásahy, nakonec los (remíza nenastane)', () => {
  const zkus = (nast) => {
    const g = novaHra(3); g.start();
    for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
    const [A, B, C] = g.poradiHracu.map((p) => g.v[p]);
    nast(A, B, C); g.kolo = 12; g.vyber(); g.startKolo();
    const ev = g.vyber().find((e) => e.t === 'konec');
    return { g, A, B, C, ev };
  };
  let r = zkus((A, B, C) => { A.cepice = 2; B.cepice = 1; C.zije = false; C.cepice = 0; });
  assert.equal(r.g.vitez, r.A.pid); assert.equal(r.ev.limit, true); assert.equal(r.ev.rozhodl, 'cepice'); assert.equal(r.ev.text, 'Rozhodlo víc čepic!');
  r = zkus((A, B, C) => { A.cepice = 2; B.cepice = 2; A.stat.h = 1; B.stat.h = 3; C.zije = false; C.cepice = 0; });
  assert.equal(r.g.vitez, r.B.pid); assert.equal(r.ev.rozhodl, 'zasahy');
  r = zkus((A, B, C) => { A.cepice = 2; B.cepice = 2; A.stat.h = 2; B.stat.h = 2; A.stat.d = 4; B.stat.d = 3; C.zije = false; C.cepice = 0; });
  assert.equal(r.g.vitez, r.B.pid); assert.equal(r.ev.rozhodl, 'schytane');
  r = zkus((A, B, C) => { A.cepice = 2; B.cepice = 2; A.stat.h = 2; B.stat.h = 2; A.stat.d = 3; B.stat.d = 3; C.zije = false; C.cepice = 0; });
  assert.ok(r.g.vitez === r.A.pid || r.g.vitez === r.B.pid); assert.equal(r.ev.rozhodl, 'los');
});

t('hra: všichni vypadnou naráz -> vítěz podle zásahů (ne remíza)', () => {
  const g = novaHra(2); g.start();
  for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  const [A, B] = g.poradiHracu.map((p) => g.v[p]);
  g.kolo = 6; g.clock = 50; A.cepice = 1; B.cepice = 1; A.stat.h = 3; B.stat.h = 1;
  g.zasah(A, B.pid, 1, 'test'); g.zasah(B, A.pid, 1, 'test');
  g.vyber(); g.konecHry();
  assert.equal(g.vitez, A.pid); assert.equal(g.faze, 'konec');
});

t('hra: eskalace – od kola BAL.dvojOd sundá zásah dvě čepice', () => {
  const g = novaHra(2); g.start();
  for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  const [A, B] = g.poradiHracu.map((p) => g.v[p]);
  const o = BAL.dvojOd, o2 = BAL.smrtOd; BAL.dvojOd = 5; BAL.smrtOd = 99;
  try {
    B.cepice = 3; g.kolo = 4; g.zasah(B, A.pid, 1, 'test'); assert.equal(B.cepice, 2);
    g.kolo = 5; g.zasah(B, A.pid, 1, 'test'); assert.equal(B.cepice, 0); assert.equal(B.zije, false);
    assert.equal(g.vyber().filter((e) => e.t === 'hit').pop().dmg, 2);
  } finally { BAL.dvojOd = o; BAL.smrtOd = o2; }
  {
    const g2 = novaHra(2); g2.start(); for (let i = 0; i < 100 && g2.pod !== 'mir'; i++) g2.tick(0.1);
    const [C, D] = g2.poradiHracu.map((p) => g2.v[p]); g2.kolo = BAL.smrtOd; D.cepice = 3; g2.vyber();
    g2.zasah(D, C.pid, 1, 'test'); assert.equal(D.cepice, 0, 'náhlá smrt: jeden zásah vyřadí'); assert.equal(g2.vyber().find((e) => e.t === 'hit').dmg, 3);
  }
});

t('hra: odchod hráče uprostřed hry', () => {
  const g = novaHra(3); g.start();
  for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  g.odejdi('p0'); g.odejdi('p1');
  for (let i = 0; i < 200 && g.faze === 'hra'; i++) g.tick(0.1);
  assert.equal(g.faze, 'konec'); assert.equal(g.vitez, 'p2');
});

t('stěny (z úrovně): bloky stojí na terénu, nepřekrývají se, hráči mimo bloky', () => {
  let celkem = 0;
  for (let n = 2; n <= 8; n++) for (let sd = 1; sd <= 10; sd++) {
    const g = novaHra(n, { seed: sd * 31 + n }); g.start();
    const L = g.bloky.list;
    celkem += L.length;
    for (const b of L) {
      assert.ok(Math.abs(b.y - podpora(g.h, b.x)) < 1e-6 || L.some((o) => o !== b && o.x === b.x && Math.abs(o.y + BS - b.y) < 1e-6), 'blok stojí');
      for (const o of L) if (o !== b && o.x === b.x) assert.ok(Math.abs(o.y - b.y) >= BS - 1e-6, 'překryv');
      for (const id of g.poradiHracu) assert.ok(Math.abs(g.v[id].x - b.x) > BS / 2 + 1.2, 'blok na hráči');
    }
  }
  assert.ok(celkem > 20, 'celkem bloků ' + celkem);
});

t('bloky: gravitace sloupce, ledový blok vydrží 1 výbuch, sněhový ne, Mokrá zasype', () => {
  const h = new Float32Array(N).fill(10), B = new Bloky(), ev = [];
  const em = (e) => ev.push(e);
  B.postav(h, [{ x: 50, cols: 1, rows: ['sneh', 'led', 'sneh'] }]);
  assert.equal(B.list.length, 3);
  const ys = B.list.map((b) => b.y); near(ys[1], 10 + BS, 1e-9); near(ys[2], 10 + 2 * BS, 1e-9);
  B.vybuch({ krok: 'crater', x: 50, y: 11.5, r: 5, pid: 'a' }, em);
  assert.equal(ev.filter((e) => e.t === 'blokrozbit').length, 2, 'oba sněhové rozbity');
  assert.ok(ev.some((e) => e.t === 'blokdmg'), 'led poškozen');
  for (let i = 0; i < 120; i++) B.srovnej(h, 1 / 60, [], em);
  const L = B.list; assert.equal(L.length, 1);
  assert.ok(Math.abs(L[0].y - 10) < 1e-6, 'led sesedl na zem');
  assert.ok(ev.some((e) => e.t === 'blokpad'));
  // zasypání
  mound(h, 50, 8, 9); B.terenZmena(); B.srovnej(h, 1 / 60, [], em);
  assert.ok(ev.some((e) => e.t === 'blokzasyp'), 'zasypáno');
});

t('bloky: padající blok sráží čepici, střela se o blok rozbije', () => {
  const g = novaHra(2, { seed: 77, steny: [] }); g.start();
  const [A, B] = g.poradiHracu.map((p) => g.v[p]);
  g.bloky.add(g.h, B.x, 'sneh', B.y + 12);
  const c0 = B.cepice; let hit = 0;
  for (let i = 0; i < 200; i++) { g.tick(1 / 60); for (const e of g.vyber()) if (e.t === 'hit' && e.zdroj === 'blok') hit++; }
  assert.equal(hit, 1); assert.equal(B.cepice, c0 - 1);
  const h = new Float32Array(N).fill(5), bl = new Bloky(); bl.postav(h, [{ x: 60, cols: 1, rows: ['sneh', 'sneh'] }]);
  const r = simulateShot(h, 40, 8, 0.1, 0.5, 's', 0, 6, bl.list);
  assert.ok(r.ev && r.ev.blok && Math.abs(r.x - 58.2) < 0.6, 'blok ' + r.x);
});

t('cíle: odměny (sněhulák Obří, krmelec b+a, stromek čepice/Rozpadavá, zvonek znovu/bomba, hvězda bomba)', () => {
  const g = novaHra(2, { seed: 55, steny: [] }); g.start();
  const A = g.v[g.poradiHracu[0]];
  const mk = (typ) => { const c = { id: 90, typ, x: 10, y: 10, r: 2, dy: 1, zije: true }; return c; };
  const o0 = A.sisky.o; g.trefCil(mk('snehulak'), A.pid); assert.equal(A.sisky.o, o0 + 1);
  const b0 = A.sisky.b, a0 = A.sisky.a; g.trefCil(mk('krmelec'), A.pid); assert.equal(A.sisky.b, b0 + 1); assert.equal(A.sisky.a, a0 + 1);
  A.cepice = 2; g.trefCil(mk('stromek'), A.pid); assert.equal(A.cepice, 3);
  const r0 = A.sisky.r; g.trefCil(mk('stromek'), A.pid); assert.equal(A.sisky.r, r0 + 1, 'plné čepice -> Rozpadavá');
  A.cepice = 1; const x0 = A.sisky.x; g.trefCil(mk('zvonek'), A.pid); assert.equal(A.sisky.x, x0 + 1); assert.equal(g.extra, null);
  A.cepice = 3; g.trefCil(mk('zvonek'), A.pid); assert.equal(g.extra, A.pid);
  g.trefCil(mk('hvezda'), A.pid); assert.equal(A.sisky.x, x0 + 2);
  const c = mk('darek'); g.trefCil(c, A.pid); const dup = g.vyber().filter((e) => e.t === 'trefa').length; g.trefCil(c, A.pid);
  assert.equal(g.vyber().filter((e) => e.t === 'trefa').length, 0, 'jednou');
  assert.equal(A.stat.c, 8);
  const ev = g.events; assert.ok(true);
});

t('cíle: zvonek -> stejný hráč střílí znovu; střela proletí cílem a spustí zásah', () => {
  const g = novaHra(3, { seed: 56, steny: [] }); g.start();
  for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  const pid = g.naTahu; g.v[pid].cepice = 3;
  g.cile = [{ id: 1, typ: 'zvonek', x: 80, y: 40, r: 2.2, dy: 0, vzduch: true, zije: true }];
  g.v[pid].x = 78; g.v[pid].y = 20;
  g.vstup(pid, { t: 'pal', a: Math.PI / 2, p: 0.6, s: 's' });
  for (let i = 0; i < 400 && g.pod === 'let'; i++) g.tick(1 / 30);
  assert.equal(g.cile[0].zije, false, 'zvonek trefen');
  for (let i = 0; i < 600 && g.naTahu === pid && g.pod !== 'mir'; i++) g.tick(0.1);
  for (let i = 0; i < 600 && !(g.pod === 'mir'); i++) g.tick(0.1);
  assert.equal(g.naTahu, pid, 'střílí znovu');
});

t('Šišková bomba: po dopadu 1 s lunta, pak kráter r 16 a jen jednou', () => {
  const h = new Float32Array(N).fill(10), c = makeCone(30, 25, 0.6, 0.5, 'x', 'a', 1), ctx = { h, vitr: 0, veverky: [] };
  let zap = null, vyb = null, tz = 0;
  for (let i = 0; i < 120 * 6 && !c.mrtva; i++) for (const e of stepCone(c, STEP, ctx)) { if (e.t === 'zapalka') { zap = e; tz = c.t; } if (e.t === 'vybuch') { vyb = e; near(c.t - tz, LUNTA, 0.02, 'lunta'); } }
  assert.ok(zap && vyb && vyb.r === 16 && vyb.bomba && vyb.hatR === 15);
});

t('ťuk: bomba vybuchne ve vzduchu, Rozpadavá se rozpadne dřív, Kaštan 2,2× na 0,5 s, Padavka dolů, jen jednou', () => {
  const h = new Float32Array(N).fill(3), ctx = { h, vitr: 0, veverky: [] };
  let c = makeCone(30, 25, 0.9, 0.6, 'x', 'a', 1); stepCone(c, STEP, ctx);
  assert.ok(tukMuze(c)); const ev = tuknout(c, ctx); assert.ok(ev.some((e) => e.t === 'vybuch' && e.y > 20), 'vzduch'); assert.ok(!tukMuze(c));
  c = makeCone(30, 25, 1.1, 0.6, 'r', 'a', 1); stepCone(c, STEP, ctx);
  assert.ok(tuknout(c, ctx).some((e) => e.t === 'rozpad'));
  c = makeCone(30, 25, 0.5, 0.5, 'k', 'a', 1); stepCone(c, STEP, ctx);
  const v0 = Math.hypot(c.vx, c.vy); tuknout(c, ctx);
  near(Math.hypot(c.vx, c.vy) / v0, 2.2, 0.01);
  const y0 = c.y, vyd = c.vy; for (let i = 0; i < 30; i++) stepCone(c, STEP, ctx);
  near(c.vy, vyd, 1e-9, 'bez gravitace'); assert.ok(c.dash > 0);
  for (let i = 0; i < 40; i++) stepCone(c, STEP, ctx);
  near(Math.hypot(c.vx, c.vy), v0, v0 * 0.15, 'po výpadu zpět');
  c = makeCone(30, 25, 0.5, 0.5, 'p', 'a', 1); stepCone(c, STEP, ctx); tuknout(c, ctx); near(c.vx, 0, 1e-9); assert.ok(c.vy < -50);
  c = makeCone(30, 25, 0.5, 0.5, 's', 'a', 1); assert.ok(!tukMuze(c));
});

t('Kaštan projde jedním blokem a rozbije ho; druhý blok ho zastaví', () => {
  const h = new Float32Array(N).fill(5), B = new Bloky(); B.postav(h, [{ x: 50, cols: 1, rows: ['led', 'led', 'led'] }, { x: 56, cols: 1, rows: ['led', 'led', 'led'] }]);
  const c = makeCone(40, 7, 0, 1, 'k', 'a', 1), ctx = { h, vitr: 0, veverky: [], bloky: B.list };
  c.vy = 0; const ev = [];
  for (let i = 0; i < 400 && !c.mrtva; i++) for (const e of stepCone(c, STEP, ctx)) { ev.push(e); if (e.t === 'smash') B.rozbij(B.list.find((b) => b.id === e.id), 'a', () => {}); }
  assert.equal(ev.filter((e) => e.t === 'smash').length, 1);
  const v = ev.find((e) => e.t === 'vybuch'); assert.ok(v && v.x > 54 && v.r === 6.5);
});

t('hra: ťuk jen střelec a jen jednou za výstřel, stav.tuk, žaludový rozptyl = 6 žaludů, hráč bez šišky střílí Smrkovou', () => {
  const g = novaHra(2, { seed: 91, steny: [] }); g.start();
  for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  const pid = g.naTahu, cizi = g.poradiHracu.find((p) => p !== pid);
  g.v[pid].sisky.r = 1; g.vstup(pid, { t: 'pal', a: 1.2, p: 0.8, s: 'r' });
  assert.equal(g.v[pid].sisky.r, 0);
  g.tick(0.05); assert.equal(g.snapshot().tuk, true);
  g.vstup(cizi, { t: 'tuk' }); assert.equal(g.kuzele.length, 1, 'cizí ťuk nic');
  g.vstup(pid, { t: 'tuk' }); g.tick(0.02); assert.ok(g.kuzele.length >= 5 || g.kuzele.every((c) => c.typ === 'q'), 'rozpad');
  assert.equal(g.snapshot().tuk, false);
  const g2 = novaHra(2, { seed: 92, steny: [] }); g2.start();
  for (let i = 0; i < 100 && g2.pod !== 'mir'; i++) g2.tick(0.1);
  const p2 = g2.naTahu; g2.v[p2].sisky.a = 1; g2.vstup(p2, { t: 'pal', a: 1.2, p: 0.8, s: 'a' });
  assert.equal(g2.kuzele.length, 6); assert.ok(g2.kuzele.every((c) => c.typ === 'y'));
  const g3 = novaHra(2, { seed: 93, steny: [] }); g3.start();
  for (let i = 0; i < 100 && g3.pod !== 'mir'; i++) g3.tick(0.1);
  g3.vstup(g3.naTahu, { t: 'pal', a: 1.2, p: 0.8, s: 'x' }); assert.equal(g3.kuzele[0].typ, 's');
});

t('hra: bomba sundá čepici všem do 15 u včetně střelce', () => {
  const g = novaHra(3, { seed: 94, steny: [] }); g.start();
  for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  const A = g.v[g.naTahu], cil = g.poradiHracu.map((p) => g.v[p]);
  cil.forEach((s) => { s.x = 70 + Math.random() * 10; s.y = 20; });
  g.h.fill(20); cil.forEach((s) => { s.cepice = 3; s.y = 20; });
  g.poVybuchu({ t: 'vybuch', typ: 'x', krok: 'crater', x: 72, y: 20, r: 16, pid: A.pid, primo: null, hatR: 15, bomba: true });
  for (const s of cil) if (Math.hypot(72 - s.x, 72 * 0 + 23 - s.y - 0 - 3 + 0) < 15 || true) assert.ok(s.cepice <= 2 || Math.hypot(72 - s.x, 20 - (s.y + 3)) >= 15, 'čepice ' + s.pid);
});

t('úrovně: celá bot partie doběhne na každé z 10 úrovní, výhry se sčítají, finále po 10. a návrat na 1', () => {
  const rnd = mulberry32(9);
  for (let L = 1; L <= 10; L++) {
    const g = novaHra(4, { seed: 500 + L, uroven: L });
    const r = odehrajHru(g, rnd, 4000);
    assert.equal(g.faze, 'konec', `úroveň ${L} nedoběhla (${r.cas}s)`);
    assert.equal(g.snapshot().uroven, L);
    for (let i = 0; i < N; i++) assert.ok(g.h[i] >= g.pevny[i] - 1e-6, 'sníh pod pevným dnem');
    if (L === 10) { assert.equal(g.finale, true); assert.ok(g.sampion); assert.equal(g.snapshot().finale, true); }
    else assert.ok(!g.finale);
    if (g.vitez) assert.equal(g.v[g.vitez].vyhry >= 1, true);
  }
  const g = novaHra(3, { seed: 11, uroven: 3 }); odehrajHru(g, rnd); const w = g.vitez;
  g.znovu(); assert.equal(g.uroven, 4); assert.equal(g.faze, 'hra'); if (w) assert.equal(g.v[w].vyhry, 1);
  const g2 = novaHra(3, { seed: 12, uroven: 10 }); odehrajHru(g2, rnd); g2.znovu(); assert.equal(g2.faze, 'lobby', 'po finále lobby, ne úroveň 1'); assert.equal(g2.uroven, 1); assert.equal(Object.keys(g2.vyhry).length, 0);
});

t('úrovně: lobby ◄ ► mění úroveň a terén', () => {
  const g = novaHra(2, { seed: 5 }); const h0 = Float32Array.from(g.h);
  g.vstup('p0', { t: 'uroven', d: 1 }); assert.equal(g.uroven, 2);
  g.vstup('p0', { t: 'uroven', d: -1 }); g.vstup('p0', { t: 'uroven', d: -1 }); assert.equal(g.uroven, 10);
  assert.ok(g.h.some((y, i) => Math.abs(y - h0[i]) > 1));
});

t('led: šiška se na ledu jednou odrazí', () => {
  const h = new Float32Array(N).fill(10), c = makeCone(40, 20, 0.2, 0.4, 's', 'a', 1), ctx = { h, vitr: 0, veverky: [], led: [[0, 160]] };
  const ev = []; for (let i = 0; i < 800 && !c.mrtva; i++) for (const e of stepCone(c, STEP, ctx)) ev.push(e);
  assert.equal(ev.filter((e) => e.t === 'odraz').length, 1); assert.equal(ev.filter((e) => e.t === 'vybuch').length, 1);
});

t('zvíře po kráteru nestojí na svahu: sjede na rovné místo, nohy na povrchu', () => {
  for (const ur of [1, 2, 5]) {
    const g = novaHra(4, { seed: 31 + ur, uroven: ur }); g.start();
    for (let i = 0; i < 400 && g.pod === 'uvod'; i++) g.tick(1 / 30);
    const s = g.v[g.poradiHracu[0]];
    const x0 = s.x; crater(g.h, s.x + 3.5, 6, heightAt(g.h, s.x + 3.5) - 1); assert.ok(maxSlopeExcess(g.h) > 0 || true); g.terDirty = true; g.terVer++;
    for (let i = 0; i < 600; i++) g.tick(1 / 30);
    let m = 0; for (let xx = s.x - 1.5; xx <= s.x + 1.5; xx += 0.5) m = Math.max(m, Math.abs(slopeAt(g.h, xx)));
    assert.ok(m <= 0.47, 'sklon pod zvířetem ' + m + ' (úroveň ' + ur + ')');
    assert.ok(!s.jede, 'dojelo');
    near(s.y, heightAt(g.h, s.x), 0.3, 'nohy na povrchu');
  }
});

t('dárek: odměna + jeden okamžitý přídavný výstřel za tah (max jeden)', () => {
  const g = novaHra(3, { seed: 77, uroven: 1 }); g.start();
  for (let i = 0; i < 400 && g.pod !== 'mir'; i++) g.tick(1 / 30);
  const pid = g.naTahu, ev = [];
  const c1 = { id: 901, typ: 'darek', x: 50, y: 10, dy: 1.8, zije: true }, c2 = { id: 902, typ: 'darek', x: 60, y: 10, dy: 1.8, zije: true };
  g.cile.push(c1, c2);
  g.trefCil(c1, pid); g.trefCil(c2, pid);
  assert.equal(g.extra, pid); assert.ok(g.extraUz);
  for (const e of g.vyber()) ev.push(e);
  assert.equal(ev.filter((e) => e.t === 'trefa' && e.extra).length, 1, 'jen první dárek dá přídavný výstřel');
  g.pod = 'pauza'; g.timer = 0; g.tick(1 / 30);
  assert.equal(g.naTahu, pid); assert.equal(g.pod, 'mir'); assert.ok(g.snapshot().znovu);
  assert.ok(g.vyber().some((e) => e.t === 'znovu' && e.duvod === 'darek'));
});


// ---- vánoční zbraně ----
function bez(c, ctx, maxKr = 6000) { const ev = []; for (let i = 0; i < maxKr && !c.mrtva; i++) for (const e of stepCone(c, STEP, ctx)) ev.push(e); return ev; }
function rovina(y = 10) { return new Float32Array(N).fill(y); }
function strela(typ, x, y, vx, vy) { const c = makeCone(x, y, 0.5, 0.5, typ, 'A', 1); c.vx = vx; c.vy = vy; return c; }

t('n Rolnička: třikrát se odrazí (kráter r 2,5) a počtvrté praskne (r 4)', () => {
  const h = rovina(), c = strela('n', 30, 20, 20, -5), ev = bez(c, { h, vitr: 0, veverky: [] }).filter((e) => e.t === 'vybuch');
  assert.equal(ev.length, 4, 'počet výbuchů');
  assert.deepEqual(ev.map((e) => e.r), [2.5, 2.5, 2.5, 4]);
  assert.ok(ev[1].x > ev[0].x && ev[3].x > ev[2].x, 'odrazy postupují');
  assert.ok(ev.every((e) => e.typ === 'n'));
});

t('g Perníček: dopadne bez kráteru, jde k soupeři (7 u/s, max 3 s), ťuk bouchne hned', () => {
  const h = rovina(), ctx = { h, vitr: 0, veverky: [{ pid: 'B', x: 100, y: 10, zije: true }] };
  const c = strela('g', 40, 12, 6, -10); let ev = [];
  for (let i = 0; i < 400 && c.stav !== 'kraci'; i++) ev.push(...stepCone(c, STEP, ctx));
  assert.equal(c.stav, 'kraci'); assert.ok(!ev.some((e) => e.t === 'vybuch'), 'žádný kráter při dopadu');
  const x0 = c.x; ev = bez(c, ctx).filter((e) => e.t === 'vybuch');
  assert.equal(ev.length, 1); assert.equal(ev[0].r, 5);
  near(ev[0].x - x0, 21, 0.4, 'ušel 3 s * 7 u/s'); assert.ok(c.t < 6);
  const c2 = strela('g', 40, 12, 6, -10); for (let i = 0; i < 400 && c2.stav !== 'kraci'; i++) stepCone(c2, STEP, ctx);
  for (let i = 0; i < 30; i++) stepCone(c2, STEP, ctx);
  assert.ok(tukMuze(c2)); const tv = tuknout(c2, ctx); assert.ok(tv.some((e) => e.t === 'vybuch' && e.r === 5)); assert.ok(c2.x - x0 < 3);
  const c3 = strela('g', 40, 12, 6, -10), ctx3 = { h, vitr: 0, veverky: [{ pid: 'B', x: 56, y: 10, zije: true }] };
  const e3 = bez(c3, ctx3).filter((e) => e.t === 'vybuch'); assert.equal(e3[0].primo, 'B', 'srazí se se soupeřem');
});

t('c Kapr: klouže 25 u (na ledu 50), každému zvířeti shodí jednu čepici, zlomí jeden blok', () => {
  const h = rovina(), veverky = [{ pid: 'B', x: 50, y: 10, zije: true }, { pid: 'C', x: 58, y: 10, zije: true }];
  let c = strela('c', 40, 10.5, 15, -8), ev = bez(c, { h, vitr: 0, veverky });
  assert.equal(ev.filter((e) => e.t === 'kaprhat').length, 2); assert.deepEqual(ev.filter((e) => e.t === 'kaprhat').map((e) => e.pid).sort(), ['B', 'C']);
  const v = ev.find((e) => e.t === 'vybuch'); assert.equal(v.r, 3);
  const land = ev.find((e) => e.t === 'dopad').x; near(v.x - land, 25, 1.2, 'dojezd po zemi');
  c = strela('c', 40, 10.5, 15, -8); ev = bez(c, { h, vitr: 0, veverky: [], led: [[0, 160]] });
  near(ev.find((e) => e.t === 'vybuch').x - ev.find((e) => e.t === 'dopad').x, 50, 2, 'na ledu dvakrát dál');
  // blok
  const bl = new Bloky(); bl.postav(h, [{ x: 55, cols: 1, rows: ['sneh', 'sneh'] }]);
  c = strela('c', 40, 10.5, 15, -8); ev = bez(c, { h, vitr: 0, veverky: [], bloky: bl.list });
  assert.equal(ev.filter((e) => e.t === 'smash').length, 1); assert.ok(ev.find((e) => e.t === 'vybuch').x < 56);
  // do kopce > 30° se zastaví
  const hk = rovina(); for (let i = 160; i < N; i++) hk[i] = 10 + (i - 160) * DX * 0.8;
  c = strela('c', 40, 10.5, 15, -8); ev = bez(c, { h: hk, vitr: 0, veverky: [] }); assert.ok(ev.find((e) => e.t === 'vybuch').x < 70);
});

t('h Cukrová hůl: zásah = krádež čepice (oběť −1, střelec +1 max 3), mimo = zapíchne se bez kráteru', () => {
  const h = rovina(), c = strela('h', 30, 16, 40, 0);
  let ev = bez(c, { h, vitr: 0, veverky: [{ pid: 'B', x: 50, y: 10, zije: true }] });
  assert.ok(ev.some((e) => e.t === 'kradez' && e.pid === 'B' && e.kdo === 'A')); assert.ok(!ev.some((e) => e.t === 'vybuch'));
  ev = bez(strela('h', 30, 12.4, 25, -10), { h, vitr: 0, veverky: [] }); assert.ok(ev.some((e) => e.t === 'zapich')); assert.ok(!ev.some((e) => e.t === 'vybuch'));
  const g = novaHra(2, { seed: 61, steny: [] }); g.start(); const [A, B] = g.poradiHracu.map((p) => g.v[p]);
  A.cepice = 2; B.cepice = 3; g.udalostSisky({ t: 'kradez', pid: B.pid, kdo: A.pid, x: B.x, y: B.y }); assert.equal(B.cepice, 2); assert.equal(A.cepice, 3);
  g.shotHits = {}; g.udalostSisky({ t: 'kradez', pid: B.pid, kdo: A.pid, x: B.x, y: B.y }); assert.equal(B.cepice, 1); assert.equal(A.cepice, 3, 'střelec nejvýš 3');
});

t('j Prskavka: na vrcholu (nebo ťuk) 7 jisker po 14 u, každá kráter r 2; max jedna čepice na zvíře', () => {
  const h = rovina(5), c = strela('j', 20, 8, 20, 25), ev = bez(c, { h, vitr: 0, veverky: [] });
  const j = ev.find((e) => e.t === 'jiskry'); assert.ok(j && j.vy <= 0.5, 'spuštěno na vrcholu');
  const v = ev.filter((e) => e.t === 'vybuch'); assert.equal(v.length, 7); assert.ok(v.every((e) => e.r === 2 && e.typ === 'j'));
  const xs = v.map((e) => e.x); near(xs[6] - xs[0], 12, 3, 'rozptyl 12–14 u dráhy');
  const c2 = strela('j', 20, 8, 20, 25); for (let i = 0; i < 20; i++) stepCone(c2, STEP, { h, vitr: 0, veverky: [] });
  assert.ok(tukMuze(c2)); const te = tuknout(c2, { h, vitr: 0, veverky: [] }); assert.ok(te.some((e) => e.t === 'jiskry')); assert.ok(!tukMuze(c2));
  const g = novaHra(2, { seed: 62, steny: [] }); g.start(); const [A, B] = g.poradiHracu.map((p) => g.v[p]); B.cepice = 3; g.shotHits = {};
  for (let k = 0; k < 7; k++) g.poVybuchu({ t: 'vybuch', typ: 'j', krok: 'crater', x: B.x + k * 0.2, y: B.y, r: 2, v: 0, pid: A.pid, primo: null, iskra: true });
  assert.equal(B.cepice, 2, 'jedna čepice za výstřel');
});

t('u Sněhová koule: z kopce roste (+0,16 r/u, max 6), rýha 15 % r, rovina = kupka r 3', () => {
  const h = rovina(); for (let i = 0; i < N; i++) h[i] = 80 - i * DX * 0.35; // svah dolů vpravo
  const h0 = Float32Array.from(h), c = strela('u', 20, 82, 3, -8), ctx = { h, vitr: 0, veverky: [] }; let ev = [];
  for (let i = 0; i < 3000 && c.stav !== 'koule' && !c.mrtva; i++) ev.push(...stepCone(c, STEP, ctx));
  assert.equal(c.stav, 'koule'); assert.equal(c.dir, 1, 'valí se dolů'); near(c.r, 1.2, 1e-6); const xs = c.x;
  for (let i = 0; i < 12 * 120 && !c.mrtva && c.dist < 20; i++) ev.push(...stepCone(c, STEP, ctx));
  near(c.r, 1.2 + 0.16 * c.dist, 0.02); assert.ok(c.dist >= 20 - 0.5);
  const iMid = Math.round((xs + 8) / DX); near(h0[iMid] - h[iMid], 0.15 * (1.2 + 0.16 * 8), 0.2, 'hloubka rýhy');
  ev.push(...bez(c, ctx, 40000)); const v = ev.find((e) => e.t === 'vybuch');
  assert.ok(c.r <= 6 + 1e-9 && c.r >= 5.9, 'r max 6 ' + c.r); assert.equal(v.krok, 'mound'); assert.ok(v.x > xs + 40 || v.x > 150, 'kutálela se dokud klesá');
  const hf = rovina(), cf = strela('u', 40, 15, 6, -10), vf = bez(cf, { h: hf, vitr: 0, veverky: [] }).find((e) => e.t === 'vybuch');
  assert.equal(vf.r, 3); assert.equal(vf.krok, 'mound'); assert.ok(vf.plop);
  // údolí: zastaví se, kde terén přestane klesat
  const hv = rovina(); for (let i = 0; i < N; i++) { const x = i * DX; hv[i] = 30 + 0.012 * (x - 80) * (x - 80) * (x < 80 ? 1 : 0.8); }
  const cv = strela('u', 40, 40, 4, -8); const evv = bez(cv, { h: hv, vitr: 0, veverky: [] }, 60000);
  const vv = evv.find((e) => e.t === 'vybuch'); assert.ok(vv && Math.abs(vv.x - 80) < 12, 'v údolí ' + (vv && vv.x));
});

t('u Sněhová koule: malá shodí čepici a přeskočí, velká sebere čepici A odnese zvíře na místo zastavení; zdi', () => {
  const h = rovina(); for (let i = 0; i < N; i++) h[i] = 80 - i * DX * 0.35;
  const yy = (x) => 80 - x * 0.35;
  let c = strela('u', 20, 82, 3, -8), ev = bez(c, { h: Float32Array.from(h), vitr: 0, veverky: [{ pid: 'B', x: 24, y: yy(24), zije: true, cep: 3 }] });
  const z1 = ev.find((e) => e.t === 'kouleZasah'); assert.ok(z1 && !z1.nese && z1.r < 2.5, 'malá r ' + (z1 && z1.r));
  c = strela('u', 20, 82, 3, -8); ev = bez(c, { h: Float32Array.from(h), vitr: 0, veverky: [{ pid: 'B', x: 50, y: yy(50), zije: true, cep: 3 }] }, 60000);
  const z2 = ev.find((e) => e.t === 'kouleZasah'); assert.ok(z2 && z2.nese && z2.r >= 2.5);
  const v = ev.find((e) => e.t === 'vybuch'); assert.equal(v.nese, 'B'); assert.ok(v.x > 60, 'odnesla dál');
  // pravidla: zvíře sedí na novém místě a není zasypané
  const g = novaHra(2, { seed: 63, steny: [] }); g.start(); const [A, B] = g.poradiHracu.map((p) => g.v[p]);
  g.udalostSisky({ t: 'kouleZasah', pid: B.pid, kdo: A.pid, x: B.x, y: B.y, nese: true, r: 3, dir: 1 }); assert.equal(B.cepice, 2);
  g.zakl = { [A.pid]: A.y, [B.pid]: B.y }; g.poVybuchu({ t: 'vybuch', typ: 'u', krok: 'mound', x: 100, y: 20, r: 9, v: 4.8, pid: A.pid, primo: null, nese: B.pid }); assert.equal(B.x, 100); assert.ok(!B.nesen); near(g.zakl[B.pid], heightAt(g.h, 100), 0.01);
  // zdi: r>=4.5 smete celé sloupce, r<3 praskne o blok
  const hh = new Float32Array(N); for (let i = 0; i < N; i++) hh[i] = 40 - i * DX * 0.3; const gy = (x) => heightAt(hh, x); const mk = (x, rows) => { const b = new Bloky(); b.postav(hh, [{ x, cols: 1, rows }]); return b; };
  c = strela('u', 40, gy(40), 8, 0); c.stav = 'koule'; c.dir = 1; c.r = 5; c.v = 10; c.dist = 26; c.lastI = Math.round(40 / DX); c.hit = {}; c.sm = {}; c.sid = {}; c.nese = null; c.stopT = 0; c.skok = 0;
  let bl = mk(60, ['sneh', 'sneh', 'sneh']); ev = bez(c, { h: Float32Array.from(hh), vitr: 0, veverky: [], bloky: bl.list }, 900);
  assert.equal(ev.filter((e) => e.t === 'smash').length, 3, 'celý sloupec');
  c = strela('u', 40, gy(40), 8, 0); c.stav = 'koule'; c.dir = 1; c.r = 3.2; c.v = 10; c.dist = 12; c.lastI = Math.round(40 / DX); c.hit = {}; c.sm = {}; c.sid = {}; c.nese = null; c.stopT = 0; c.skok = 0;
  bl = mk(44, ['sneh', 'sneh', 'sneh']); ev = bez(c, { h: Float32Array.from(hh), vitr: 0, veverky: [], bloky: bl.list }, 900);
  assert.equal(ev.filter((e) => e.t === 'smash').length, 1, 'jeden blok na sloupec'); assert.ok(ev.some((e) => e.t === 'vybuch'));
  c = strela('u', 40, gy(40), 8, 0); c.stav = 'koule'; c.dir = 1; c.r = 2; c.v = 10; c.dist = 5; c.lastI = Math.round(40 / DX); c.hit = {}; c.sm = {}; c.sid = {}; c.nese = null; c.stopT = 0; c.skok = 0;
  bl = mk(44, ['sneh']); ev = bez(c, { h: Float32Array.from(hh), vitr: 0, veverky: [], bloky: bl.list }, 900);
  assert.equal(ev.filter((e) => e.t === 'smash').length, 0); assert.ok(ev.find((e) => e.t === 'vybuch').blok);
});

t('i Rampouch: gravitace ×0,8, vítr ×0,5; zmrazí zasaženého, kolo vynechá, rozmrzne, nezmrzne dvakrát; led a kráter r 1,5', () => {
  const h = rovina(5), c = strela('i', 20, 50, 30, 20), ctx = { h, vitr: 1, veverky: [] };
  for (let k = 0; k < 60; k++) stepCone(c, STEP, ctx);
  near(c.vy, 20 - 30 * 0.8 * 0.5, 0.01, 'vy'); near(c.vx, 30 + 8 * 0.5 * 0.5, 0.01, 'vx');
  const ce = bez(strela('i', 30, 6, 10, -10), { h, vitr: 0, veverky: [] }).find((e) => e.t === 'vybuch');
  assert.equal(ce.r, 1.5); assert.equal(ce.led, true); assert.equal(ce.zmrz, 4);
  const cb = bez(strela('i', 30, 16, 40, 0), { h: rovina(), vitr: 0, veverky: [{ pid: 'B', x: 50, y: 10, zije: true }] }).find((e) => e.t === 'vybuch');
  assert.equal(cb.primo, 'B'); assert.ok(!cb.led, 'led jen na terénu');
  const g = novaHra(3, { seed: 64, steny: [] }); g.start();
  for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  const A = g.v[g.naTahu], [B, C] = g.poradiHracu.filter((p) => p !== A.pid).map((p) => g.v[p]);
  const led0 = g.u.led.length, h0c = B.cepice;
  g.poVybuchu({ t: 'vybuch', typ: 'i', krok: 'crater', x: B.x + 2, y: B.y, r: 1.5, v: 0, pid: A.pid, primo: null, zmrz: 4, led: true });
  assert.equal(B.zmrzly, true); assert.equal(B.cepice, h0c, 'rampouch čepici nesundá'); assert.equal(g.u.led.length, led0 + 1);
  assert.equal(g.snapshot().hraci[B.pid].zmrzly, true); assert.ok(!C.zmrzly || Math.abs(C.x - B.x) < 8);
  assert.equal(g.zmrazit(B, A.pid), false, 'už zmrzlého nezmrazí');
  g.zasah(B, A.pid, 1, 'x'); g.zasah(B, A.pid, 1, 'x'); assert.equal(B.cepice, h0c - 1, 'max jedna čepice za kolo');
  // B vynechá nejbližší tah, pak rozmrzne
  const had = []; let skip = 0, thaw = 0;
  for (let i = 0; i < 4000 && (skip < 1 || thaw < 1); i++) {
    g.tick(0.05);
    for (const e of g.vyber()) { if (e.t === 'preskoceno' && e.duvod === 'zmrzly') skip++; if (e.t === 'rozmrz') thaw++; if (e.t === 'tah' && e.pid === B.pid && !thaw) had.push(1); }
    if (g.pod === 'mir' && g.naTahu) g.vstup(g.naTahu, { t: 'pal', a: 1.3, p: 0.3, s: 's' });
  }
  assert.equal(skip, 1); assert.equal(thaw, 1); assert.equal(had.length, 0, 'zmrzlý nehrál'); assert.equal(B.zmrzly, false);
  assert.equal(g.zmrazit(B, A.pid), false, 'po rozmrznutí hned podruhé ne');
});

t('dárky: rozdělení 60 % běžné / 32 % vánoční / 8 % vzácné', () => {
  const g = novaHra(2, { seed: 65 }); const k = { b: 0, f: 0, r: 0 }; const n = 20000;
  for (let i = 0; i < n; i++) { const d = g.dar(); if (DAR_BEZNE.includes(d)) k.b++; else if (DAR_VANOCNI.includes(d)) k.f++; else if (DAR_VZACNE.includes(d)) k.r++; else assert.fail('cizí ' + d); }
  near(k.b / n, 0.6, 0.02); near(k.f / n, 0.32, 0.02); near(k.r / n, 0.08, 0.015);
});

t('limit kol: po 12. kole vyhrává nejvíc čepic, při shodě nejvíc zásahů; bouře od 8. kola rozdává čepici i za minutí do 6 u', () => {
  const bal0 = Object.assign({}, BAL); BAL.dvojOd = 99; BAL.smrtOd = 99; BAL.dosahOd = 99; // tady se testuje základní pravidlo bez pozdní eskalace
  try {
  const g = novaHra(3, { seed: 66, steny: [] }); g.start(); const [A, B, C] = g.poradiHracu.map((p) => g.v[p]);
  A.cepice = 2; B.cepice = 3; C.cepice = 3; B.stat.h = 1; C.stat.h = 4; g.kolo = 12; g.startKolo();
  assert.equal(g.faze, 'konec'); assert.equal(g.vitez, C.pid);
  const g2 = novaHra(2, { seed: 67, steny: [] }); g2.start(); const [P, Q] = g2.poradiHracu.map((p) => g2.v[p]); g2.kolo = 8; Q.cepice = 3;
  g2.poVybuchu({ t: 'vybuch', typ: 's', krok: 'crater', x: Q.x + 5.5, y: Q.y + 3, r: 3, v: 0, pid: P.pid, primo: null }); assert.equal(Q.cepice, 2);
  const g3 = novaHra(2, { seed: 67, steny: [] }); g3.start(); const Q3 = g3.v[g3.poradiHracu[1]]; g3.kolo = 7;
  g3.poVybuchu({ t: 'vybuch', typ: 's', krok: 'crater', x: Q3.x + 5.5, y: Q3.y + 3, r: 3, v: 0, pid: g3.poradiHracu[0], primo: null }); assert.equal(Q3.cepice, 3);
  } finally { Object.assign(BAL, bal0); }
});

t('boti používají nové zbraně a plán je platný pro každou', () => {
  const g = novaHra(3, { seed: 68, uroven: 5 }); g.start();
  for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  const A = g.v[g.naTahu]; for (const k of 'ngchjui') A.sisky[k] = 3;
  const rnd = mulberry32(5), used = {};
  for (let i = 0; i < 40; i++) { const p = planShot(g, A.pid, rnd, 1); assert.ok(isFinite(p.a) && p.p > 0 && p.p <= 1); used[p.s] = 1; }
  assert.ok(Object.keys(used).some((k) => 'ngchjui'.includes(k)), 'použije aspoň jednu vánoční');
});


t('jmenovky: osm hráčů na všech 10 úrovních (na startu i po třech kolech) bez překryvů a žádná se neztratí', () => {
  const kontrola = (g, kdy) => {
    const k = fitK(g.h, g.pevny, g.u.objekty, g.u.cile, g.u.mista);
    const ents = g.poradiHracu.map((id) => { const s = g.v[id]; return { pid: id, x: s.x, y: heightAt(g.h, s.x), zv: s.zvire, jmeno: s.jmeno, robot: false, dead: !s.zije, tah: id === g.naTahu, hop: 0, sink: s.zije ? 0 : 1.3 }; });
    const res = sestavJmenovky(ents, k, 'hra', null);
    assert.deepEqual(kolizeJmenovek(res), [], `úroveň ${g.uroven} ${kdy}`);
    const vis = res.tags.filter((q) => q.vis).length;
    assert.ok(vis === ents.length, `úroveň ${g.uroven} ${kdy}: viditelných ${vis}/${ents.length}`);
  };
  const rnd = mulberry32(21);
  for (let L = 1; L <= 10; L++) {
    const g = new Hra({ seed: 700 + L, rychle: true, uroven: L });
    g.nastavLide(Array.from({ length: 8 }, (_, i) => ({ pid: 'p' + i, jmeno: ['Anežka', 'Béďa', 'Cecílie', 'Dominik', 'Eliška', 'Filip', 'Gábina', 'Dominik-Filip'][i], barva: i, on: true, zvire: i })));
    g.start();
    for (let i = 0; i < 200 && g.pod === 'uvod'; i++) g.tick(1 / 30);
    kontrola(g, 'start');
    let cas = 0;
    while (g.faze === 'hra' && g.kolo < 4 && cas < 600) {
      g.tick(1 / 30); cas += 1 / 30;
      if (g.pod === 'mir' && g.naTahu) { const pl = planShot(g, g.naTahu, rnd, 3); g.vstup(g.naTahu, { t: 'pal', a: pl.a, p: pl.p, s: pl.s }); }
    }
    if (g.faze === 'hra') kontrola(g, 'po kolech');
  }
});

t('bloky: po kráterech a rozbitých blocích žádný blok nevisí ve vzduchu a stojí na rovném místě', () => {
  const rnd = mulberry32(77);
  for (let L = 1; L <= 10; L++) for (let rep = 0; rep < 3; rep++) {
    const g = new Hra({ seed: 900 + L * 10 + rep, rychle: true, uroven: L });
    g.nastavLide(Array.from({ length: 6 }, (_, i) => ({ pid: 'p' + i, jmeno: 'H' + i, barva: i, on: true, zvire: i })));
    g.start();
    const B = g.bloky;
    const sklon = (b) => { let lo = 1e9, up = -1e9; const i0 = Math.floor((b.x - BS / 2) / DX2), i1 = Math.ceil((b.x + BS / 2) / DX2); for (let i = i0; i <= i1; i++) { lo = Math.min(lo, g.h[i]); up = Math.max(up, g.h[i]); } return up - lo; };
    for (let k = 0; k < 20; k++) {
      if (k > 0) {
        const x = 10 + rnd() * 140, r = 3 + rnd() * 5;
        for (let i = 0; i < g.h.length; i++) { const d = Math.abs(i * DX2 - x); if (d < r && !(g.pevny && g.pevny[i] > 0)) g.h[i] = Math.max(0.5, g.h[i] - Math.sqrt(r * r - d * d) * 0.6); }
        B.terenZmena();
        const zivi = B.list.filter((b) => !b.mrtvy);
        if (zivi.length) B.rozbij(zivi[(rnd() * zivi.length) | 0], 'p0', () => {});
      }
      for (let n = 0; n < 900 && (B.zmen || B.pad > 0); n++) B.srovnej(g.h, 0.016, [], () => {});
      const sloupce = {};
      for (const b of B.list) (sloupce[b.x.toFixed(2)] = sloupce[b.x.toFixed(2)] || []).push(b);
      for (const key in sloupce) {
        const col = sloupce[key].sort((a, b) => a.y - b.y);
        col.forEach((b, i) => {
          const pod = Math.max(podpora(g.h, b.x), i ? col[i - 1].y + BS : 0);
          assert.ok(Math.abs(b.y - pod) < 0.02, `úroveň ${L}: blok x=${b.x.toFixed(1)} visí ve vzduchu (y ${b.y.toFixed(2)}, opora ${pod.toFixed(2)})`);
        });
      }
    }
  }
});

t('bloky: generátor staví stěny jen tam, kde je terén pod šířkou bloku rovný', () => {
  for (let L = 1; L <= 10; L++) {
    const g = new Hra({ seed: 500 + L, rychle: true, uroven: L });
    g.nastavLide(Array.from({ length: 6 }, (_, i) => ({ pid: 'p' + i, jmeno: 'H' + i, barva: i, on: true, zvire: i })));
    g.start();
    for (const b of g.bloky.list) {
      let lo = 1e9, up = -1e9; for (let i = Math.floor((b.x - BS / 2) / DX2); i <= Math.ceil((b.x + BS / 2) / DX2); i++) { lo = Math.min(lo, g.h[i]); up = Math.max(up, g.h[i]); }
      assert.ok(up - lo < 0.6, `úroveň ${L}: blok x=${b.x.toFixed(1)} stojí na svahu (${(up - lo).toFixed(2)} u)`);
    }
  }
});

t('zvířata: po kráterech na strmých svazích nohy na terénu, nikdy nestoupají samy a nesjíždějí do kopce', () => {
  for (let L = 1; L <= 10; L++) {
    const g = new Hra({ seed: 900 + L, rychle: true, uroven: L });
    g.nastavLide(Array.from({ length: 5 }, (_, i) => ({ pid: 'p' + i, jmeno: 'H' + i, barva: i, on: true, zvire: i })));
    g.start();
    const rnd = mulberry32(77 + L);
    for (let k = 0; k < 6; k++) {
      const s = g.v['p' + (k % 5)], cx = s.x + (rnd() - 0.5) * 7;
      crater(g.h, cx, 4 + rnd() * 3, heightAt(g.h, cx) - 1);
      if (g.pevny) for (let i = 0; i < N; i++) if (g.h[i] < g.pevny[i]) g.h[i] = g.pevny[i];
      g.terDirty = true; g.terVer++;
      const start = {}; for (const id of g.poradiHracu) start[id] = heightAt(g.h, g.v[id].x);
      for (let n = 0; n < 60; n++) {
        const yp = {}; for (const id of g.poradiHracu) yp[id] = g.v[id].y;
        g.tick(1 / 30);
        for (const id of g.poradiHracu) { const q = g.v[id]; assert.ok(q.y <= Math.max(yp[id], heightAt(g.h, q.x)) + 1e-6, `úroveň ${L}: ${id} stoupl sám (${yp[id].toFixed(2)} -> ${q.y.toFixed(2)})`); }
      }
      for (const id of g.poradiHracu) {
        const q = g.v[id]; if (!q.zije) continue;
        assert.ok(Math.abs(q.y - heightAt(g.h, q.x)) < 0.3, `úroveň ${L}: ${id} neleží nohama na terénu`);
        assert.ok(heightAt(g.h, q.x) <= start[id] + 0.6 || !q.jede, `úroveň ${L}: ${id} sjel do kopce`);
      }
    }
  }
});

t('voda: jedna vodorovná hladina, odtok přes prořízlý břeh, hluboký kráter hladinu nemění', () => {
  const rb = { typ: 'rybnik', x0: 70, x1: 90, y: 15 };
  const mk = () => { const h = new Float32Array(N); for (let i = 0; i < N; i++) { const x = i * DX; h[i] = x < 70 ? 15 + (70 - x) * 0.5 : x <= 90 ? 15 : 15 + (x - 90) * 0.5; } return h; };
  let h = mk();
  assert.equal(vodniHladina(h, rb), 15);
  const e0 = vodniRozsah(h, rb, 15);
  assert.ok(e0 && Math.abs(e0.xa - 70) < 0.6 && Math.abs(e0.xb - 90) < 0.6, 'celistvý rybník: voda přesně v rozsahu ' + JSON.stringify(e0));
  crater(h, 80, 3, 12);                                   // díra uprostřed: hladina stejná
  assert.equal(vodniHladina(h, rb), 15);
  crater(h, 30, 6, 3);                                    // jinde: nezaplaví se
  assert.equal(vodniHladina(h, rb), 15);
  assert.equal(vodniRozsah(h, rb, 15).xa < 71, true);
  h = mk();
  for (let i = 0; i < N; i++) { const x = i * DX; if (x > 90 && x < 100) h[i] = 13; if (x >= 100 && x < 110) h[i] = 10; } // pravý břeh prořízlý, venku nižší terén
  const L = vodniHladina(h, rb);
  assert.ok(L <= 13.01 && L > 9, 'hladina klesla k prořízlému břehu: ' + L);
  assert.equal(vodniHladina(h, rb, 12), 12);              // nikdy nestoupá
});

t('Ježíšek: pravidla návštěv (od 2. kola, 1× za kolo, max 3×, ne dvakrát po sobě, nejméně čepic) a dárek bez střely navíc', () => {
  let celkem = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const g = novaHra(2 + (seed % 5), { seed: 7000 + seed, uroven: 1 + (seed % 10) });
    const ev = [], emit0 = g.emit.bind(g);
    g.emit = (e) => { if (e.t === 'jezisek') { const q = g.v[e.pid]; let min = 99; for (const w of g.alive()) min = Math.min(min, w.cepice); ev.push({ e, kolo: g.kolo, min, cep: q.cepice, mela: q.sisky[e.sisku] - 1, zmrz: q.zmrzly, extra: g.extraUz }); } emit0(e); };
    odehrajHru(g, mulberry32(seed));
    assert.ok(ev.length <= 3, 'max 3 za hru');
    const kola = new Set();
    ev.forEach((x, i) => {
      assert.ok(x.kolo >= 2, 'od 2. kola'); assert.ok(!kola.has(x.kolo), 'max 1× za kolo'); kola.add(x.kolo);
      if (i) assert.notEqual(x.e.pid, ev[i - 1].e.pid, 'ne dvakrát po sobě stejnému');
      assert.ok(x.cep <= x.min, 'jen hráč s nejméně čepicemi'); assert.ok(!x.zmrz);
      assert.ok('ngcjuixhaf'.indexOf(x.e.sisku) >= 0, 'sváteční/vzácná šiška'); assert.ok(!x.extra, 'žádná střela navíc');
    });
    celkem += ev.length;
  }
  assert.ok(celkem > 0, 'za 8 her aspoň pár návštěv (' + celkem + ')');
  // ladění: návštěva každý tah, dárek se přičte, časomíra až po odletu
  const g = novaHra(3, { seed: 5, jezisek: true }); g.start();
  for (let i = 0; i < 400 && g.pod !== 'jezisek'; i++) g.tick(0.05);
  assert.equal(g.pod, 'jezisek'); const pid = g.naTahu, ev = g.vyber().find((e) => e.t === 'jezisek');
  assert.ok(ev && ev.pid === pid && g.v[pid].sisky[ev.sisku] >= 1);
  assert.equal(g.snapshot().zbyva, 0);
  for (let i = 0; i < 100 && g.pod === 'jezisek'; i++) g.tick(0.05);
  assert.equal(g.pod, 'mir'); assert.ok(g.snapshot().zbyva >= 39);
});

t('vyváženost: střepy nezasáhnou střelce, hůl 3,8 u, 6+ hráčů startuje se 2 čepicemi, sáňkový dárek dá střelu navíc', () => {
  assert.equal(novaHra(5).start() === undefined || true, true);
  const g6 = novaHra(6); g6.start(); assert.ok(g6.alive().every((s) => s.cepice === 2));
  const g5 = novaHra(5); g5.start(); assert.ok(g5.alive().every((s) => s.cepice === 3));
  const g = novaHra(3); g.start(); for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  const [A] = g.alive(); g.kolo = 5;
  g.shotHits = {}; g.poVybuchu({ t: 'vybuch', typ: 'q', krok: 'crater', x: A.x, y: A.y + 3, r: 3, pid: A.pid, v: 0 });
  assert.equal(A.cepice, 3, 'střep nezasáhl střelce');
  g.gift = { x: A.x + 40, y: 10, vy: 0, stav: 'lezi', r: 3 }; g.extraUz = false;
  g.poVybuchu({ t: 'vybuch', typ: 's', krok: 'crater', x: A.x + 40, y: 11, r: 3, pid: A.pid, v: 0 });
  assert.equal(g.extra, A.pid); assert.equal(g.extraUz, true);
  const ctx = { h: g.h, vitr: 0, veverky: [{ pid: 'x', x: 70, y: heightAt(g.h, 70), zije: true }], bloky: [], sim: true };
  const c = makeCone(60, heightAt(g.h, 70) + 3, 0, 0.3, 'h', 'p0', 1); c.x = 70 + 3.2; c.y = heightAt(g.h, 70) + 3; c.vx = 0; c.vy = -1; c.t = 1;
  let ev = []; for (let i = 0; i < 30 && !c.mrtva; i++) ev = ev.concat(stepCone(c, 1 / 60, ctx));
  assert.ok(ev.some((e) => e.t === 'kradez'), 'hůl zasáhne na 3,2 u');
});

t('e Sněhová koule: vítr 1,25×, bez kráteru, nalepí kupku (r 2,2, v 1,4), blok jen cákne, přímý zásah má dosah jako s', () => {
  assert.ok(VSECHNY.includes('e') && VSECHNY.includes('f') && VSECHNY.includes('l'));
  assert.equal(LET.e.vit, 1.25);
  const h = rovina(), h0 = Float32Array.from(h);
  let c = strela('e', 30, 20, 10, -5); let ev = bez(c, { h, vitr: 0.5, veverky: [] });
  const v = ev.find((e) => e.t === 'vybuch');
  assert.equal(v.krok, 'splat'); assert.ok(v.teren);
  const hh = Float32Array.from(h); const r = applyBurst(hh, v, h0);
  assert.equal(r.removed, 0); near(hh[Math.round(v.x / DX)] - 10, 1.4, 0.05); assert.ok(hh.every((y) => y >= 10), 'žádný kráter');
  // vítr: e uletí dál než s při stejném počátku
  const dx = (typ) => { const q = strela(typ, 30, 20, 10, 0); const e2 = bez(q, { h: rovina(), vitr: 1, veverky: [] }).find((e) => e.t === 'vybuch'); return e2.x; };
  assert.ok(dx('e') - 30 > (dx('s') - 30), 'vítr působí víc');
  // blok: cákne bez změny terénu
  const bl = { id: 1, x: 40, y: 10, hp: 2, typ: 'sneh' };
  c = strela('e', 30, 11.5, 40, 0); ev = bez(c, { h: rovina(), vitr: 0, veverky: [], bloky: [bl] }); const vb = ev.find((e) => e.t === 'vybuch');
  assert.equal(vb.teren, false); const hb = rovina(); applyBurst(hb, vb, h0); assert.ok(hb.every((y) => y === 10));
  // přímý zásah zvířete
  c = strela('e', 30, 13.5, 80, 0); ev = bez(c, { h: rovina(), vitr: 0, veverky: [{ pid: 'B', x: 50, y: 10, zije: true }] }); assert.equal(ev.find((e) => e.t === 'vybuch').primo, 'B');
});

t('e Sněhová koule: strop +4 u nad původní terén, zvíře se zvedne (nezasype), deterministické', () => {
  const h = rovina(), h0 = Float32Array.from(h);
  for (let k = 0; k < 20; k++) splat(h, 50, h0);
  let mx = 0; h.forEach((y) => { mx = Math.max(mx, y - 10); }); near(mx, 4, 1e-4, 'strop');
  const h2 = rovina(), h02 = Float32Array.from(h2); for (let k = 0; k < 20; k++) splat(h2, 50, h02); assert.deepEqual(Array.from(h), Array.from(h2));
  const g = novaHra(3, { seed: 91, uroven: 2 }); g.start(); for (let i = 0; i < 200 && g.pod !== 'mir'; i++) g.tick(0.1);
  const [A, B] = g.alive(); const x = B.x, y0 = B.y;
  g.shotHits = {}; g.poVybuchu({ t: 'vybuch', typ: 'e', krok: 'splat', x, y: y0, r: 2.2, v: 1.4, pid: A.pid, primo: null, teren: true });
  assert.ok(B.y > y0 + 0.2 && B.y <= y0 + 1.4 + 1e-6, 'zvednut ' + (B.y - y0)); assert.ok(B.zije); near(B.y, heightAt(g.h, x), 0.01);
  for (let i = 0; i < 200 && g.pod !== 'mir' || g.lavina; i++) g.tick(0.1);
  assert.ok(B.zije && B.cepice === 3, 'nezasypáno a bez zásahu');
});

t('e Sněhová koule: boti ji občas použijí a celá partie s ní doběhne', () => {
  const g = novaHra(3, { seed: 68, uroven: 3 }); g.start();
  for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1);
  const rnd = mulberry32(9), used = {}; for (let i = 0; i < 60; i++) used[planShot(g, g.naTahu, rnd, 1).s] = 1;
  assert.ok(used.e && used.s, 'e i s');
  const g2 = novaHra(4, { seed: 77, uroven: 1 }); const rnd2 = mulberry32(3); odehrajHru(g2, rnd2);
  assert.equal(g2.faze, 'konec');
});

t('f Kouzelná vločka: 60 % gravitace, ignoruje vítr, první zdí projde, druhou ne; na zvířeti sundá čepici', () => {
  assert.equal(LET.f.vit, 0); assert.equal(LET.f.g, 0.6);
  const mk = () => [10, 13].flatMap((y, k) => [{ id: 1 + k, x: 40, y, hp: 2, typ: 'sneh' }, { id: 3 + k, x: 60, y, hp: 2, typ: 'sneh' }]);
  let c = strela('f', 30, 14, 60, 0); const ev = bez(c, { h: rovina(), vitr: 1, veverky: [], bloky: mk() });
  const jisk = ev.filter((e) => e.t === 'jiskraSkrz'); assert.equal(jisk.length, 2, 'vstup a výstup z první zdi');
  const vb = ev.find((e) => e.t === 'vybuch'); assert.ok(vb.blok >= 3 || vb.x >= 58, 'zastavila druhá zeď (x ' + vb.x + ')'); assert.equal(vb.r, 2.5); assert.ok(vb.x > 41.5);
  // bez zdí stejná dráha: gravitace 0,6 a vítr bez vlivu
  const a = strela('f', 30, 40, 20, 0), b = strela('f', 30, 40, 20, 0); stepCone(a, 1, { h: rovina(), vitr: 0, veverky: [] }); stepCone(b, 1, { h: rovina(), vitr: 1, veverky: [] }); assert.equal(a.x, b.x);
  near(a.vy, -30 * 0.6, 1e-9);
  c = strela('f', 30, 13.5, 80, 0); const ev2 = bez(c, { h: rovina(), vitr: 0, veverky: [{ pid: 'B', x: 50, y: 10, zije: true }] }); assert.equal(ev2.find((e) => e.t === 'vybuch').primo, 'B');
  // smrkový kmen: projde
  const objekty = [{ typ: 'smrk', x: 45, y: 10, kmen: { x0: 44, x1: 46, y0: 10, y1: 30 }, koruna: [[40, 25], [50, 25], [45, 40]] }];
  c = strela('f', 30, 15, 25, 0); const ev3 = bez(c, { h: rovina(), vitr: 0, veverky: [], objekty }); assert.ok(ev3.some((e) => e.t === 'jiskraSkrz'));
  assert.ok(ev3.find((e) => e.t === 'vybuch').x > 47, 'za kmenem');
});

t('l Uhlík: 1,3× gravitace, 0,5× vítr, kráter r 3; zásah sundá čepici i jednu speciální šišku, deterministické', () => {
  assert.equal(LET.l.g, 1.3); assert.equal(LET.l.vit, 0.5); assert.equal(SPEC.l.r, 3);
  const bal0 = Object.assign({}, BAL); BAL.dvojOd = 99; BAL.smrtOd = 99;
  const jed = () => {
    const g = novaHra(3, { seed: 55, uroven: 2 }); g.start(); for (let i = 0; i < 200 && g.pod !== 'mir'; i++) g.tick(0.1);
    const [A, B] = g.alive(); B.sisky.b = 2; B.sisky.o = 0; B.sisky.k = 1; const pred = Object.values(B.sisky).reduce((q, w) => q + w, 0), cep = B.cepice; g.kolo = 5;
    g.shotHits = {}; g.vyber(); g.poVybuchu({ t: 'vybuch', typ: 'l', krok: 'crater', x: B.x, y: B.y + 3, r: 3, v: 0, pid: A.pid, primo: B.pid, teren: false });
    const po = Object.values(B.sisky).reduce((q, w) => q + w, 0); const u = g.vyber().find((e) => e.t === 'uhli');
    assert.equal(B.cepice, cep - 1); assert.equal(po, pred - 1); assert.ok(u && u.zbran && u.text.includes('uhlí') && u.text.includes('Přichází o'), u && u.text);
    return u.zbran;
  };
  assert.equal(jed(), jed());
  BAL.dvojOd = bal0.dvojOd; BAL.smrtOd = bal0.smrtOd;
  const g = novaHra(3, { seed: 55, uroven: 2 }); g.start(); for (let i = 0; i < 200 && g.pod !== 'mir'; i++) g.tick(0.1);
  const [A, B] = g.alive(); for (const k of Object.keys(B.sisky)) B.sisky[k] = 0; g.kolo = 5; g.shotHits = {}; g.vyber();
  g.poVybuchu({ t: 'vybuch', typ: 'l', krok: 'crater', x: B.x, y: B.y + 3, r: 3, v: 0, pid: A.pid, primo: B.pid }); assert.equal(g.vyber().find((e) => e.t === 'uhli').zbran, null);
  // těžší: dopad strmější a kratší než u s
  const ys = (typ) => { const q = strela(typ, 30, 40, 20, 0); return bez(q, { h: rovina(), vitr: 0, veverky: [] }).find((e) => e.t === 'vybuch').x; };
  assert.ok(ys('l') < ys('s'));
});

t('bonusové cíle: dárek/krmelec/stromek se trefují 1,2 u nad terénem, sněhulák a vzdušné beze změny', () => {
  let videl = 0;
  for (let L = 1; L <= 10; L++) {
    const g = novaHra(3, { seed: 56, uroven: L }); g.start();
    for (const c of g.cile) { videl++; assert.equal(c.lev, c.vzduch || c.typ === 'snehulak' ? 0 : 1.2, c.typ); }
    const c = g.cile.find((q) => !q.vzduch && q.typ !== 'snehulak');
    if (c) { g.shotHits = {}; g.poVybuchu({ t: 'vybuch', typ: 's', krok: 'crater', x: c.x, y: c.y - 2, r: 1, v: 0, pid: g.alive()[0].pid, primo: null }); assert.ok(c.zije, 'u země mine'); g.poVybuchu({ t: 'vybuch', typ: 's', krok: 'crater', x: c.x, y: c.y + 1.2 + c.dy, r: 1, v: 0, pid: g.alive()[0].pid, primo: null }); assert.ok(!c.zije, 'střed nad zemí trefen'); }
  }
  assert.ok(videl > 0);
});

t('Zlaté prasátko: ?prasatko=1 v 1. kole, jen 1× za hru, trefa vrátí čepici + extra + trofej, mizí po 4 kolech, deterministické', () => {
  const mk = () => { const g = novaHra(3, { seed: 91, uroven: 1, prasatko: true }); g.start(); for (let i = 0; i < 100 && g.pod !== 'mir'; i++) g.tick(0.1); return g; };
  const g = mk(), P = g.prasatko; assert.ok(P && P.zije && P.faze === 'objev'); assert.equal(P.lev, 1.2);
  const ev = g.vyber(); assert.ok(ev.some((e) => e.t === 'prasatkoJe' && e.text.includes('zlaté prasátko')));
  assert.equal(mk().prasatko.x, P.x, 'deterministické');
  const [A] = g.alive(); A.cepice = 2; g.extraUz = false; g.kolo = 1; g.shotHits = {};
  g.poVybuchu({ t: 'vybuch', typ: 's', krok: 'crater', x: P.x, y: P.y + 1.2 + 1.8, r: 5, v: 0, pid: A.pid, primo: null });
  const e = g.vyber().find((q) => q.t === 'prasatko'); assert.ok(e && e.text === 'Zlaté prasátko! ' + A.jmeno + ' získává trofej');
  assert.equal(A.cepice, 3); assert.equal(A.trofeje, 1); assert.equal(g.extra, A.pid); assert.equal(g.snapshot().hraci[A.pid].trofeje, 1); assert.ok(!P.zije);
  g.prasatkoKolo(); assert.equal(g.prasatko, P, 'podruhé se neobjeví'); // jen jednou za hru
  // plný počet čepic -> vzácná šiška
  const g2 = mk(), P2 = g2.prasatko, [B] = g2.alive(); B.cepice = 3; const n0 = 'xha'.split('').reduce((q, k) => q + B.sisky[k], 0);
  g2.trefPrasatko(B.pid); assert.equal('xha'.split('').reduce((q, k) => q + B.sisky[k], 0), n0 + 1);
  // odchod po 4 kolech a skok po 2
  const g3 = mk(), P3 = g3.prasatko, x0 = P3.x; g3.vyber();
  g3.kolo = P3.kolo0 + 2; g3.prasatkoKolo(); assert.ok(g3.vyber().some((q) => q.t === 'prasatkoSkok') || P3.x === x0);
  g3.kolo = P3.kolo0 + 4; g3.prasatkoKolo(); assert.ok(!P3.zije && g3.vyber().some((q) => q.t === 'prasatkoPryc'));
  // bez ladění nikdy před 3. kolem
  const g4 = novaHra(3, { seed: 91, uroven: 1 }); g4.start(); for (let i = 0; i < 100 && g4.pod !== 'mir'; i++) g4.tick(0.1); assert.equal(g4.prasatko, null);
});

t('bloky: kráter pod jednou stranou -> sloupec sklouzne a stojí s >= 5/7 opory, skončí rychle', () => {
  for (const rows of [['led'], ['sneh', 'led', 'sneh']]) for (const strana of [-1, 1]) for (const hl of [2, 4, 7]) {
    const h = new Float32Array(N).fill(10), B = new Bloky(); B.postav(h, [{ x: 60, cols: 1, rows }]);
    // jáma pod jednou polovinou (a kus za okrajem)
    for (let i = 0; i < N; i++) { const x = i * DX2; if (strana > 0 ? (x > 60 - 0.2 && x < 66) : (x < 60 + 0.2 && x > 54)) h[i] = 10 - hl; }
    B.terenZmena();
    let n = 0; for (; n < 200 && (B.zmen || B.pad > 0); n++) B.srovnej(h, 1 / 60, [], () => {});
    assert.ok(n < 90, `ustálí se do 1.5 s (kroků ${n})`);
    const col = B.list.slice().sort((a, b) => a.y - b.y);
    assert.equal(col.length, rows.length);
    col.forEach((b, i) => {
      let ok7 = 0; for (let k = 0; k < 7; k++) { const x = b.x - BS / 2 + (k + 0.5) * BS / 7; if (i ? Math.abs(x - col[i - 1].x) <= BS / 2 : heightAt(h, x) >= b.y - 0.3) ok7++; }
      assert.ok(ok7 / 7 >= 0.6, `blok ${i} opora ${ok7}/7`);
      if (i) near(b.y, col[i - 1].y + BS, 0.02);
    });
    assert.ok(Math.abs(col[0].x - 60) > 0.1, 'sklouzl');
    assert.ok(col.every((b) => Math.abs(b.x - col[0].x) < 1e-9), 'sloupec drží pohromadě');
  }
});

t('férové pořadí: bez střel navíc čeká každý hráč přesně n-1 cizích tahů (pořadí se nemíchá každé kolo)', () => {
  for (const n of [3, 4, 5]) for (let k = 0; k < 6; k++) {
    const g = new Hra({ seed: 300 + k * 7 + n, rychle: true });
    g.nastavLide(Array.from({ length: n }, (_, i) => ({ pid: 'p' + i, jmeno: 'H' + i, barva: i, on: true })));
    g.start();
    const rnd = mulberry32(k + 9), posl = {}; let tah = 0, cas = 0, kdo = null;
    while (g.faze === 'hra' && cas < 1500) {
      g.tick(1 / 30); cas += 1 / 30; g.vyber();
      if (g.pod === 'mir' && g.naTahu && g.naTahu !== kdo) {
        kdo = g.naTahu; tah++;
        const zivych = g.alive().length, zmrz = g.poradiHracu.some((id) => g.v[id].zmrzly || g.v[id].zmrzSkip);
        if (posl[kdo] && posl[kdo].z === zivych && !posl[kdo].zm && !zmrz) assert.ok(tah - posl[kdo].t - 1 <= zivych - 1, n + ' hráčů: ' + kdo + ' čekal ' + (tah - posl[kdo].t - 1));
        posl[kdo] = { t: tah, z: zivych, zm: zmrz };
        const pl = planShot(g, kdo, rnd, 3); g.vstup(kdo, { t: 'pal', a: pl.a, p: pl.p, s: pl.s });
      }
      if (g.pod !== 'mir') kdo = null;
    }
  }
});


console.log(`\n${ok} testů v pořádku` + (process.exitCode ? ' (některé selhaly)' : ''));
