import WebSocket from 'ws';
const ws = new WebSocket(process.argv[2]); let id = 0; const pend = {};
const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.on('message', d => { const m = JSON.parse(d); if (m.id && pend[m.id]) pend[m.id](m); });
ws.on('open', async () => {
  await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 500 });
  await send('Profiler.start'); await new Promise(r => setTimeout(r, +(process.argv[3] || 6000)));
  const p = (await send('Profiler.stop')).result.profile;
  const byId = {}; p.nodes.forEach(n => byId[n.id] = n);
  const cnt = {}; p.samples.forEach(s => cnt[s] = (cnt[s] || 0) + 1);
  const tot = {}; // inclusive per node
  const incl = n => { let s = cnt[n.id] || 0; (n.children || []).forEach(c => s += incl(byId[c])); n._i = s; return s; };
  const root = p.nodes[0]; incl(root);
  const agg = {}; p.nodes.forEach(n => { const cf = n.callFrame; const k = (cf.functionName || '(anon)') + ':' + cf.columnNumber; agg[k] = (agg[k] || 0) + n._i; });
  const T = p.samples.length; console.log('samples', T);
  Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 35).forEach(([k, v]) => console.log((100 * v / T).toFixed(1) + '%', k));
  process.exit(0);
});
