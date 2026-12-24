// Snímek hlavního plátna TV přes toDataURL (Page.captureScreenshot na Tizenu visí).
import WebSocket from 'ws'; import fs from 'fs';
const ws = new WebSocket(process.argv[2]); let id = 0; const pend = {};
const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.on('message', d => { const m = JSON.parse(d); if (m.id && pend[m.id]) pend[m.id](m); });
ws.on('open', async () => {
  const r = await send('Runtime.evaluate', { expression: "var c=document.querySelector('canvas');var o=document.createElement('canvas');o.width=960;o.height=Math.round(960*c.height/c.width);o.getContext('2d').drawImage(c,0,0,o.width,o.height);o.toDataURL('image/jpeg',0.8)", returnByValue: true });
  const v = r.result && r.result.result && r.result.result.value; if (v) { fs.writeFileSync(process.argv[3], Buffer.from(v.split(',')[1], 'base64')); console.log('ok'); } else console.log(JSON.stringify(r).slice(0, 300));
  process.exit(0);
});
