// Vykreslí hudbu do souborů: stejný zvukový kód (tv-src/hudba.js) v OfflineAudioContext v headless Chromu.
// node test/_vyrob_hudbu.mjs  -> public/hudba/<skladba>.wav a j-<jingle>.wav
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import WebSocket from 'ws';
const SR = 32000, ROOT = path.resolve(import.meta.dirname, '..'), OUT = path.join(ROOT, 'public/hudba');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hudba-'));
fs.writeFileSync(path.join(tmp, 'vstup.js'), `import H from ${JSON.stringify(path.join(ROOT, 'tv-src/hudba.js').replace(/\\/g, '/'))}; window.H = H;`);
execFileSync(path.join(ROOT, 'node_modules/@esbuild/win32-x64/esbuild.exe'), [path.join(tmp, 'vstup.js'), '--bundle', '--format=iife', '--outfile=' + path.join(tmp, 'h.js')]);
fs.writeFileSync(path.join(tmp, 'r.html'), '<!doctype html><script src="h.js"></script>');
const exe = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-win64/chrome-headless-shell.exe');
const ch = spawn(exe, ['--remote-debugging-port=9391', '--user-data-dir=' + path.join(tmp, 'prof'), '--autoplay-policy=no-user-gesture-required', 'file:///' + path.join(tmp, 'r.html').replace(/\\/g, '/')], { stdio: 'ignore' });
process.on('exit', () => { try { ch.kill(); } catch (e) {} });
let tabs = null;
for (let i = 0; i < 50 && !tabs; i++) { await new Promise((r) => setTimeout(r, 200)); try { tabs = await (await fetch('http://127.0.0.1:9391/json')).json(); } catch (e) {} }
const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
let id = 0; const cek = {}; ws.on('message', (d) => { const m = JSON.parse(d); if (cek[m.id]) { cek[m.id](m); delete cek[m.id]; } });
const ev = (expr) => new Promise((res) => { const i = ++id; cek[i] = (m) => res(m.result && m.result.result ? m.result.result.value : m); ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } })); });
await new Promise((r) => setTimeout(r, 500));
const skladby = await ev('H.skladby'), jingly = await ev('H.jingly');
fs.mkdirSync(OUT, { recursive: true });
for (const [jm, jeSkl] of skladby.map((s) => [s, true]).concat(jingly.map((j) => [j, false]))) {
  const n = await ev(`(async function(){
    var id=${JSON.stringify(jm)}, tr=${jeSkl}, sr=${SR};
    H._reset(); H._rezimVykresleni();
    var len = H._prelozit(id).len, secs = tr ? 2 * len : len + 2.5;
    window.AudioContext = function(){ return new OfflineAudioContext(1, Math.ceil(secs * sr), sr); };
    H.init(); H.hlasitost(1); H.ticho(false);
    var c = H._ctx(); H._naplanujVse(id, tr ? 2 : 1, tr ? 0 : 0.02);
    var b = await c.startRendering(), d = b.getChannelData(0);
    var a = tr ? Math.round(len * sr) : 0, z = tr ? Math.round(2 * len * sr) : d.length;
    if (!tr) { while (z > a + sr && Math.abs(d[z - 1]) < 0.0005) z--; }
    var o = new Int16Array(z - a); for (var i = 0; i < o.length; i++) o[i] = Math.max(-32768, Math.min(32767, Math.round(d[a + i] * 32767)));
    window.__o = o; return o.length; })()`);
  const parts = [];
  for (let off = 0; off < n; off += 400000) {
    const b64 = await ev(`(function(){var o=window.__o.subarray(${off},${off}+400000),u=new Uint8Array(o.buffer,o.byteOffset,o.byteLength),s='';for(var i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(s)})()`);
    parts.push(Buffer.from(b64, 'base64'));
  }
  const raw = path.join(tmp, jm + '.raw'); fs.writeFileSync(raw, Buffer.concat(parts));
  const nazev = (jeSkl ? '' : 'j-') + jm;
  const vstup = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', String(SR), '-ac', '1', '-i', raw];
  // WAV 22,05 kHz: TV (Tizen) dekóduje OGG 91 s skladby 48 s, M4A 9 s, WAV 6 s; graf má lowpass 4,2 kHz, víc není třeba
  execFileSync('ffmpeg', vstup.concat(['-ar', '22050', '-c:a', 'pcm_s16le', path.join(OUT, nazev + '.wav')]));
  let pk = 0; const v = Buffer.concat(parts); for (let i = 0; i < v.length; i += 2) pk = Math.max(pk, Math.abs(v.readInt16LE(i)));
  console.log(nazev, (n / SR).toFixed(2) + ' s', 'peak', (pk / 32768).toFixed(2), Math.round(fs.statSync(path.join(OUT, nazev + '.wav')).size / 1024) + ' kB');
}
process.exit(0);
