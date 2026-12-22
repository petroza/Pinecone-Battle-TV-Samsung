// měření fps/ms kreslení: node test/_r3fps.mjs <šířka> <výška> <q> <úrovně> [demo]
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
const VW = +process.argv[2], VH = +process.argv[3], Q = process.argv[4], LV = (process.argv[5] || '5').split(','), DEMO = process.argv[6] || '8', PORT = 9500 + Math.floor(Math.random() * 100);
const exe = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-win64/chrome-headless-shell.exe');
const ch = spawn(exe, ['--remote-debugging-port=' + PORT, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'fp-')), '--window-size=' + VW + ',' + VH, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { try { await fetch('http://localhost:' + PORT + '/json/version'); break; } catch (e) { await sleep(300); } }
const tg = await (await fetch('http://localhost:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
let id = 0; const wait = {}; ws.on('message', (m) => { const d = JSON.parse(m); if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id]; } });
const send = (method, params) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
for (const L of LV) {
  await send('Page.navigate', { url: 'http://localhost:8791/tv/?demo=' + DEMO + '&uroven=' + L + '&rychle=1&uvod=0&q=' + Q });
  await sleep(14000);
  console.log(VW + 'x' + VH, Q, 'L' + L, await ev(`(function(){var a=window.__hra;return JSON.stringify({cv:a.pl.W+'x'+a.pl.H,fps:a.fps,drawMs:a.ms,q:a.pl.q})})()`));
}
ws.close(); spawnSync('taskkill', ['/PID', String(ch.pid), '/T', '/F']); process.exit(0);
