import { start, stop, page, sleep } from './_r3hud_lib.mjs';
await start(9563);
for (const [k, n] of [[4, 'r5'], [6, 'r7']]) {
  const p = await page('http://localhost:8791/tv/?demo=4&uroven=1&rychle=1&uvod=0&m=r3e' + n); await sleep(3500);
  await p.ev('__hra.ff(2); __hra.hra.kolo=' + k + '; __hra.hra.emit({t:"eskalace",kolo:' + (k + 1) + ',smrt:' + (k === 6) + ',text:' + (k === 6 ? '"Poslední svíčka! Jediný zásah zhasne."' : '"Rozhodující kola! Každý zásah sundá dvě čepice."') + '}); __hra.hra.kolo=' + (k + 1) + '; __hra.ff(0.5)');
  await sleep(700); await p.shot('esk_' + n); console.log(await p.ev('JSON.stringify(__hra.errors)')); await p.close();
}
stop();
