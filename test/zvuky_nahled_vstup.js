// vstup pro test/zvuky_nahled.mjs (bundluje se esbuildem, běží v headless Chrome): vykreslí nové zvuky do WAV (base64)
import { Zvuk } from '../tv-src/zvuk.js';
const SR = 44100;
const SYN = ['snehWhoosh', 'snehPouf', 'vlockaStopa', 'vlockaSkrz', 'uhliPal', 'uhliDopad', 'prasatkoOink', 'prasatkoBoing', 'prasatkoPryc', 'vanice', 'dvojPop', 'stranka', 'pop'];
const JING = ['kouzlo', 'prasatko', 'eskalace', 'smrt', 'rozhodnuti', 'jezisek', 'darek', 'vitezstvi'];
function wav(f) {
  let n = f.length; while (n > 1000 && Math.abs(f[n - 1]) < 0.002) n--; n = Math.min(f.length, n + 2000);
  const b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  let pk = 0, sq = 0;
  for (let i = 0; i < n; i++) { const x = Math.max(-1, Math.min(1, f[i])); v.setInt16(44 + i * 2, x * 32767, true); pk = Math.max(pk, Math.abs(x)); sq += x * x; }
  let s = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
  return { b64: btoa(s), peak: pk, rms: Math.sqrt(sq / n), sec: n / SR };
}
(async () => {
  const out = {};
  try {
    for (const m of SYN) {
      const c = new OfflineAudioContext(1, SR * 3, SR), z = new Zvuk(c); z[m]();
      out[m] = wav((await c.startRendering()).getChannelData(0));
    }
    // jingly z hudba.js: jeden offline kontext, každý jingle ve vlastním okně (suspend)
    window.AudioContext = function () { return window.__oc; };
    const slot = 7, c = new OfflineAudioContext(2, SR * slot * JING.length, SR); window.__oc = c;
    const H = (await import('../tv-src/hudba.js')).default;
    const p = JING.map((id, i) => { const t = i * slot + 0.01; return c.suspend(t).then(() => { H.jingle(id); c.resume(); }); });
    H.init();
    const buf = await c.startRendering(); await Promise.all(p);
    const ch = buf.getChannelData(0);
    JING.forEach((id, i) => { out['j_' + id] = wav(ch.subarray(i * slot * SR, (i + 1) * slot * SR)); });
  } catch (e) { out.chyba = String(e && e.stack || e); }
  document.getElementById('out').textContent = JSON.stringify(out);
  document.title = 'hotovo';
})();
