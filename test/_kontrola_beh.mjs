// Pomocný běh inspektoru: node test/_kontrola_beh.mjs [sekund] [urovne,..] -> test/kontrola-vysledek.json + test/shots/kn_*.jpg
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
const SEK = +(process.argv[2] || 60), UR = (process.argv[3] || '1,2,3,4,5,6,7,8,9,10').split(',').map(Number), PAR = 5, PORT = 9333;
const exe = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-win64/chrome-headless-shell.exe');
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'kn-'));
const ch = spawn(exe, ['--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl); await new Promise((r) => ws.on('open', r));
  let id = 0; const wait = {}; ws.on('message', (m) => { const d = JSON.parse(m); if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id]; } });
  return { send: (method, params) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); }), close: () => ws.close() };
}
const ev = async (c, expr) => { const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
async function level(n) {
  const tg = await (await fetch('http://localhost:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
  const c = await cdp(tg.webSocketDebuggerUrl);
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await c.send('Page.enable');
  await c.send('Page.navigate', { url: 'http://localhost:8791/tv/?demo=8&uroven=' + n + '&kontrola=1&rychle=1' });
  const shot = {}, t0 = Date.now(); let res = null;
  while (Date.now() - t0 < SEK * 1000) {
    await sleep(2000);
    const j = await ev(c, 'window.__hra && window.__hra.kontrola ? JSON.stringify(Object.values(window.__hra.kontrola.counts).map(function(o){return [o.kind,o.id,o.minor]})) : null');
    if (!j) continue;
    for (const [k, id, mi] of JSON.parse(j)) if (!shot[k] && !mi) {
      shot[k] = 1; const s = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
      if (s.result) fs.writeFileSync('test/shots/kn_L' + n + '_' + k + '.jpg', Buffer.from(s.result.data, 'base64'));
    }
  }
  res = await ev(c, 'JSON.stringify({counts:Object.values(__hra.kontrola.counts),checks:__hra.kontrola.checks,ms:__hra.kontrola.ms,msMax:__hra.kontrola.msMax,fps:__hra.fps,frames:__hra.frames,faze:__hra.hra.faze,kolo:__hra.hra.kolo,errors:__hra.errors})');
  c.close(); await fetch('http://localhost:' + PORT + '/json/close/' + tg.id);
  return JSON.parse(res || 'null');
}
for (let i = 0; i < 40; i++) { try { await fetch('http://localhost:' + PORT + '/json/version'); break; } catch (e) { await sleep(300); } }
const out = {};
for (let i = 0; i < UR.length; i += PAR) { const part = UR.slice(i, i + PAR); const rs = await Promise.all(part.map(level)); part.forEach((n, k) => { out[n] = rs[k]; }); console.log('hotovo', part.join(',')); }
fs.writeFileSync('test/kontrola-vysledek.json', JSON.stringify(out, null, 1));
ch.kill();
