import WebSocket from 'ws';
const [,, url, secs] = process.argv;
const ws = new WebSocket(url); let id = 0; const pend = {};
const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.on('message', d => { const m = JSON.parse(d); if (m.id && pend[m.id]) pend[m.id](m); });
const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); return r.result && r.result.result && r.result.result.value; };
ws.on('open', async () => {
  await ev('window.__fl=[];window.__lt=0;(function f(t){if(window.__lt){window.__fl.push(t-window.__lt)};window.__lt=t;requestAnimationFrame(f)})(0);1');
  const n = Math.round((+secs || 60) / 5);
  for (let i = 0; i < n; i++) {
    await new Promise(r => setTimeout(r, 5000));
    console.log(await ev('var a=window.__fl;window.__fl=[];var s=a.reduce((x,y)=>x+y,0),P=__hra.pl,H=__hra.hra;JSON.stringify({fps:+(1000*a.length/s).toFixed(1),pod:H.pod,kolo:H.kolo,hatch:P.hatch&&P.hatch.length,part:P.parts&&P.parts.length,fx:Object.keys(P).filter(k=>Array.isArray(P[k])&&P[k].length>20).map(k=>k+":"+P[k].length).join(" ")})'));
  }
  process.exit(0);
});
