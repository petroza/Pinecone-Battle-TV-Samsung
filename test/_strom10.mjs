// snímky úrovně 10 (obří jedle): node test/_strom10.mjs <hráči,…> [šířka] [výška] [předpona] [čekání ms]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
const PORT = 9450 + Math.floor(Math.random() * 100);
const exe = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-win64/chrome-headless-shell.exe');
const demos = (process.argv[2] || '2,3,4,6,8').split(','), VW = +(process.argv[3] || 1280), VH = +(process.argv[4] || 720), pref = process.argv[5] || 'strom10_', cek = +(process.argv[6] || 6000);
const ch = spawn(exe, ['--remote-debugging-port=' + PORT, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 's10-')), '--window-size=' + VW + ',' + VH, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { try { await fetch('http://localhost:' + PORT + '/json/version'); break; } catch (e) { await sleep(300); } }
const tg = await (await fetch('http://localhost:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
let id = 0; const wait = {}; ws.on('message', (m) => { const d = JSON.parse(m); if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id]; } });
const send = (method, params) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
await send('Runtime.enable', {});
for (const d of demos) {
  await send('Page.navigate', { url: 'http://localhost:8791/tv/?demo=' + d + '&uroven=10&rychle=1&uvod=0&m=strom' + d + 'x' + (VW % 1000) });
  await sleep(cek);
  await ev(`(function(){var h=window.__hra&&window.__hra.hud;if(h){h.introT=0;}})()`);
  await sleep(1500);
  const clip = process.argv[7] ? process.argv[7].split(',').map(Number) : null;
  const s = await send('Page.captureScreenshot', clip ? { format: 'jpeg', quality: 90, clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3], scale: clip[4] || 3 } } : { format: 'jpeg', quality: 88 });
  fs.writeFileSync('test/shots/' + pref + 'd' + d + (VW !== 1280 ? '_' + VW : '') + (clip ? '_zoom' : '') + '.jpg', Buffer.from(s.result.data, 'base64'));
  console.log('d' + d, await ev(`JSON.stringify({err: (window.__hra && window.__hra.errors) || null})`));
}
ws.close(); try { spawnSyncKill(); } catch (e) {} 
function spawnSyncKill() { import('node:child_process').then((m) => m.spawnSync('taskkill', ['/PID', String(ch.pid), '/T', '/F'])); }
await sleep(300); process.exit(0);
