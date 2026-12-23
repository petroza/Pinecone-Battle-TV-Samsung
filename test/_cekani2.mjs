import { Hra, planShot } from '../tv-src/pravidla.js';
import { mulberry32 } from '../tv-src/fyzika.js';
for (const n of [4, 6]) { let spatne = 0, led = 0;
  for (let k = 0; k < 30; k++) {
    const g = new Hra({ seed: 500 + k * 13 + n, rychle: true });
    g.nastavLide(Array.from({ length: n }, (_, i) => ({ pid: 'p' + i, jmeno: 'H' + i, barva: i, on: true })));
    g.start(); const rnd = mulberry32(k + 1), posl = {}, zmr = {}; let tah = 0, cas = 0, kdo = null;
    while (g.faze === 'hra' && cas < 3000) {
      g.tick(1 / 30); cas += 1 / 30; g.vyber();
      for (const id of g.poradiHracu) if (g.v[id].zmrzly) zmr[id] = 1;
      if (g.pod === 'mir' && g.naTahu && g.naTahu !== kdo) {
        kdo = g.naTahu; tah++;
        if (posl[kdo] !== undefined && tah - posl[kdo] - 1 > n - 1) { if (zmr[kdo]) led++; else spatne++; }
        posl[kdo] = tah; zmr[kdo] = 0;
        const pl = planShot(g, kdo, rnd, 3); g.vstup(kdo, { t: 'pal', a: pl.a, p: pl.p, s: pl.s });
      }
      if (g.pod !== 'mir') kdo = null;
    } }
  console.log(n, 'hráčů: delší čekání kvůli ledu', led, '× , jinak', spatne, '×');
}
