import { start, stop, page, sleep } from './_r3hud_lib.mjs';
await start(9564);
const p = await page('http://localhost:8791/tv/?demo=8&uroven=3&rychle=1&uvod=0&m=r3hg1'); await sleep(3500);
await p.ev('__hra.freeze(true); hud=__hra.hud; hud.bannerClear(true); hud.banner("Čepice dole!","#e0352b",{hold:0.3})');
const ops = [];
for (let i = 0; i < 24; i++) { ops.push(await p.ev('(function(){var e=document.getElementById("hBanner");var c=getComputedStyle(e);return e.className+" op="+c.opacity+" disp="+c.display})()')); await sleep(50); }
console.log(ops.join('\n')); stop();
