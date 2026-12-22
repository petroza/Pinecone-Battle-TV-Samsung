// snímky úrovní: node test/_r3sc.mjs <úrovně> <demo> [předpona] [šířka] [výška] [dpr]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
const PORT = 9350 + Math.floor(Math.random() * 100);
const exe = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-win64/chrome-headless-shell.exe');
const levels = (process.argv[2] || '1,2,3,4,5,6,7,8,9,10').split(','), demo = process.argv[3] || '4', pref = process.argv[4] || 'r3sc_', VW = +(process.argv[5] || 1280), VH = +(process.argv[6] || 720), extra = process.argv[7] || '';
const ch = spawn(exe, ['--remote-debugging-port=' + PORT, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'r3-')), '--window-size=' + VW + ',' + VH, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { try { await fetch('http://localhost:' + PORT + '/json/version'); break; } catch (e) { await sleep(300); } }
const tg = await (await fetch('http://localhost:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
let id = 0; const wait = {}; ws.on('message', (m) => { const d = JSON.parse(m); if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id]; } });
const send = (method, params) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
for (const L of levels) {
  await send('Page.navigate', { url: 'http://localhost:8791/tv/?demo=' + demo + '&uroven=' + L + '&rychle=1&uvod=0' + extra });
  await sleep(6000);
  await ev(`(function(){var h=window.__hra&&window.__hra.hud;if(h){h.introT=0;}})()`);
  await sleep(2000);
  const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
  fs.writeFileSync('test/shots/' + pref + 'L' + L + '_d' + demo + (VW > 1300 ? '_' + VW : '') + '.jpg', Buffer.from(s.result.data, 'base64'));
  console.log('L' + L, await ev(`JSON.stringify({err: (window.__hra && window.__hra.errors) || null})`));
}
ws.close(); try { (await import('node:child_process')).spawnSync('taskkill', ['/PID', String(ch.pid), '/T', '/F']); } catch (e) {} process.exit(0);
