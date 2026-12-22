// HUD snímky: node test/_r3hud.mjs [scénář,...] [šířkaxvýška]  -> test/shots/r3hud_*.jpg
import { start, stop, page, sleep } from './_r3hud_lib.mjs';
const which = (process.argv[2] || 'all').split(','), SZ = (process.argv[3] || '1280x720').split('x').map(Number), sfx = SZ[0] === 1280 ? '' : '_' + SZ[1];
const B = 'http://localhost:8791/tv/?';
const all = !which.includes('all') ? false : true, on = (n) => all || which.includes(n);
await start(9562);
const open = async (q, w) => { const p = await page(B + q, SZ[0], SZ[1]); await sleep(w || 3500); return p; };
const banner = (txt, hex) => 'hud=__hra.hud; hud.banner(' + JSON.stringify(txt) + ',' + JSON.stringify(hex) + ')';
if (on('lobby')) { const p = await open('demo=3&lobby=1&m=r3hl1'); await p.shot('lobby' + sfx); await p.close(); }
if (on('banner')) for (const L of [2, 3, 6, 9]) {
  const p = await open('demo=' + (L === 6 ? 8 : 4) + '&uroven=' + L + '&rychle=1&uvod=0&m=r3hb' + L);
  await p.ev('__hra.freeze(false); __hra.ff(7); ' + banner('Čepice dole!', '#e0352b'));
  await sleep(500); await p.shot('banner_L' + L + sfx); await p.close();
}
if (on('ribbons')) {
  const p = await open('demo=4&uroven=3&rychle=1&uvod=0&m=r3hr1');
  await p.ev('__hra.ff(6);');
  const T = [['Béďa – zmrzlo! Kolo vynechává.', '#2f86dc', 'modra'], ['Ježíšek přinesl dárek – Cecílie: cukrová hůl!', '#ffd24a', 'jez'], ['Hra začíná!', '#ffc93c', 'start'], ['Vánice! – vítr sílí, čepice padají i při minutí', '#2f86dc', 'vanice']];
  for (const t of T) { await p.ev('__hra.hud.bannerClear(true); ' + banner(t[0], t[1])); await sleep(700); await p.shot('rib_' + t[2] + sfx, [0, 80, SZ[0] === 1280 ? 1280 : SZ[0], 200]); }
  await p.close();
}
if (on('storm')) { const p = await open('demo=4&uroven=1&rychle=1&uvod=0&m=r3hs1'); await p.ev('__hra.ff(5); __hra.hra.kolo=8;'); await sleep(900); await p.ev(banner('Vánice! – vítr sílí, čepice padají i při minutí', '#2f86dc')); await sleep(600); await p.shot('storm' + sfx); await p.close(); }
if (on('jez')) {
  const p = await open('demo=4&uroven=2&jezisek=1&rychle=1&m=r3hj1', 9000);
  for (let i = 0; i < 6; i++) { await p.shot('jez_' + i + sfx); await sleep(700); }
  await p.close();
}
if (on('turn')) {
  const p = await open('demo=4&uroven=1&rychle=1&uvod=0&m=r3ht1', 3000);
  await p.ev('__hra.freeze(false); __hra.ff(6);'); await p.shot('turn' + sfx, [380, 0, 520, 110, 2]);
  await p.close();
}
if (on('konec')) {
  const p = await open('demo=8&uroven=2&rychle=1&uvod=0&m=r3hk1');
  await p.ev('__hra.ff(4); { const v=__hra.hra.v, ids=Object.keys(v); ids.forEach((i,k)=>{ if(k!==3){ v[i].cepice=0; v[i].zije=false; v[i].stat.h=k%4; } }); } __hra.hra.konecHry(); __hra.ff(1)'); await sleep(350); await p.shot('konec_a' + sfx); await sleep(1600); await p.shot('konec_b' + sfx);
  await p.close();
  const q = await open('demo=4&uroven=3&rychle=1&uvod=0&m=r3hk2');
  await q.ev('__hra.ff(4); __hra.hra.konecHry(); __hra.ff(1)'); await sleep(2200); await q.shot('konec4' + sfx); await q.close();
}
if (on('finale')) {
  const p = await open('demo=8&uroven=10&rychle=1&uvod=0&m=r3hf1');
  await p.ev('__hra.ff(4); __hra.hra.finale=true; __hra.hra.sampion=Object.keys(__hra.hra.v)[2]; __hra.hra.konecHry(); __hra.ff(1)'); await sleep(450); await p.shot('finale_a' + sfx); await sleep(1800); await p.shot('finale_b' + sfx);
  await p.close();
}
if (on('intro')) {
  const p = await open('demo=4&uroven=1&rychle=1&uvod=1&m=r3hi1', 1200); await p.shot('uvod' + sfx); await sleep(1200); await p.shot('uvod_b' + sfx); await p.close();
  const q = await open('demo=4&uroven=3&rychle=1&uvod=0&m=r3hi2', 500); await q.shot('tabule' + sfx); await sleep(2800); await q.shot('tabule_po' + sfx); await q.close();
}
if (on('plovak')) {
  const p = await open('demo=4&uroven=4&rychle=1&uvod=0&m=r3hp1', 3500);
  await p.ev('__hra.ff(5);'); await p.ev('for (const pid of Object.keys(__hra.hra.v)) { const e=__hra.ents.get(pid); }; window.__ow=Object.keys(__hra.hra.v)[1]; __hra.hra.emit({t:"sber",pid:window.__ow,typ:"s"}); __hra.hra.emit({t:"hit",pid:window.__ow,chranen:true,prvni:true,odX:1}); __hra.ff(0.1)');
  await sleep(700); await p.shot('plovak' + sfx); await p.close();
}
stop();
