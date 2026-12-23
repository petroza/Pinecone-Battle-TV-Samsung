// Simulace: kolik tahů ostatních musí hráč čekat mezi svými tahy (node test/_cekani.mjs)
import { Hra, planShot } from '../tv-src/pravidla.js';
import { mulberry32 } from '../tv-src/fyzika.js';
const out = {};
for (const n of [3, 4, 5, 6]) {
  let maxGap = 0, gaps = [], zivyBezTahu = 0, her = 0;
  for (let k = 0; k < 30; k++) {
    const g = new Hra({ seed: 500 + k * 13 + n, rychle: true });
    g.nastavLide(Array.from({ length: n }, (_, i) => ({ pid: 'p' + i, jmeno: 'H' + i, barva: i, on: true })));
    g.start(); her++;
    const rnd = mulberry32(k + 1), posl = {}; let tah = 0, cas = 0, kdo = null;
    while (g.faze === 'hra' && cas < 3000) {
      g.tick(1 / 30); cas += 1 / 30; g.vyber();
      if (g.pod === 'mir' && g.naTahu && g.naTahu !== kdo) {
        kdo = g.naTahu; tah++;
        if (posl[kdo] !== undefined) { const gap = tah - posl[kdo] - 1; gaps.push(gap); if (gap > maxGap) maxGap = gap; }
        posl[kdo] = tah;
        const pl = planShot(g, kdo, rnd, 3); g.vstup(kdo, { t: 'pal', a: pl.a, p: pl.p, s: pl.s });
      }
      if (g.pod !== 'mir') kdo = null;
      // živý hráč, který čeká víc než 2·(n-1) tahů
      for (const id of g.poradiHracu) { const s = g.v[id]; if (s.zije && posl[id] !== undefined && tah - posl[id] > 2 * n) zivyBezTahu++; }
    }
  }
  gaps.sort((a, b) => a - b);
  out[n] = { her, prumer: +(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(2), median: gaps[gaps.length >> 1], p95: gaps[Math.floor(gaps.length * 0.95)], max: maxGap };
}
console.log(JSON.stringify(out, null, 1));
