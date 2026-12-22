// revize 5: TV stavy (lobby, úvod, konec úrovně, finále, stuhy) -> test/shots/<předpona>_*.jpg ; node test/_revize5.mjs <předpona>
import { start, stop, page, sleep } from './_r3hud_lib.mjs';
const pf = process.argv[2] || 'tvC';
await start(9571);
const B = 'http://localhost:8791/tv/?';
const open = async (q, w) => { const p = await page(B + q); await sleep(w || 3500); return p; };
for (const d of [2, 4, 8]) { const p = await open('demo=' + d + '&lobby=1&m=r5l' + d); await p.shot(pf + '_lobby_d' + d); await p.close(); }
for (const L of [1, 5, 8, 10]) for (const d of [2, 8]) { const p = await open('demo=' + d + '&uroven=' + L + '&uvod=1&m=r5i' + L + d, 5200); await p.shot(pf + '_intro_L' + L + '_d' + d); await p.close(); }
for (const L of [1, 5, 8, 10]) for (const d of [2, 4, 8]) {
  const p = await open('demo=' + d + '&uroven=' + L + '&rychle=1&uvod=0&m=r5k' + L + d);
  await p.ev('__hra.ff(4); __hra.hra.konecHry(); __hra.ff(1)'); await sleep(2600); await p.shot(pf + '_konec_L' + L + '_d' + d); await p.close();
}
for (const d of [2, 8]) { const p = await open('demo=' + d + '&uroven=10&rychle=1&uvod=0&m=r5f' + d);
  await p.ev('__hra.ff(4); __hra.hra.finale=true; __hra.hra.sampion=Object.keys(__hra.hra.v)[0]; __hra.hra.konecHry(); __hra.ff(1)'); await sleep(2600); await p.shot(pf + '_finale_d' + d); await p.close(); }
for (const [t, h] of [['Čepice dole!', '#e0352b'], ['Ježíšek přinesl dárek – Cecílie: cukrová hůl!', '#ffc93c'], ['Mrzneš! Led brzy povolí', '#2f86dc'], ['Dárek! Střílíš znovu', '#ffc93c']]) {
  const p = await open('demo=8&uroven=5&rychle=1&uvod=0&m=r5b'); await p.ev('__hra.freeze(false); __hra.ff(7); __hra.hud.banner(' + JSON.stringify(t) + ',' + JSON.stringify(h) + ')'); await sleep(900); await p.shot(pf + '_stuha_' + (t.length)); await p.close(); }
stop(); process.exit(0);
