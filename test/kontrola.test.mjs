// Testy čisté geometrie inspektoru (node test/kontrola.test.mjs)
import assert from 'node:assert/strict';
import { N, DX } from '../tv-src/fyzika.js';
import { BS } from '../tv-src/bloky.js';
import { minMaxTer, patkaChyba, vznosChyba, oporaBloku, mezeraBloku, prunik, prekryva, vObrazovce, stoupani, LIM } from '../tv-src/kontrola.js';

let ok = 0;
function t(name, fn) { try { fn(); ok++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name + '\n' + (e.stack || e)); process.exitCode = 1; } }
const plocha = (y) => { const h = new Float32Array(N); h.fill(y); return h; };
const hrot = (cx, vys, sklon) => { const h = plocha(5); for (let i = 0; i < N; i++) h[i] = Math.max(5, vys - Math.abs(i * DX - cx) * sklon); return h; };

t('minMaxTer na rovině', () => { const r = minMaxTer(plocha(7), 40, 2); assert.equal(r.rozdil, 0); assert.equal(r.lo, 7); });
t('minMaxTer na svahu', () => { const h = hrot(80, 30, 1); const r = minMaxTer(h, 80, 2); assert.ok(r.hi - r.lo < 0.01 + 0 || r.hi >= r.lo); const s = minMaxTer(h, 70, 2); assert.ok(Math.abs(s.rozdil - 4) < 0.1, String(s.rozdil)); });
t('strom na rovině je OK', () => assert.deepEqual(patkaChyba(plocha(10), 50, 10, 2), []));
t('strom ve vzduchu po krátéru', () => { const h = plocha(10); for (let i = 0; i < N; i++) if (Math.abs(i * DX - 50) < 5) h[i] = 2; assert.ok(patkaChyba(h, 50, 10, 2).some((s) => /vznáší/.test(s))); });
t('strom na špičce hřebene = chyba', () => { const h = hrot(50, 30, 2); const e = patkaChyba(h, 50, 30, 2.4); assert.ok(e.some((s) => /hřebeni/.test(s)), e.join()); });
t('strom zabořený', () => assert.ok(patkaChyba(plocha(10), 50, 6, 2).some((s) => /zabořen/.test(s))));
t('vznášející se cíl 1,2 u OK, 0,2 a 3 ne', () => {
  const h = plocha(10);
  assert.deepEqual(vznosChyba(h, 50, 11.2, 1.5), []);
  assert.ok(vznosChyba(h, 50, 10.2, 1.5).length === 1);
  assert.ok(vznosChyba(h, 50, 13, 1.5).length === 1);
});
t('blok na rovině plná opora', () => { const h = plocha(10); assert.equal(oporaBloku(h, [], { x: 50, y: 10 }), 1); });
t('blok na svahu přečuhuje (nízká opora)', () => { const h = hrot(60, 40, 1); const b = { x: 40, y: Math.max(...Array.from({ length: 5 }, (_, k) => h[Math.round((40 - BS / 2 + k * BS / 4) / DX)])) }; assert.ok(oporaBloku(h, [], b) < LIM.blokOpora); });
t('blok na bloku', () => { const h = plocha(10); const a = { x: 50, y: 10 }, b = { x: 50, y: 10 + BS }; assert.equal(oporaBloku(h, [a, b], b), 1); assert.ok(Math.abs(mezeraBloku(h, [a, b], b)) < 0.01); });
t('vznášející se blok', () => { const h = plocha(10); const b = { x: 50, y: 14 }; assert.equal(oporaBloku(h, [b], b), 0); assert.ok(mezeraBloku(h, [b], b) > 3); });
t('průnik obdélníků', () => { assert.deepEqual(prunik([0, 0, 10, 10], [5, 5, 15, 15]), { w: 5, h: 5 }); assert.equal(prunik([0, 0, 1, 1], [2, 2, 3, 3]), null); });
t('překryv s tolerancí', () => { assert.equal(prekryva([0, 0, 10, 10], [9, 9, 20, 20]), false); assert.equal(prekryva([0, 0, 10, 10], [5, 5, 20, 20]), true); });
t('v obrazovce', () => { assert.ok(vObrazovce([10, 10, 100, 100])); assert.ok(!vObrazovce([-20, 10, 100, 100])); assert.ok(!vObrazovce([10, 10, 100, 725])); assert.ok(!vObrazovce([10, 10, 100, 715], 1280, 720, 700)); });
t('stoupání zvířete', () => {
  assert.equal(stoupani(10, 10, 10, 10, 0, 0, false), null);
  assert.ok(/samo/.test(stoupani(10, 10.5, 10, 10, 0, 0, false)));
  assert.equal(stoupani(10, 10.5, 10, 10.5, 0, 0, false), null); // nese ho rostoucí terén
  assert.equal(stoupani(10, 10.5, 10, 10, 0, 0, true), null);   // výbuch
  assert.ok(/strm/.test(stoupani(10, 11, 10, 10, 0.8, 1.4, false)));
  assert.equal(stoupani(10, 10.3, 10, 10, 0.3, 0.2, false), null); // mírný svah
  assert.equal(stoupani(10, 9, 10, 10, 1, 1.5, false), null);      // klesání
});
console.log(ok + ' testů OK');
