import WebSocket from 'ws';
const [,, url, ...exprs] = process.argv;
const ws = new WebSocket(url); let id = 0; const pend = {};
const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
const logs = [];
ws.on('message', d => { const m = JSON.parse(d); if (m.id && pend[m.id]) pend[m.id](m); else if (m.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(m.params.exceptionDetails).slice(0, 600)); else if (m.method === 'Runtime.consoleAPICalled') logs.push('LOG ' + m.params.args.map(a => a.value || a.description).join(' ').slice(0, 300)); else if (m.method === 'Log.entryAdded') logs.push('LOGE ' + m.params.entry.level + ' ' + m.params.entry.text.slice(0, 300) + ' ' + (m.params.entry.url || '')); });
ws.on('open', async () => {
  await send('Runtime.enable'); await send('Log.enable');
  for (const e of exprs) { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); console.log('>', e.slice(0, 60), '=>', JSON.stringify(r.result && (r.result.result ? r.result.result.value : r.result)).slice(0, 800)); }
  await new Promise(r => setTimeout(r, +(process.env.W || 1500)));
  console.log(logs.join('\n')); process.exit(0);
});
