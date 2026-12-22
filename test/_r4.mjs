import { start, stop, page, sleep } from './_r3hud_lib.mjs';
await start(9568);
const U='http://localhost:8791/tv/';
let p; for (let n=1;n<=10;n++){ p = await page(U+'?demo=4&uroven='+n+'&uvod=1&m=r4i'+n); await sleep(5200); await p.shot('r4_intro_'+n); await p.close(); }
stop();
