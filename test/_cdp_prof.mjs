import WebSocket from 'ws';
const ws = new WebSocket(process.argv[2]); let id = 0; const pend = {};
const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.on('message', d => { const m = JSON.parse(d); if (m.id && pend[m.id]) pend[m.id](m); });
ws.on('open', async () => {
  await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 1000 });
  await send('Profiler.start'); await new Promise(r => setTimeout(r, +(process.argv[3] || 8000)));
  const r = await send('Profiler.stop'); const p = r.result.profile;
  const self = {}; const byId = {}; p.nodes.forEach(n => byId[n.id] = n);
  const cnt = {}; p.samples.forEach(s => cnt[s] = (cnt[s] || 0) + 1);
  for (const k in cnt) { const n = byId[k]; const cf = n.callFrame; const key = (cf.functionName || '(anon)') + ' ' + cf.url.split('/').pop() + ':' + cf.lineNumber + ':' + cf.columnNumber; self[key] = (self[key] || 0) + cnt[k]; }
  const par = {}; p.nodes.forEach(n => (n.children||[]).forEach(c => par[c] = n)); const dcall = {}; for (const k in cnt) { const n = byId[k]; if (n.callFrame.functionName === "drawImage") { let a = par[k], chain = []; for (let i = 0; i < 4 && a; i++) { chain.push((a.callFrame.functionName||"anon") + ":" + a.callFrame.columnNumber); a = par[a.id]; } const kk = chain.join(" < "); dcall[kk] = (dcall[kk]||0) + cnt[k]; } } Object.entries(dcall).sort((a,b)=>b[1]-a[1]).slice(0,12).forEach(([k,v]) => console.log("DI", v, k)); const tot = p.samples.length; const top = Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 30);
  console.log('samples', tot); top.forEach(([k, v]) => console.log((100 * v / tot).toFixed(1) + '%', k));
  process.exit(0);
});
