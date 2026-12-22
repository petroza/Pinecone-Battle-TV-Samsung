// Pomocník pro snímky: node nastroje/zshot.mjs '<url>' '[{"wait":3000},{"eval":"..."},{"shot":"z_nazev","clip":[x,y,w,h,scale]}]'
// (headless Chromium přes CDP, 1280×720, výstup test/shots/<nazev>.jpg)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
const URL_ = process.argv[2], PLAN = JSON.parse(process.argv[3] && process.argv[3][0] === '@' ? fs.readFileSync(process.argv[3].slice(1), 'utf8') : (process.argv[3] || '[]')), PORT = 9444;
const exe = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-win64/chrome-headless-shell.exe');
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'zs-'));
const ch = spawn(exe, ['--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { try { await fetch('http://localhost:' + PORT + '/json/version'); break; } catch (e) { await sleep(300); } }
const tg = await (await fetch('http://localhost:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
let id = 0; const wait = {}; ws.on('message', (m) => { const d = JSON.parse(m); if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id]; } });
const send = (method, params) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send('Page.enable'); await send('Page.navigate', { url: URL_ });
for (const st of PLAN) {
  if (st.wait) await sleep(st.wait);
  if (st.eval) { const r = await send('Runtime.evaluate', { expression: st.eval, returnByValue: true, awaitPromise: true }); if (st.log) console.log(JSON.stringify(r.result && r.result.result && r.result.result.value)); }
  if (st.clipEval) { const r = await send('Runtime.evaluate', { expression: st.clipEval, returnByValue: true }); st.clip = r.result.result.value; }
  if (st.shot) { const s = await send('Page.captureScreenshot', Object.assign({ format: 'jpeg', quality: 80 }, st.clip ? { clip: { x: st.clip[0], y: st.clip[1], width: st.clip[2], height: st.clip[3], scale: st.clip[4] || 2 } } : {})); fs.writeFileSync('test/shots/' + st.shot + '.jpg', Buffer.from(s.result.data, 'base64')); console.log('snímek', st.shot); }
}
ws.close(); ch.kill();
