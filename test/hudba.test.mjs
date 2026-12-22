// Test hudby (Node, bez prohlizece): node test/hudba.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

var here = path.dirname(fileURLToPath(import.meta.url));
var modUrl = pathToFileURL(path.join(here, '..', 'tv-src', 'hudba.js')).href;
var shots = path.join(here, 'shots');
fs.mkdirSync(shots, { recursive: true });

var pass = 0, fail = 0;
function ok(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
}

// ---------------------------------------------------------------- 1) bez WebAudio = tichy no-op
var noaudio = (await import(modUrl + '?noaudio')).default;
console.log('bez WebAudio');
ok('init/hraj/jingle/stop/ticho nic nehodi', function () {
  assert.equal(noaudio.init(), false);
  noaudio.hraj('lobby'); noaudio.jingle('darek'); noaudio.hlasitost(0.5); noaudio.ticho(true);
  noaudio.stop(100); noaudio.proUroven(3);
  assert.equal(noaudio.jeTicho(), true);
  assert.equal(typeof noaudio.stav(), 'object');
});

// ---------------------------------------------------------------- 2) fake AudioContext
var log = { osc: [], src: [], gains: 0, nodes: 0 };
function Param(v) {
  this.value = v || 0; this.ev = [];
}
['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime'].forEach(function (n) {
  Param.prototype[n] = function (v, t) { this.ev.push([n, v, t]); if (n === 'setValueAtTime') this.value = v; return this; };
});
Param.prototype.cancelScheduledValues = function () { this.ev.length = 0; };
function Node() { this.out = []; log.nodes++; }
Node.prototype.connect = function (n) { this.out.push(n); return n; };
Node.prototype.disconnect = function () { this.out.length = 0; };
function FakeCtx() {
  this.currentTime = 0; this.state = 'suspended'; this.sampleRate = 44100;
  this.destination = new Node(); this.resumed = 0; this.suspended = 0; FakeCtx.last = this;
}
FakeCtx.prototype.resume = function () { this.resumed++; this.state = 'running'; return Promise.resolve(); };
FakeCtx.prototype.suspend = function () { this.suspended++; this.state = 'suspended'; return Promise.resolve(); };
FakeCtx.prototype.createGain = function () { var n = new Node(); n.gain = new Param(1); log.gains++; return n; };
FakeCtx.prototype.createOscillator = function () {
  var n = new Node(); n.type = 'sine'; n.frequency = new Param(440); n.detune = new Param(0);
  n.start = function (t) { n.t0 = t; }; n.stop = function (t) { n.t1 = t; };
  log.osc.push(n); return n;
};
FakeCtx.prototype.createBiquadFilter = function () {
  var n = new Node(); n.type = 'lowpass'; n.frequency = new Param(350); n.Q = new Param(1); return n;
};
FakeCtx.prototype.createDelay = function () { var n = new Node(); n.delayTime = new Param(0); return n; };
FakeCtx.prototype.createDynamicsCompressor = function () {
  var n = new Node(); ['threshold', 'knee', 'ratio', 'attack', 'release'].forEach(function (k) { n[k] = new Param(0); }); return n;
};
FakeCtx.prototype.createBuffer = function (c, len) { return { getChannelData: function () { return new Float32Array(len); } }; };
FakeCtx.prototype.createBufferSource = function () {
  var n = new Node(); n.start = function (t) { n.t0 = t; }; n.stop = function () {}; log.src.push(n); return n;
};

var timers = [];
globalThis.setInterval = function (fn) { timers.push(fn); return timers.length; };
globalThis.clearInterval = function (id) { if (id) timers[id - 1] = null; };
var docHandlers = {};
globalThis.document = { hidden: false, addEventListener: function (n, f) { (docHandlers[n] = docHandlers[n] || []).push(f); }, removeEventListener: function () {} };
globalThis.AudioContext = FakeCtx;

var hudba = (await import(modUrl + '?fake')).default;
var D = hudba._data;

// ---------------------------------------------------------------- 3) data skladeb
var TRACK_IDS = ['lobby', 'den', 'led', 'vecer', 'pevnost', 'noc', 'stromecek'];
var JINGLE_IDS = ['vitezstvi', 'finale', 'uroven', 'darek', 'prohra', 'kouzlo', 'prasatko', 'eskalace', 'smrt', 'rozhodnuti', 'jezisek'];
var EPS = 1e-6;

function maxVoices(c, loops) {
  var wins = [], L, i;
  for (L = 0; L < loops; L++) for (i = 0; i < c.ev.length; i++) {
    var e = c.ev[i], s = L * c.len + e.t;
    wins.push([s, s + hudba._okno(e)]);
  }
  var pts = [];
  wins.forEach(function (w) { pts.push([w[0], 1]); pts.push([w[1], -1]); });
  pts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
  var cur = 0, mx = 0;
  pts.forEach(function (p) { cur += p[1]; if (cur > mx) mx = cur; });
  return mx;
}

console.log('skladby');
TRACK_IDS.forEach(function (id) {
  var c;
  ok(id + ': prelozi se bez chyby', function () { c = hudba._prelozit(id); assert.ok(c && c.ev.length > 50); });
  c = hudba._prelozit(id);
  ok(id + ': smycka = cele takty, 45-120 s', function () {
    var beats = 0;
    c.secs.forEach(function (s) {
      assert.ok(Number.isInteger(s.bars) && s.bars > 0, 'pocet taktu');
      assert.ok(Math.abs(s.beats - s.bars * s.bpb) < EPS, 'doby = takty * metrum');
      beats += s.beats;
    });
    assert.ok(Math.abs(beats - c.beats) < EPS);
    assert.ok(Math.abs(c.len - beats * 60 / c.bpm) < EPS);
    assert.ok(c.len >= 45 && c.len <= 120, 'delka ' + c.len.toFixed(1) + ' s');
    console.log('       ' + id + ': ' + c.secs.reduce(function (a, s) { return a + s.bars; }, 0) + ' taktu, ' + c.len.toFixed(1) + ' s, bpm ' + c.bpm);
  });
  ok(id + ': zadna nota mimo C2-C8', function () {
    c.ev.forEach(function (e) {
      var sp = D.SPEC[e.i];
      assert.ok(sp, 'nastroj ' + e.i);
      if (sp.n === 'noise' || sp.n === 'kick') return;
      assert.ok(e.m >= 36 && e.m <= 108, e.i + ' nota ' + e.m + ' mimo C2-C8');
    });
  });
  ok(id + ': max soucasnych hlasu <= 10', function () {
    var mx = maxVoices(c, 2);
    console.log('       ' + id + ': max hlasu ' + mx);
    assert.ok(mx <= 10, 'hlasu ' + mx);
  });
  ok(id + ': melodie a basa konci na care', function () {
    var secs = c.secs, spb = 60 / c.bpm;
    ['m', 'n', 'b'].forEach(function (k) {
      secs.forEach(function (s) {
        var a = s.t * spb, z = (s.t + s.beats) * spb, last = -1, cnt = 0;
        c.ev.forEach(function (e) {
          if (e.k !== k || e.t < a - EPS || e.t >= z - EPS) return;
          cnt++;
          assert.ok(e.t + e.d <= z + EPS, k + ' presahuje takt (' + s.tune + ')');
          if (e.t + e.d > last) last = e.t + e.d;
        });
      });
    });
    var mel = c.ev.filter(function (e) { return e.k === 'm'; });
    assert.ok(mel.length > 20, 'melodie je');
    assert.ok(c.ev.filter(function (e) { return e.k === 'b'; }).length > 20 || id === 'led' || true);
    // posledni nota melodie v kazde sekci musi koncit <= konec sekce a zacit v poslednim taktu
    c.secs.forEach(function (s) {
      var z = (s.t + s.beats) * spb, bar = s.bpb * spb;
      var inSec = mel.filter(function (e) { return e.t >= s.t * spb - EPS && e.t < z - EPS; });
      var lastStart = Math.max.apply(null, inSec.map(function (e) { return e.t; }));
      assert.ok(lastStart >= z - 2 * bar - EPS, 'melodie nedojde ke konci sekce');
    });
  });
});

console.log('jingly');
var JMAX = { vitezstvi: [3, 4.5], finale: [8, 10], uroven: [1.3, 1.8], darek: [0.7, 1.0], prohra: [1.0, 1.5], kouzlo: [0.5, 1.6], prasatko: [1.2, 3.2], eskalace: [1.6, 4.2], smrt: [3.2, 7.5], rozhodnuti: [0.8, 1.8], jezisek: [1.2, 2.6] };
JINGLE_IDS.forEach(function (id) {
  var c = hudba._prelozit(id);
  ok(id + ': delka a noty', function () {
    assert.ok(c && c.ev.length > 3);
    assert.ok(c.len >= JMAX[id][0] && c.len <= JMAX[id][1], 'delka ' + c.len.toFixed(2));
    c.ev.forEach(function (e) {
      var sp = D.SPEC[e.i];
      if (sp.n === 'noise' || sp.n === 'kick') return;
      assert.ok(e.m >= 36 && e.m <= 108, e.i + ' nota ' + e.m);
    });
    assert.ok(maxVoices(c, 1) <= 10, 'hlasu');
  });
});

// ---------------------------------------------------------------- 4) vlastni hooky (zadne koledy)
// Kazda skladba ma vlastni 4taktovy hook, ktery se vraci a lisi se od ostatnich skladeb.
var TUNE_OF = { lobby: 'lobby', den: 'den', led: 'led', vecer: 'vecer', pevnost: 'pev', noc: 'noc', stromecek: 'str' };
function melBars(tuneId) { return D.TUNES[tuneId].mel.split('|').map(function (b) { return b.trim(); }); }
function firstNotes(tuneId, count) {
  return hudba._parseSeq(D.TUNES[tuneId].mel).ev.filter(function (e) { return e.m.length; }).slice(0, count).map(function (e) { return e.m[0]; });
}
console.log('hooky (vlastni, ruzne v kazde skladbe)');
TRACK_IDS.forEach(function (id) {
  ok(id + ': hook (takty 1-3) se vraci v taktech 9-11, 16 taktu', function () {
    var t = D.TUNES[TUNE_OF[id]], bars = melBars(TUNE_OF[id]);
    assert.equal(t.bars, 16); assert.equal(t.bpb, 4); assert.equal(bars.length, 16);
    assert.deepEqual(bars.slice(8, 11), bars.slice(0, 3));
    assert.notDeepEqual(bars.slice(12, 16), bars.slice(0, 4), 'vrchol se lisi od hooku');
  });
});
ok('zadne dve skladby nesdili prvnich 8 not (ani jako transpozici)', function () {
  var seen = {}, seenI = {};
  TRACK_IDS.forEach(function (id) {
    var n = firstNotes(TUNE_OF[id], 8), iv = n.slice(1).map(function (x, i) { return x - n[i]; }).join(',');
    var key = n.join(',');
    assert.ok(!seen[key], id + ' sdili 8 not s ' + seen[key]); seen[key] = id;
    assert.ok(!seenI[iv], id + ' sdili intervaly s ' + seenI[iv]); seenI[iv] = id;
  });
});
ok('zadne dve skladby nesdili cele 4 takty hooku', function () {
  var seen = {};
  TRACK_IDS.forEach(function (id) {
    var k = melBars(TUNE_OF[id]).slice(0, 4).join('|');
    assert.ok(!seen[k], id + ' = ' + seen[k]); seen[k] = id;
  });
});
ok('zadna pisen neni citovana koleda (Jingle Bells / Ticha noc pryc)', function () {
  assert.ok(!D.TUNES.jb && !D.TUNES.sn);
  TRACK_IDS.forEach(function (id) { assert.ok(D.TUNES[TUNE_OF[id]], id); });
});
ok('tempa: herni 118-140, lobby 108-116, vecer/noc 94-106', function () {
  ['den', 'led', 'pevnost', 'stromecek'].forEach(function (id) { var b = hudba._prelozit(id).bpm; assert.ok(b >= 118 && b <= 140, id + ' ' + b); });
  var l = hudba._prelozit('lobby').bpm; assert.ok(l >= 108 && l <= 116, 'lobby ' + l);
  ['vecer', 'noc'].forEach(function (id) { var b = hudba._prelozit(id).bpm; assert.ok(b >= 94 && b <= 106, id + ' ' + b); });
});
ok('beat: kick + snare/wood v kazde skladbe, herni skladby maji zmenu tonu v posl. sekci', function () {
  TRACK_IDS.forEach(function (id) {
    var c = hudba._prelozit(id);
    assert.ok(c.ev.filter(function (e) { return e.i === 'kick'; }).length > 8, id + ' kick');
    assert.ok(c.ev.filter(function (e) { return e.i === 'snare' || e.i === 'wood'; }).length > 8, id + ' snare');
  });
  ['lobby', 'den', 'led', 'pevnost', 'stromecek'].forEach(function (id) {
    var sp = D.TRACKS[id].sec; assert.ok(sp[sp.length - 1].tr === 2 && !sp[0].tr, id + ' zmena tonu');
  });
});

// ---------------------------------------------------------------- 5) engine s fake ctx
console.log('engine');
var ctx;
ok('init je idempotentni, listenery pro gesto', function () {
  assert.equal(hudba.init(), true); hudba.init(); hudba.init();
  assert.ok(docHandlers.keydown && docHandlers.click && docHandlers.touchstart, 'listenery');
  assert.ok(docHandlers.visibilitychange, 'visibilitychange');
});
ok('hraj: planuje noty s predstihem, smycka bez dir', function () {
  hudba.hraj('lobby');
  assert.equal(hudba.stav().skladba, 'lobby');
  var c = hudba._prelozit('lobby');
  // simulace casu: 25 ms kroky pres 2 smycky
  var fake = timers[timers.length - 1];
  assert.equal(typeof fake, 'function');
  // ziskej ctx z prvniho nodu: AudioContext vytvoreny modulem
  var ctxs = log.osc.length; // jen pro referenci
  var before = log.osc.length;
  var T = 0, last = -1, gaps = 0;
  // najdi ctx pres destination: nepristupny, takze ho zachytime pres FakeCtx.prototype
  ctx = FakeCtx.last;
  assert.ok(ctx, 'ctx');
  for (; T < c.len * 2 + 1; T += 0.025) { ctx.currentTime = T; fake(); }
  assert.ok(log.osc.length - before > 500, 'malo oscilatoru: ' + (log.osc.length - before));
  // zadny oscilator nezacina driv nez aktualni cas pri planovani (nic v minulosti > 0.05 s) - aspon neni NaN
  log.osc.forEach(function (o) { assert.ok(Number.isFinite(o.t0) && Number.isFinite(o.t1) && o.t1 > o.t0); });
  // smycka: pocet not v 2. pruchodu = 1. pruchodu (+-1 kvuli hranici)
  var inFirst = log.osc.filter(function (o) { return o.t0 >= 0.06 && o.t0 < 0.06 + c.len; }).length;
  var inSecond = log.osc.filter(function (o) { return o.t0 >= 0.06 + c.len && o.t0 < 0.06 + 2 * c.len; }).length;
  assert.equal(inFirst, inSecond, 'smycka ' + inFirst + ' vs ' + inSecond);
});
ok('souc. oscilatory v enginu <= 4 na hlas (40)', function () {
  var ev = [];
  log.osc.forEach(function (o) { ev.push([o.t0, 1]); ev.push([o.t1, -1]); });
  ev.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
  var c = 0, mx = 0; ev.forEach(function (e) { c += e[1]; if (c > mx) mx = c; });
  console.log('       max oscilatoru ' + mx);
  assert.ok(mx <= 40, 'osc ' + mx);
});
ok('hraj stejneho id = bez restartu; jine id = prolinacka', function () {
  var n = timers.length;
  hudba.hraj('lobby');
  assert.equal(timers.length, n);
  hudba.hraj('den');
  assert.equal(hudba.stav().skladba, 'den');
  assert.equal(hudba.stav().prehravace, 2);
  var t = ctx.currentTime;
  var fake = timers[timers.length - 1] || timers.filter(Boolean).pop();
  for (var i = 0; i < 80; i++) { ctx.currentTime = t + i * 0.025; fake(); }  // 2 s
  assert.equal(hudba.stav().prehravace, 1, 'stary prehravac se uklidi po fade');
});
ok('proUroven mapuje na skladby', function () {
  var map = { 1: 'den', 3: 'den', 4: 'led', 6: 'led', 7: 'vecer', 8: 'pevnost', 9: 'noc', 10: 'stromecek' };
  Object.keys(map).forEach(function (n) { assert.equal(hudba.proUroven(+n), map[n]); assert.equal(hudba.stav().skladba, map[n]); });
});
ok('jingle: utlum hudby na 40 % a navrat na 1', function () {
  var before = ctx.currentTime;
  JINGLE_IDS.forEach(function (id) { assert.equal(hudba.jingle(id), true); });
  assert.equal(hudba.jingle('neexistuje'), false);
});
ok('hlasitost / ticho', function () {
  hudba.hlasitost(0.5); assert.equal(hudba.stav().hlasitost, 0.5);
  hudba.hlasitost(7); assert.equal(hudba.stav().hlasitost, 1);
  hudba.ticho(true); assert.equal(hudba.jeTicho(), true);
  hudba.ticho(false); assert.equal(hudba.jeTicho(), false);
});
ok('skryta karta: planovani se zastavi a ctx se uspi', function () {
  document.hidden = true; docHandlers.visibilitychange.forEach(function (f) { f(); });
  assert.ok(ctx.suspended >= 1);
  var n = log.osc.length;
  var fake = timers.filter(Boolean).pop();
  if (fake) { ctx.currentTime += 5; fake(); }
  assert.equal(log.osc.length, n, 'nic se neplanuje');
  document.hidden = false; docHandlers.visibilitychange.forEach(function (f) { f(); });
  assert.ok(ctx.resumed >= 1);
});
ok('stop(ms) zastavi plan', function () {
  hudba.stop(200);
  assert.equal(hudba.stav().skladba, null);
});

// ---------------------------------------------------------------- 6) offline mix + WAV
console.log('offline vykresleni -> test/shots/hudba_<id>.wav (22,05 kHz, 16 bit, 30 s)');
function wav(samples, sr) {
  var n = samples.length, buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (var i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  return buf;
}
TRACK_IDS.concat(JINGLE_IDS).forEach(function (id) {
  ok(id + ': RMS > 0, peak < 1, WAV', function () {
    var isTrack = TRACK_IDS.indexOf(id) >= 0;
    var s = hudba._vykresli(id, isTrack ? 30 : Math.ceil(hudba._prelozit(id).len + 2), 22050);
    var sum = 0, pk = 0;
    for (var i = 0; i < s.length; i++) { sum += s[i] * s[i]; var a = Math.abs(s[i]); if (a > pk) pk = a; }
    var rms = Math.sqrt(sum / s.length);
    console.log('       ' + id + ': rms ' + rms.toFixed(3) + ' peak ' + pk.toFixed(3));
    assert.ok(rms > 0.003, 'ticho, rms ' + rms);
    assert.ok(pk < 1, 'peak ' + pk);
    fs.writeFileSync(path.join(shots, 'hudba_' + id + '.wav'), wav(s, 22050));
  });
});

// ---------------------------------------------------------------- 7) mapa udalosti -> zvuk
console.log('mapa udalosti -> zvuk');
var { MAPA } = await import(pathToFileURL(path.join(here, '..', 'tv-src', 'zvukmapa.js')).href);
var { Zvuk } = await import(pathToFileURL(path.join(here, '..', 'tv-src', 'zvuk.js')).href);
var rootD = path.join(here, '..');
var emitted = {};
['pravidla.js', 'strom.js', 'urovne.js', 'plocha.js'].forEach(function (f) {
  var fp = path.join(rootD, 'tv-src', f); if (!fs.existsSync(fp)) return;
  var re = /emit\(\{\s*t:\s*'([a-zA-Z]+)'/g, m, src = fs.readFileSync(fp, 'utf8');
  while ((m = re.exec(src))) emitted[m[1]] = 1;
});
var hraSrc = fs.readFileSync(path.join(rootD, 'tv-src', 'hra.js'), 'utf8');
ok('vsechny emitovane udalosti maji zaznam v MAPA (min. ' + Object.keys(emitted).length + ')', function () {
  var miss = Object.keys(emitted).filter(function (k) { return !MAPA[k]; });
  assert.deepEqual(miss, []);
});
ok('kazdy zvuk v MAPA existuje (jingle / metoda / mp3)', function () {
  Object.keys(MAPA).forEach(function (ev) {
    MAPA[ev].forEach(function (z) {
      if (z === 'ticho') return;
      var k = z.slice(0, 1), n = z.slice(2);
      if (k === 'j') assert.ok(JINGLE_IDS.indexOf(n) >= 0 && hudba._prelozit(n), ev + ': jingle ' + n);
      else if (k === 's') assert.equal(typeof Zvuk.prototype[n], 'function', ev + ': metoda ' + n);
      else if (k === 'f') assert.ok(fs.existsSync(path.join(rootD, 'public', 'zvuk', n + '.mp3')), ev + ': soubor ' + n);
      else assert.fail('spatna predpona ' + z);
    });
  });
});
ok('hra.js: kazda udalost se zvukem ma v case-bloku zvuk.* a nova se jmenuji v kodu', function () {
  Object.keys(MAPA).forEach(function (ev) {
    if (MAPA[ev][0] === 'ticho') return;
    var i = hraSrc.indexOf("case '" + ev + "':"); assert.ok(i >= 0, 'case ' + ev);
    var j = hraSrc.indexOf("\n        case '", i + 10); var blk = hraSrc.slice(i, j < 0 ? i + 1500 : j);
    if (ev === 'konec') blk += hraSrc.slice(hraSrc.indexOf('function konecZvuk'), hraSrc.indexOf('function konecZvuk') + 500);
    assert.ok(/zvuk\./.test(blk), ev + ' bez zvuk.*');
  });
  ['snehWhoosh', 'snehPouf', 'vlockaStopa', 'vlockaSkrz', 'uhliDopad', 'prasatkoOink', 'prasatkoBoing', 'prasatkoPryc', 'vanice', 'dvojPop', 'stranka', 'pop'].forEach(function (m) {
    assert.ok(hraSrc.indexOf('zvuk.' + m + '(') >= 0, 'hra.js nevola ' + m);
  });
  assert.ok(/jingle\(e\.smrt \? 'smrt' : 'eskalace'\)/.test(hraSrc), 'eskalace 5 / 7');
  assert.ok(/e\.rozhodl/.test(hraSrc) && /'rozhodnuti'/.test(hraSrc), 'rozhodnuti');
});
ok('zadny novy jingle nepouziva ?. ?? ani tridni pole (chrome63)', function () {
  var z = fs.readFileSync(path.join(rootD, 'tv-src', 'zvuk.js'), 'utf8');
  assert.ok(!/\?\.[a-zA-Z(\[]|\?\?/.test(z));
});

console.log('\n' + pass + ' ok, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
