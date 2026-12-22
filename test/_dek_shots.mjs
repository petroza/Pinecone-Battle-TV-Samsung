// Pomocný skript: snímky stuhy událostí -> test/shots/stuha_*.jpg
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
const PORT = 9343;
const exe = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-win64/chrome-headless-shell.exe');
const ch = spawn(exe, ['--remote-debugging-port=' + PORT, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'st-')), '--window-size=1280,720', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { try { await fetch('http://localhost:' + PORT + '/json/version'); break; } catch (e) { await sleep(300); } }
const tg = await (await fetch('http://localhost:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
let id = 0; const wait = {}; ws.on('message', (m) => { const d = JSON.parse(m); if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id]; } });
const send = (method, params) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
const levels = (process.argv[2] || '1,2,3,4,5,6,7,8,9,10').split(','), demo = process.argv[3] || '6', pref = process.argv[4] || 'dek_L';
for (const L of levels) {
  await send('Page.navigate', { url: 'http://localhost:8791/tv/?demo=' + demo + '&uroven=' + L + '&rychle=1' });
  await sleep(9000);
  await ev(`(function(){var h=window.__hra&&window.__hra.hud;if(h){h.introT=0;}})()`);
  await sleep(2500);
  const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
  fs.writeFileSync('test/shots/' + pref + L + '.jpg', Buffer.from(s.result.data, 'base64'));
  const info = await ev(`JSON.stringify({err: (window.__hra && window.__hra.errors) || null})`);
  console.log('L' + L, info);
}
ws.close(); ch.kill();
