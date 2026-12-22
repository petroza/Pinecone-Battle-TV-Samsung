// Telefon: statické stavy přes window.__sisky (bez TV). node test/_r3tel.mjs [šířka×výška,...]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import WebSocket from 'ws';
const SIZES = (process.argv[2] || '360x640,390x844,430x932').split(',').map((s) => s.split('x').map(Number));
const ONLY = process.argv[3] || '';
const PORT = 9483, BASE = 'http://localhost:8791';
const exe = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-win64/chrome-headless-shell.exe');
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'r3-'));
const ch = spawn(exe, ['--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bws, bid = 0; const bw = {};
for (let i = 0; i < 40; i++) { try { await fetch('http://localhost:' + PORT + '/json/version'); break; } catch (e) { await sleep(250); } }
const v = await (await fetch('http://localhost:' + PORT + '/json/version')).json();
bws = new WebSocket(v.webSocketDebuggerUrl); await new Promise((r) => bws.on('open', r));
bws.on('message', (m) => { const d = JSON.parse(m); if (d.id && bw[d.id]) { bw[d.id](d); delete bw[d.id]; } });
const bsend = (method, params) => new Promise((r) => { const i = ++bid; bw[i] = r; bws.send(JSON.stringify({ id: i, method, params })); });
async function page(w, h) {
  const ctx = await bsend('Target.createBrowserContext', {});
  const t = await bsend('Target.createTarget', { url: 'about:blank', browserContextId: ctx.result.browserContextId });
  const ws = new WebSocket('ws://localhost:' + PORT + '/devtools/page/' + t.result.targetId); await new Promise((r) => ws.on('open', r));
  let id = 0; const wt = {}; const errs = [];
  ws.on('message', (m) => { const d = JSON.parse(m); if (d.id && wt[d.id]) { wt[d.id](d); delete wt[d.id]; } if (d.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(d.params.exceptionDetails).slice(0, 300)); });
  const send = (method, params) => new Promise((r) => { const i = ++id; wt[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  return { send, ev, errs };
}
const shot = async (p, name) => { const s = await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); fs.writeFileSync('test/shots/ux_' + (process.env.UXP||'a') + '_' + name + '.jpg', Buffer.from(s.result.data, 'base64')); };
const ROOM = 'r3t' + (Date.now() % 1e6);
function H(pid, o) { return Object.assign({ jmeno: 'X', barva: 0, zvire: 0, vyhry: 0, cepice: 3, x: .5, vpravo: true, sisky: { s: 1, e: 1, b: 2, o: 1, z: 1, n: 1 }, sber: false, stat: { h: 0, c: 0, b: 0 } }, o || {}); }
for (const [w, h] of SIZES) {
  const tag = w + '';
  const p = await page(w, h);
  await p.send('Page.navigate', { url: BASE + '/?m=' + ROOM + w }); await sleep(2000);
  await shot(p, tag + '_join0');
  await p.ev("(function(){var e=document.getElementById('inJmeno');e.value='Eliška';e.dispatchEvent(new Event('input'))})()");
  await p.ev("document.querySelector('#zvirata .zv:nth-child(2)').click();document.querySelector('#barvy .bar:nth-child(3)').click();document.getElementById('barvy').scrollIntoView()"); await sleep(300);
  await shot(p, tag + '_join_zelena');
  await p.ev("document.querySelector('#zvirata .zv:nth-child(5)').click();document.querySelector('#barvy .bar:nth-child(6)').click();document.getElementById('joinMed').scrollIntoView()"); await sleep(300);
  await shot(p, tag + '_join_fialova');
  await p.ev("document.getElementById('btnJoin').disabled=false;document.getElementById('btnJoin').click()"); await sleep(1200);
  await shot(p, tag + '_lobby');
  const pid = await p.ev("localStorage.getItem('sisky_pid')");
  const hraci = {}; hraci[pid] = H(pid, { jmeno: 'Eliška', barva: 5, zvire: 4, stat: { h: 4, c: 1, b: 0 }, cepice: 2 });
  hraci.b1 = H('b1', { jmeno: 'Honza', barva: 1, zvire: 1, robot: true, cepice: 3, stat: { h: 3, c: 0, b: 0 } });
  hraci.b2 = H('b2', { jmeno: 'Cecílie', barva: 3, zvire: 7, robot: true, cepice: 0, stat: { h: 1, c: 0, b: 0 } });
  const base = { faze: 'hra', kolo: 2, poradi: [pid, 'b1', 'b2'], naTahu: pid, znovu: false, zbyva: 39, let: false, pod: 'mir', tuk: false, vitr: 0.5, vitez: null, uroven: 2, urovenJmeno: 'Paseka', urovenPocet: 10, hraci };
  const set = (o) => p.ev('window.__sisky.nastavStav(' + JSON.stringify(Object.assign({}, base, o)) + ')');
  await set({}); await sleep(500); await shot(p, tag + '_tah');
  for (let k = 0; k < 6; k++) { await sleep(450); await shot(p, tag + '_tah_hint' + k); }
  console.log(w, 'tlacitka<44:', await p.ev("JSON.stringify([].map.call(document.querySelectorAll('button,.zv,.bar,.sisb'),function(e){var r=e.getBoundingClientRect();return r.width>0&&(r.width<44||r.height<44)?[e.id||e.className,Math.round(r.width),Math.round(r.height)]:null}).filter(Boolean))"));
  { const hh = JSON.parse(JSON.stringify(hraci)); hh[pid].zmrzly = true; await set({ naTahu: 'b1', hraci: hh }); await sleep(500); await shot(p, tag + '_mrzne'); }
  { const hh = JSON.parse(JSON.stringify(hraci)); hh[pid].cepice = 0; await set({ naTahu: 'b1', hraci: hh }); await sleep(500); await shot(p, tag + '_vyrazen'); }
  { const hh = JSON.parse(JSON.stringify(hraci)); delete hh[pid]; await set({ naTahu: 'b1', hraci: hh }); await sleep(500); await shot(p, tag + '_mimo'); }
  await set({}); await sleep(300);
  await set({ kolo: 5 }); await sleep(300); await shot(p, tag + '_tah_k5'); await set({ kolo: 7 }); await sleep(300); await shot(p, tag + '_tah_k7'); await set({ kolo: 7, naTahu: 'b1' }); await sleep(300); await shot(p, tag + '_ceka_k7'); await set({});
  await set({ vitr: -0.1 }); await sleep(300);
  await set({ vitr: 0.9 }); await sleep(300); await shot(p, tag + '_tah_vichr');
  await set({ let: true, pod: 'let', zbyva: 0 }); await p.ev('window.__sisky.G.zamek=true'); await sleep(400); await shot(p, tag + '_let');
  await set({ let: true, pod: 'jezisek', zbyva: 0 }); await p.ev("window.__sisky.zprava({t:'jezisek',pid:'" + pid + "',sisku:'g'})"); await sleep(700); await shot(p, tag + '_jezisek');
  await sleep(4600); await set({ znovu: true }); await p.ev('window.__sisky.G.zamek=false'); await sleep(900); await shot(p, tag + '_znovu');
  await sleep(2500);
  await set({ naTahu: 'b1' }); await sleep(400); await shot(p, tag + '_ceka');
  await set({ naTahu: 'b1', let: true, pod: 'let' }); await sleep(300); await shot(p, tag + '_ceka_let');
  const hh2 = JSON.parse(JSON.stringify(hraci)); hh2.b2.cepice = 0; hh2[pid].cepice = 1; hh2.b1.cepice = 0;
  await set({ faze: 'konec', vitez: pid, hraci: hh2, naTahu: null, let: false, pod: 'konec' }); await sleep(500); await shot(p, tag + '_konec_vyhra');
  await set({ faze: 'konec', vitez: 'b1', hraci: hh2, naTahu: null, let: false, pod: 'konec', rozhodl: 'cepice' }); await sleep(500); await shot(p, tag + '_konec_prohra');
  await set({ faze: 'konec', vitez: pid, hraci: hh2, naTahu: null, let: false, pod: 'konec', finale: true, sampion: pid }); await sleep(500); await shot(p, tag + '_konec_finale');
  console.log(w, 'chyby:', p.errs.length, p.errs.join('\n'));
}
ch.kill(); bws.close(); process.exit(0);
