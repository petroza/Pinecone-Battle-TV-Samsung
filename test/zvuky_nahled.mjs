// Offline náhled nových zvuků: node test/zvuky_nahled.mjs  ->  test/zvuky_nahled/*.wav (headless Chrome + OfflineAudioContext)
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process'; import WebSocket from 'ws'; import { fileURLToPath } from 'node:url'; import os from 'node:os';
import { buildSync } from 'esbuild';
const here = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-'));
buildSync({ entryPoints: [path.join(here, 'zvuky_nahled_vstup.js')], bundle: true, format: 'iife', outfile: path.join(tmp, 'b.js'), target: 'chrome100' });
fs.writeFileSync(path.join(tmp, 'i.html'), '<!doctype html><pre id="out"></pre><script>window.onerror=function(m){document.getElementById("out").textContent=JSON.stringify({chyba:String(m)})}</script><script src="b.js"></script>');
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(fs.existsSync);
const port = 9333 + Math.floor(Math.random() * 500);
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--remote-debugging-port=' + port, '--allow-file-access-from-files', '--user-data-dir=' + path.join(tmp, 'p'), 'file:///' + path.join(tmp, 'i.html').replace(/\\/g, '/')], { stdio: 'ignore' });
let o;
try {
  let tab; for (let k = 0; k < 50 && !tab; k++) { await new Promise((r) => setTimeout(r, 300)); try { tab = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find((t) => t.type === 'page'); } catch (e) { /* čeká */ } }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
  const val = await new Promise((res) => { ws.on('message', (d) => { const m = JSON.parse(d); if (m.id === 1) res(m.result.result.value); });
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { returnByValue: true, awaitPromise: true, expression: 'new Promise(r => { const t = setInterval(() => { if (document.title === "hotovo") { clearInterval(t); r(document.getElementById("out").textContent); } }, 200); })' } })); });
  o = JSON.parse(val); ws.close();
} finally { proc.kill(); }
if (o.chyba) { console.error(o.chyba); process.exit(1); }
const dir = path.join(here, 'zvuky_nahled'); fs.mkdirSync(dir, { recursive: true });
for (const k of Object.keys(o)) { fs.writeFileSync(path.join(dir, k + '.wav'), Buffer.from(o[k].b64, 'base64')); console.log(k.padEnd(16), o[k].sec.toFixed(2) + ' s  peak ' + o[k].peak.toFixed(2) + '  rms ' + o[k].rms.toFixed(3)); }
fs.rmSync(tmp, { recursive: true, force: true });
