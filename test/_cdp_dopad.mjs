// Měří zaseknutí snímků na TV a páruje je s dopady (hra emituje událost 'dopad').
import WebSocket from 'ws';
const [,, url, secs] = process.argv;
const ws = new WebSocket(url); let id = 0; const pend = {};
const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.on('message', d => { const m = JSON.parse(d); if (m.id && pend[m.id]) pend[m.id](m); });
const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); return r.result && r.result.result && r.result.result.value; };
ws.on('open', async () => {
  console.log(await ev(`(function(){window.__gaps=[];window.__dop=[];var lt=0;(function f(t){if(lt&&t-lt>70)window.__gaps.push([Math.round(t),Math.round(t-lt)]);lt=t;requestAnimationFrame(f)})(0);
   var H=__hra.hra,o=H.emit.bind(H);H.emit=function(e){if(e&&(e.t==='dopad'||e.t==='boom'||e.t==='vybuch'))window.__dop.push([Math.round(performance.now()),e.t]);return o(e)};return 'ok '+typeof H.emit})()`));
  const n = Math.round((+secs || 60) / 10); let G=[],D=[];
  for (let i = 0; i < n; i++) {
    await new Promise(r => setTimeout(r, 10000));
    const v = JSON.parse(await ev('var r=JSON.stringify({g:__gaps,d:__dop,f:__hra.hra.faze});__gaps=[];__dop=[];r'));
    G=G.concat(v.g); D=D.concat(v.d); console.log('faze', v.f, 'dopady', v.d.length, 'zaseknutí>70ms', v.g.map(x=>x[1]).join(','));
  }
  const blizko = G.filter(g => D.some(d => g[0]-d[0] >= -50 && g[0]-d[0] < 400));
  console.log('CELKEM dopadů', D.length, 'zaseknutí', G.length, 'z toho do 0,4 s po dopadu', blizko.length, blizko.map(x=>x[1]).join(','));
  process.exit(0);
});
