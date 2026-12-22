// Play-test: 1 TV + N mobilů (headless Chromium přes CDP), hraje se přes skutečné dotykové události.
// Použití: node test/_hrac.mjs <3|1|2> [maxSekund=600]   -> test/shots/hrac_<n>f_*.jpg, test/_hrac_<n>f.log, test/_hrac_<n>f.json
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
const NP = +(process.argv[2] || 3), MAXS = +(process.argv[3] || 600), PORT = 9360 + NP, BASE = 'http://localhost:8791';
const ROOM = 'h' + NP + 'x' + String(Date.now() % 1e7); // jen [a-z0-9]{1,12}, jinak spadne do místnosti „doma“
const exe = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-win64/chrome-headless-shell.exe');
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'hrac-'));
const ch = spawn(exe, ['--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required', '--no-first-run',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now(), ts = () => ((Date.now() - T0) / 1000).toFixed(1).padStart(6);
const logf = 'test/_hrac_' + NP + 'f.log'; fs.writeFileSync(logf, '');
const log = (...a) => { const s = ts() + 's ' + a.join(' '); console.log(s); fs.appendFileSync(logf, s + '\n'); };
const problems = [], consoleErr = [];
const prob = (m) => { problems.push(ts() + 's ' + m); log('!! ' + m); };

async function cdp(wsUrl, name) {
  const ws = new WebSocket(wsUrl); await new Promise((r) => ws.on('open', r));
  let id = 0; const wait = {};
  ws.on('message', (m) => {
    const d = JSON.parse(m);
    if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id]; return; }
    if (d.method === 'Runtime.exceptionThrown') consoleErr.push(ts() + 's [' + name + '] EXC ' + JSON.stringify(d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description || d.params.exceptionDetails.text).slice(0, 300));
    if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) consoleErr.push(ts() + 's [' + name + '] ' + d.params.type + ' ' + d.params.args.map((a) => a.value || a.description || '').join(' ').slice(0, 300));
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') consoleErr.push(ts() + 's [' + name + '] LOG ' + d.params.entry.text + ' ' + (d.params.entry.url || ''));
  });
  const send = (method, params) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  return { send, ev, name, close: () => ws.close() };
}
let bws, bid = 0; const bwait = {};
async function bconn() { const v = await (await fetch('http://localhost:' + PORT + '/json/version')).json(); bws = new WebSocket(v.webSocketDebuggerUrl); await new Promise((r) => bws.on('open', r)); bws.on('message', (m) => { const d = JSON.parse(m); if (d.id && bwait[d.id]) { bwait[d.id](d); delete bwait[d.id]; } }); }
const bsend = (method, params) => new Promise((r) => { const i = ++bid; bwait[i] = r; bws.send(JSON.stringify({ id: i, method, params })); });
async function newTab(name, w, h, mobile) {
  // každý telefon = vlastní browser context (jinak by sdílely localStorage = stejné pid)
  const ctx = await bsend('Target.createBrowserContext', {});
  const tgt = await bsend('Target.createTarget', { url: 'about:blank', browserContextId: ctx.result.browserContextId });
  const c = await cdp('ws://localhost:' + PORT + '/devtools/page/' + tgt.result.targetId, name); c.tid = tgt.result.targetId;
  await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile: !!mobile });
  if (mobile) { await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); }
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  return c;
}
let nshots = 0;
async function shot(c, label) {
  if (nshots > 160) return;
  try { const s = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 62 }); if (s.result) { nshots++; fs.writeFileSync('test/shots/hrac_' + NP + 'f_' + label + '.jpg', Buffer.from(s.result.data, 'base64')); } } catch (e) {}
}
// dotyk
async function tap(c, x, y) {
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60);
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function rect(c, sel) { return c.ev('(function(){var e=document.querySelector(' + JSON.stringify(sel) + ');if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}})()'); }
async function tapSel(c, sel) { const r = await rect(c, sel); if (!r) return false; await tap(c, r.x + r.w / 2, r.y + r.h / 2); return true; }
async function drag(c, x0, y0, dx, dy) {
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
  const n = 12;
  for (let i = 1; i <= n; i++) { await sleep(30); await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * i / n, y: y0 + dy * i / n }] }); }
  await sleep(120);
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const PHONE_STATE = `(function(){var on=document.querySelector('.scr.on');var g=function(i){var e=document.getElementById(i);return e&&e.offsetParent!==null?e.textContent.trim():''};
 var st=document.getElementById('strom');return JSON.stringify({scr:on?on.id:'',hud:g('hudTx'),stav:g('tahStav'),cas:g('cekaCas'),po:g('cekaPo'),jm:g('cekaJmeno'),odp:g('odpocetN'),stromVid:!!(st&&st.offsetParent!==null),spoj:(document.getElementById('spoj')||{}).className,zn:(function(){var e=document.getElementById('znovuNote');return e&&getComputedStyle(e).opacity>0.1&&getComputedStyle(e).visibility!=='hidden'?g('znovuTx'):''})()})})()`;
const TV_STATE = `(function(){var a=window.__hra;if(!a)return null;var h=a.hra;return JSON.stringify({faze:h.faze,pod:h.pod,kolo:h.kolo,na:h.naTahu,tc:h.tahCas,err:a.errors.length,fps:a.fps,vit:h.vitez})})()`;

const NAMES = ['Anička', 'Tomáš', 'Babi'];
async function joinPhone(c, i) {
  await c.send('Page.navigate', { url: BASE + '/?m=' + ROOM }); await sleep(2500);
  await c.ev("(function(){var e=document.getElementById('inJmeno');e.value='';e.focus()})()");
  await c.send('Input.insertText', { text: NAMES[i] }); await sleep(200);
  // zvíře a barva (skutečné klepnutí)
  await c.ev("document.getElementById('zvirata').scrollIntoView()");
  await tapSel(c, '#zvirata .zv:nth-child(' + (2 + i * 2) + ')'); await sleep(150);
  await c.ev("document.getElementById('barvy').scrollIntoView()");
  await tapSel(c, '#barvy .bar:nth-child(' + (2 + i * 2) + ')'); await sleep(150);
  await c.ev("document.getElementById('btnJoin').scrollIntoView()");
  if (i === 0) await shot(c, 'join_p1');
  await tapSel(c, '#btnJoin'); await sleep(1200);
}

for (let i = 0; i < 40; i++) { try { await fetch('http://localhost:' + PORT + '/json/version'); break; } catch (e) { await sleep(300); } }
await bconn();
const tv = await newTab('TV', 1280, 720, false);
await tv.send('Page.navigate', { url: BASE + '/tv/?m=' + ROOM + (process.env.TVQ || '') });
await sleep(3500);
log('TV start', await tv.ev(TV_STATE));
const phones = [];
for (let i = 0; i < NP; i++) { const p = await newTab('tel' + (i + 1), +(process.env.PW || 390), +(process.env.PH || 844), true); phones.push(p); await joinPhone(p, i); log('tel' + (i + 1) + ' joined', await p.ev(PHONE_STATE)); }
await tv.send('Page.bringToFront');
await sleep(1500);
await shot(tv, 'tv_lobby'); for (let i = 0; i < NP; i++) await shot(phones[i], 'lobby_p' + (i + 1));
log('lobby TV', await tv.ev(TV_STATE));
log('lobby tel1 start btn', await phones[0].ev("(function(){var b=document.getElementById('btnStart');return b.disabled+' | '+document.getElementById('lobbyNapoveda').textContent})()"));
await tapSel(phones[0], '#btnStart');
log('START pressed');

// ---- hlavní smyčka ----
const lastPh = phones.map(() => ''), turnShot = phones.map(() => ({ key: '', done: false })), phTextSince = phones.map(() => ({ txt: '', t: 0 }));
let lastTv = '', podSince = Date.now(), podPrev = '', lastNa = null, landAt = 0, kolaVid = {}, gameOver = false, endAt = 0, shotsDone = {};
const stats = { turns: 0, shots: 0, phaseMax: {}, landToTurn: [], mismatch: [], timerDiff: [], layout: null, stuck: [], tahLatency: [] };
const once = async (k, fn) => { if (!shotsDone[k]) { shotsDone[k] = 1; await fn(); } };
let lastPress = 0, presses = 0, lastLandShot = 0, lastPeriodic = 0, znovuPressed = false, afterEnd = [];
async function playTurn(i) {
  const c = phones[i];
  const info = JSON.parse(await c.ev(`(function(){var r=document.getElementById('cv').getBoundingClientRect();var b=[].map.call(document.querySelectorAll('#lista .sisb'),function(e){var q=e.getBoundingClientRect();return {s:e.getAttribute('data-s'),x:q.left+q.width/2,y:q.top+q.height/2,vis:q.right>0&&q.left<innerWidth}});return JSON.stringify({cv:{x:r.left,y:r.top,w:r.width,h:r.height},b:b,vw:innerWidth,vh:innerHeight})})()`));
  const vis = info.b.filter((b) => b.vis);
  if (vis.length) { const b = vis[Math.floor(Math.random() * vis.length)]; await tap(c, b.x, b.y); await sleep(250); log('tel' + (i + 1), 'vybral šišku', b.s); }
  const A = { x: info.cv.x + info.cv.w / 2, y: info.cv.y + info.cv.h / 2 };
  const L = Math.max(90, Math.min(175, Math.min(info.cv.w, info.cv.h * 1.1) * 0.36));
  const a = 0.25 + Math.random() * (Math.PI - 0.5), p = 0.35 + Math.random() * 0.65;
  const dx = -Math.cos(a) * L * p, dy = Math.sin(a) * L * p;
  // trochu času na „přemýšlení“
  await sleep(300 + Math.random() * 1500);
  const st = JSON.parse(await c.ev(PHONE_STATE));
  if (st.scr !== 's-tah') { log('tel' + (i + 1), 'tah už skončil před výstřelem (timeout?)', st.scr); return; }
  await drag(c, A.x, A.y, dx, dy);
  stats.shots++;
  log('tel' + (i + 1), 'VÝSTŘEL a=' + a.toFixed(2) + ' p=' + p.toFixed(2));
}
const busy = phones.map(() => false);
const tEnd = Date.now() + MAXS * 1000;
while (Date.now() < tEnd) {
  await sleep(200);
  const tvs = await tv.ev(TV_STATE); if (!tvs) continue;
  const T = JSON.parse(tvs);
  const key = T.faze + '/' + T.pod + '/' + T.kolo + '/' + T.na;
  if (key !== lastTv) {
    const now = Date.now(), dur = (now - podSince) / 1000;
    if (podPrev && podPrev.split('/')[1] !== 'mir' && dur > 3) { stats.stuck.push({ pod: podPrev, sec: dur, at: ts() }); prob('TV fáze ' + podPrev + ' trvala ' + dur.toFixed(1) + ' s'); }
    const pn = podPrev.split('/')[1]; if (pn) stats.phaseMax[pn] = Math.max(stats.phaseMax[pn] || 0, dur);
    log('TV', key, 'tc=' + (T.tc && T.tc.toFixed ? T.tc.toFixed(1) : T.tc), 'fps=' + T.fps, 'err=' + T.err);
    // přistání -> další tah
    if (T.pod === 'usadit' || T.pod === 'jezisek') { if (!landAt) landAt = now; }
    if (T.pod === 'mir' && landAt) { stats.landToTurn.push((now - landAt) / 1000); if ((now - landAt) / 1000 > 3) prob('Od dopadu do dalšího tahu ' + ((now - landAt) / 1000).toFixed(1) + ' s'); landAt = 0; }
    if (T.pod === 'mir') stats.turns++;
    podPrev = key; podSince = now; lastTv = key;
    if (T.faze === 'hra') {
      if (T.pod === 'mir' && !shotsDone['mir1']) { shotsDone['mir1'] = 1; setTimeout(() => shot(tv, 'tv_prvni_tah'), 600); }
      if (T.pod === 'usadit' && Date.now() - lastLandShot > 10000) { lastLandShot = Date.now(); setTimeout(() => { shot(tv, 'tv_dopad_' + stats.turns); phones.forEach((p, i) => shot(p, 'dopad_' + stats.turns + '_p' + (i + 1))); }, 500); }
      if (T.pod === 'jezisek') { const k = 'jez' + Math.min(2, Object.keys(shotsDone).filter((x) => x.startsWith('jez')).length); if (!shotsDone[k]) { shotsDone[k] = 1; setTimeout(() => { shot(tv, 'tv_jezisek_' + stats.turns); phones.forEach((p, i) => shot(p, 'jezisek_' + stats.turns + '_p' + (i + 1))); }, 700); } }
    }
  }
  if (T.faze === 'hra' && Date.now() - lastPeriodic > 45000) { lastPeriodic = Date.now(); shot(tv, 'tv_t' + Math.round((Date.now() - T0) / 1000)); }
  // fáze konec
  if (T.faze === 'konec' && !gameOver) { gameOver = true; endAt = Date.now(); log('KONEC HRY na TV'); await sleep(2500); await shot(tv, 'tv_konec'); for (let i = 0; i < NP; i++) await shot(phones[i], 'konec_p' + (i + 1)); }
  // telefony
  for (let i = 0; i < NP; i++) {
    const s = await phones[i].ev(PHONE_STATE); if (!s) continue;
    const P = JSON.parse(s), line = [P.scr, P.hud, P.stav, P.cas, P.po, P.jm, P.zn].join(' | ');
    if (line !== lastPh[i]) { log('tel' + (i + 1), line, '  <TV pod=' + T.pod + ' na=' + T.na + '>'); lastPh[i] = line; }
    if (P.stromVid) prob('tel' + (i + 1) + ': minihra se stromem je VIDITELNÁ');
    // konzistence textu „letí“
    const txt = P.stav + '|' + P.cas + '|' + (P.scr === 's-tah' ? P.hud : '');
    if (/letí/.test(txt) && T.pod !== 'let') {
      if (phTextSince[i].txt !== 'bad') phTextSince[i] = { txt: 'bad', t: Date.now() };
      else if (Date.now() - phTextSince[i].t > 1200 && !phTextSince[i].rep) { phTextSince[i].rep = 1; stats.mismatch.push({ at: ts(), tel: i + 1, tvPod: T.pod, txt }); prob('tel' + (i + 1) + ' říká "letí" ale TV pod=' + T.pod + ' (>1,2 s)'); }
    } else phTextSince[i] = { txt: '', t: 0 };
    // časovač
    if (P.scr === 's-tah' && T.pod === 'mir' && typeof T.tc === 'number') { const d = Math.abs(+P.odp - Math.ceil(T.tc)); if (!isNaN(d)) { stats.timerDiff.push(d); if (d > 2 && stats.timerDiff.filter((x) => x > 2).length < 4) prob('časovač tel' + (i + 1) + '=' + P.odp + ' vs TV=' + T.tc.toFixed(1)); } }
    // tah
    const tk = T.kolo + '/' + T.na;
    if (P.scr === 's-tah' && !busy[i] && T.pod === 'mir' && turnShot[i].key !== tk) {
      turnShot[i].key = tk; busy[i] = true;
      (async () => {
        if (!stats.layout) {
          stats.layout = JSON.parse(await phones[i].ev(`(function(){var o={};['odpocet','hudVelky','hudMaly','vitrSvg','cv','tahStav','popisSiska','lista','btnTuk','mute2'].forEach(function(i){var e=document.getElementById(i);if(e){var r=e.getBoundingClientRect();o[i]=[Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)]}});o.vw=innerWidth;o.vh=innerHeight;o.sw=document.documentElement.scrollWidth;o.sh=document.documentElement.scrollHeight;return JSON.stringify(o)})()`));
          log('LAYOUT tel' + (i + 1), JSON.stringify(stats.layout));
        }
        await once('tah_p' + (i + 1), async () => { await sleep(400); await shot(phones[i], 'tah_p' + (i + 1)); });
        await shot(tv, 'tv_pred_vystrelem_' + stats.turns);
        const t1 = Date.now(); try { await playTurn(i); } catch (e) { log('chyba playTurn', e.message); }
        await once('let_p' + (i + 1), async () => { await sleep(900); await shot(phones[i], 'let_p' + (i + 1)); await shot(tv, 'tv_let_' + (i + 1)); });
        busy[i] = false;
      })();
    }
  }
  // po konci: zkus Hrát znovu (telefony postupně, sleduje se, jestli TV zprávu dostala a fáze se změnila)
  if (gameOver && Date.now() - endAt > 4000 && (!znovuPressed || (T.faze === 'konec' && Date.now() - lastPress > 5000 && presses < 6))) {
    znovuPressed = true; lastPress = Date.now(); const who = presses % NP; presses++;
    const bt = await phones[who].ev("(function(){var b=document.getElementById('btnZnovu');var r=b.getBoundingClientRect();return b.textContent+' disabled='+b.disabled+' rect='+Math.round(r.left)+','+Math.round(r.top)+','+Math.round(r.width)+'x'+Math.round(r.height)+' scr='+document.querySelector('.scr.on').id})()");
    const m0 = await tv.ev('window.__hra.nMsg+"/"+window.__hra.lastMsg');
    log('tel' + (who + 1) + ' tlačítko:', bt, ' TV zpráv před:', m0);
    await tapSel(phones[who], '#btnZnovu'); await sleep(700);
    log('Hrát znovu stisknuto (tel' + (who + 1) + ') TV zpráv po:', await tv.ev('window.__hra.nMsg+"/"+window.__hra.lastMsg'), 'faze:', await tv.ev('window.__hra.hra.faze'));
    if (presses === 1) endAt = Date.now();
  }
  if (znovuPressed && Date.now() - endAt > 40000) break;
  if (znovuPressed) {
    if (!afterEnd.length || Date.now() - afterEnd[afterEnd.length - 1] > 5000) { afterEnd.push(Date.now()); await shot(tv, 'tv_po_znovu_' + afterEnd.length); for (let i = 0; i < NP; i++) await shot(phones[i], 'po_znovu_' + afterEnd.length + '_p' + (i + 1)); }
  }
}
log('--- KONEC SKRIPTU ---', 'TV', await tv.ev(TV_STATE));
const tvErr = await tv.ev('JSON.stringify(window.__hra?window.__hra.errors:null)');
const kontrola = await tv.ev('JSON.stringify(window.__hra&&window.__hra.kontrola?window.__hra.kontrola.counts:null)');
const sum = { room: ROOM, np: NP, dur: (Date.now() - T0) / 1000, stats: Object.assign({}, stats, { timerDiffMax: Math.max(0, ...stats.timerDiff), timerDiff: undefined, landToTurnMax: Math.max(0, ...stats.landToTurn) }), problems, consoleErr, tvErr, kontrola, gameOver, shots: nshots };
fs.writeFileSync('test/_hrac_' + NP + 'f.json', JSON.stringify(sum, null, 1));
log('shrnutí uloženo; problems=' + problems.length + ' consoleErr=' + consoleErr.length + ' tvErr=' + tvErr);
ch.kill(); process.exit(0);
