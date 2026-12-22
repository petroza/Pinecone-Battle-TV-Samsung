// Pomocná knihovna pro HUD snímky (headless Chromium přes CDP). Použití: viz _r3hud.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exe = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-win64/chrome-headless-shell.exe');
let ch = null, PORT = 9560;
export async function start(port) {
  PORT = port || 9560;
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'r3h-'));
  ch = spawn(exe, ['--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch('http://localhost:' + PORT + '/json/version'); return; } catch (e) { await sleep(300); } }
}
export function stop() { if (ch) ch.kill(); }
export async function page(url, w, h) {
  const tg = await (await fetch('http://localhost:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
  const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
  let id = 0; const wait = {}; ws.on('message', (m) => { const d = JSON.parse(m); if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id]; } });
  const send = (method, params) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: w || 1280, height: h || 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable'); await send('Page.navigate', { url });
  return {
    ev: async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; },
    shot: async (name, clip) => { const s = await send('Page.captureScreenshot', Object.assign({ format: 'jpeg', quality: 82 }, clip ? { clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3], scale: clip[4] || 1 } } : {})); fs.writeFileSync('test/shots/r3hud_' + name + '.jpg', Buffer.from(s.result.data, 'base64')); console.log('snímek', name); },
    close: async () => { ws.close(); await fetch('http://localhost:' + PORT + '/json/close/' + tg.id); },
  };
}
