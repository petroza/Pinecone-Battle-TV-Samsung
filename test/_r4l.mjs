import { start, stop, page, sleep } from './_r3hud_lib.mjs';
await start(9569);
const U='http://localhost:8791/tv/';
for (const d of [0,2,8]) { const p = await page(U+'?demo='+d+'&lobby=1&m=r4l'+d); await sleep(6500); await p.shot('r4l_'+d); await p.close(); }
stop();
