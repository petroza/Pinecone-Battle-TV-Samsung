import { start, stop, page, sleep } from './_r3hud_lib.mjs';
await start(9566);
const p = await page('http://localhost:8791/tv/?demo=2&uroven=3&rychle=1&uvod=0&m=r3td2');
await p.ev(`window.__lo=0; setInterval(function(){ document.querySelectorAll('#hTags .tag').forEach(function(el){ if(el.style.display==='none')return; var ti=el.firstChild; if(!ti||getComputedStyle(ti).opacity<0.99||!el.textContent) window.__lo++; }); },30); 0`);
await sleep(60000); console.log('empty/faded tag samples:', await p.ev('window.__lo')); stop();
