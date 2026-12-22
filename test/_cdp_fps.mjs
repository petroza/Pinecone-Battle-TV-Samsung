import WebSocket from 'ws';
const [,, url, secs] = process.argv;
const ws = new WebSocket(url); let id = 0; const pend = {};
const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.on('message', d => { const m = JSON.parse(d); if (m.id && pend[m.id]) pend[m.id](m); });
const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); return r.result && r.result.result && r.result.result.value; };
ws.on('open', async () => {
  await ev('window.__fl=[];window.__lt=0;(function f(t){if(window.__lt){window.__fl.push(t-window.__lt)};window.__lt=t;requestAnimationFrame(f)})(0);1');
  await new Promise(r => setTimeout(r, 1000 * (+secs || 45)));
  console.log(await ev('var a=window.__fl.slice(5),n=a.length,s=a.reduce((x,y)=>x+y,0);var srt=a.slice().sort((x,y)=>x-y);JSON.stringify({n:n,fps:(1000*n/s).toFixed(1),p50:srt[n>>1].toFixed(1),p95:srt[Math.floor(n*.95)].toFixed(1),max:srt[n-1].toFixed(0),nad50:a.filter(x=>x>50).length,faze:__hra.hra.faze,err:__hra.errors,q:__hra.kvalita})'));
  process.exit(0);
});
