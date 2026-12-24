// Profil během hry: najde souvislé úseky práce delší než 150 ms a vypíše, co v nich běželo.
import WebSocket from 'ws';
const ws = new WebSocket(process.argv[2]); let id = 0; const pend = {};
const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.on('message', d => { const m = JSON.parse(d); if (m.id && pend[m.id]) pend[m.id](m); });
ws.on('open', async () => {
  await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 1000 });
  await send('Profiler.start'); await new Promise(r => setTimeout(r, +(process.argv[3] || 60000)));
  const p = (await send('Profiler.stop')).result.profile;
  const byId = {}; p.nodes.forEach(n => byId[n.id] = n);
  const par = {}; p.nodes.forEach(n => (n.children || []).forEach(c => par[c] = n.id));
  const stack = id => { const a = []; for (let x = id; x; x = par[x]) { const cf = byId[x].callFrame; a.push((cf.functionName || '(anon)') + (cf.url ? ':' + cf.lineNumber + ':' + cf.columnNumber : '')); } return a; };
  let t = p.startTime; const S = p.samples.map((s, i) => { t += p.timeDeltas[i]; return { t, id: s }; });
  const idle = id => { const f = byId[id].callFrame.functionName; return f === '(idle)' || f === '(program)' && false; };
  const runs = []; let cur = null;
  for (const s of S) { if (idle(s.id)) { if (cur) { runs.push(cur); cur = null; } } else { if (!cur) cur = { t0: s.t, ss: [] }; cur.ss.push(s); cur.t1 = s.t; } }
  if (cur) runs.push(cur);
  const dlouhe = runs.filter(r => r.t1 - r.t0 > +(process.env.MIN||150000)).sort((a, b) => (b.t1 - b.t0) - (a.t1 - a.t0)).slice(0, 6);
  console.log('úseků >150ms:', runs.filter(r => r.t1 - r.t0 > +(process.env.MIN||150000)).length);
  for (const r of dlouhe) {
    const agg = {}; r.ss.forEach(s => new Set(stack(s.id)).forEach(k => agg[k] = (agg[k] || 0) + 1));
    const top = {}; r.ss.forEach(s => { const k = stack(s.id)[0]; top[k] = (top[k] || 0) + 1; });
    console.log('\n== ' + Math.round((r.t1 - r.t0) / 1000) + ' ms, vzorků ' + r.ss.length);
    console.log(' vrchol:', Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 6).map(e => e[1] + '× ' + e[0]).join(' | '));
    console.log(' včetně:', Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 14).map(e => e[1] + '× ' + e[0]).join(' | '));
  }
  process.exit(0);
});
