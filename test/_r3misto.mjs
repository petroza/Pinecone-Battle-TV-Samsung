import { start, stop, page, sleep } from './_r3hud_lib.mjs';
await start(9565);
for (const [L, n] of [[2, 2], [2, 4], [9, 4]]) {
  const p = await page('http://localhost:8791/tv/?demo=' + n + '&uroven=' + L + '&rychle=1&uvod=0&m=r3m' + L + n); await sleep(3500);
  await p.ev('__hra.ff(7); hud=__hra.hud; hud.bannerClear(true); hud.banner("Čepice dole!","#e0352b",{hold:3,keep:true})'); await sleep(600);
  console.log(L, n, await p.ev('(function(){var e=document.getElementById("hBanner");return e.style.left+" "+e.style.top+" "+(e.firstChild&&e.firstChild.style.transform)})()'));
  await p.shot('misto_L' + L + '_' + n); await p.close();
}
stop();
