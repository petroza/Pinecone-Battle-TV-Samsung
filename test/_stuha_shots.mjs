// Pomocný skript: snímky stuhy událostí -> test/shots/stuha_*.jpg
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
const PORT = 9334;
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
await send('Page.enable');
await send('Page.navigate', { url: 'http://localhost:8791/tv/?demo=6&uroven=2&jezisek=1' });
await sleep(6000);
const T = [['jezisek', 'Ježíšek přinesl dárek – Cecílie: cukrová hůl!'], ['cepice', 'Čepice dole!'], ['darek', 'Dominik – dárek! Kaštan a střílí znovu', '#ffc93c'], ['zmrzly', 'Petr – zmrzlo! Kolo vynechává.', '#2f86dc'], ['vyrazen', 'Cecílie – zasypáno sněhem! Vypadává.'], ['bourka', 'Rozhodující bouře! Vítr sílí, čepice padají i při minutí.'], ['dlouhy', 'Ježíšek přinesl dárek – Bartoloměj Žluťoučký: velká zlatá ozdoba s rampouchy a hvězdami!'], ['hul', 'Šimon – cukrová hůl sebrala čepici!'], ['dar', 'Dárek: Kaštan!', '#ffc93c']];
for (const [k, t, hx] of T) {
  await ev(`(function(){var h=window.__hra.hud;h.introT=0;h.bq=[];h.bT=0;h.banner(${JSON.stringify(t)},${JSON.stringify(hx || null)});h._banner(0.01);var e=h.e.banner;e.style.webkitAnimation='none';e.style.animation='none';e.style.opacity=1;})()`);
  await sleep(300);
  const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85, clip: { x: 0, y: 0, width: 1280, height: 330, scale: 1 } });
  fs.writeFileSync('test/shots/stuha_' + k + '.jpg', Buffer.from(s.result.data, 'base64'));
}
ws.close(); ch.kill();
