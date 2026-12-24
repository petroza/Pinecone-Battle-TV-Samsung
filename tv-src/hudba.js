/*
 * hudba.js - hudba a jingly pro vanocni hru, cele v kodu (WebAudio, zadne soubory).
 *
 * ES modul pro esbuild (target chrome63): zadne ?. ?? , zadna pole tridy, zadny AudioWorklet,
 * zadne cancelAndHoldAtTime. Polyfonie <= 10 hlasu. Na TV se hraji predem vykreslene soubory
 * public/hudba/*.ogg (viz sekce „predrenderovane soubory“), synteza je zaloha.
 *
 * Melodie: vsechno vlastni, puvodni herni skladby (zadne citovane koledy). Zimni nalada jen
 * barvou nastroju (rolnicky, zvonkohra, celesta, pizzicato). Kazda skladba ma vlastni 4taktovy "hook".
 * Zapis not: "C4:1 E4:.5 R:1 C4+E4+G4:2"  (nota:delka v dobach, R = pomlka, + = akord).
 */

// ------------------------------------------------------------------ konstanty
var MASTER = 0.22;      // vychozi master gain
var LOOKAHEAD = 0.5;    // s – s rezervou: na TV trvá snímek občas přes 0,1 s a noty by propadly
var TICK_MS = 60;
var MAXV = 10;          // max soucasnych hlasu
var XFADE = 0.8;        // s, prolinacka
var DUCK = 0.4;         // hudba pri jingle = 40 % (utlum o 60 %)

// ------------------------------------------------------------------ zapis not
var NOTE_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function noteMidi(name) {
  var m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error('spatna nota: ' + name);
  return (parseInt(m[3], 10) + 1) * 12 + NOTE_PC[m[1].toUpperCase()] +
    (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

// "C4:1 E4+G4:2 R:1 | ..." -> { ev:[{t,d,m:[...]}], total }
function parseSeq(str) {
  var toks = String(str).replace(/\|/g, ' ').split(/\s+/);
  var t = 0, ev = [];
  for (var i = 0; i < toks.length; i++) {
    var tok = toks[i];
    if (!tok) continue;
    var p = tok.split(':');
    var d = p.length > 1 ? parseFloat(p[1]) : 1;
    if (!(d > 0)) throw new Error('spatna delka: ' + tok);
    if (p[0] === 'R' || p[0] === '-') {
      ev.push({ t: t, d: d, m: [] });
    } else {
      var ns = p[0].split('+'), ms = [];
      for (var k = 0; k < ns.length; k++) ms.push(noteMidi(ns[k]));
      ev.push({ t: t, d: d, m: ms });
    }
    t += d;
  }
  return { ev: ev, total: t };
}

var CH_IV = { '': [0, 4, 7], 'm': [0, 3, 7], '7': [0, 4, 7, 10] };

function parseChord(s) {
  var m = /^([A-G])([#b]?)(m|7)?$/.exec(s);
  if (!m) throw new Error('spatny akord: ' + s);
  return {
    pc: (NOTE_PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12,
    iv: CH_IV[m[3] || '']
  };
}

// "C Am F|G" -> pole taktu, kazdy takt = pole akordu (deleni '|')
function parseChords(str) {
  var toks = String(str).split(/\s+/), out = [];
  for (var i = 0; i < toks.length; i++) {
    if (!toks[i]) continue;
    var parts = toks[i].split('|'), cs = [];
    for (var k = 0; k < parts.length; k++) cs.push(parseChord(parts[k]));
    out.push(cs);
  }
  return out;
}

var SCALES = {
  maj: [0, 2, 4, 5, 7, 9, 11],
  min: [0, 2, 3, 5, 7, 8, 10]
};

function diaShift(m, n, tonicPc, scale) {
  if (!n) return m;
  var rel = m - tonicPc;
  var oct = Math.floor(rel / 12);
  var pc = rel - oct * 12;
  var idx = 0;
  for (var i = 0; i < 7; i++) if (scale[i] <= pc) idx = i;
  var extra = pc - scale[idx];
  var tot = oct * 7 + idx + n;
  var o2 = Math.floor(tot / 7);
  return tonicPc + o2 * 12 + scale[tot - o2 * 7] + extra;
}

// ------------------------------------------------------------------ pisne (data)
var KEYPC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Vypln = "odpoved" (celesta / zvonkohra) v mezerach melodie: objekt {takt: 'noty'}
function fills(o) {
  var a = [];
  for (var b = 1; b <= 16; b++) a.push(o[b] || 'R:4');
  return a.join(' | ');
}

// Vsechno puvodni. 16 taktu, 4/4. Takty 1-4 = hook, 5-8 odpoved, 9-12 hook znovu, 13-16 vrchol.
var TUNES = {
  // "Rolnicky na startu" (lobby), F dur - vesely, chytlavy
  lobby: {
    key: 'F', mode: 'maj', bpb: 4, bars: 16,
    mel: [
      'F4:.5 A4:.5 C5:1 A4:.5 C5:.5 D5:1', 'C5:1.5 Bb4:.5 A4:2',
      'G4:.5 Bb4:.5 D5:1 Bb4:.5 D5:.5 E5:1', 'D5:1.5 C5:.5 R:2',
      'A4:.5 C5:.5 F5:1 C5:.5 F5:.5 G5:1', 'F5:1.5 E5:.5 D5:2',
      'C5:.5 D5:.5 E5:1 D5:.5 C5:.5 Bb4:1', 'A4:1.5 G4:.5 R:2',
      'F4:.5 A4:.5 C5:1 A4:.5 C5:.5 D5:1', 'C5:1.5 Bb4:.5 A4:2',
      'G4:.5 Bb4:.5 D5:1 Bb4:.5 D5:.5 E5:1', 'D5:1 C5:1 Bb4:1 A4:1',
      'Bb4:.5 D5:.5 F5:1 D5:.5 F5:.5 G5:1', 'A5:1.5 G5:.5 F5:2',
      'G5:.5 F5:.5 E5:.5 D5:.5 C5:1 E5:1', 'F5:1.5 C5:.5 F5:2'
    ].join(' | '),
    ch: 'F F Gm|C7 F  F Dm C7 C7  F F Gm|C7 Bb|C7  Bb F C7 F',
    fil: fills({ 4: 'R:2 C6:.5 A5:.5 F5:.5 A5:.5', 8: 'R:2 G5:.5 A5:.5 Bb5:.5 C6:.5' })
  },
  // "Skoc a seber" (den), G dur - poskakujici, 8inove skoky
  den: {
    key: 'G', mode: 'maj', bpb: 4, bars: 16,
    mel: [
      'G4:.5 B4:.5 D5:.5 G5:1 D5:.5 B4:1', 'C5:.5 E5:.5 G5:1 E5:.5 C5:.5 R:1',
      'A4:.5 C5:.5 E5:.5 A5:1 E5:.5 C5:1', 'B4:1 A4:.5 G4:.5 R:2',
      'E5:.5 E5:.5 E5:1 D5:.5 E5:.5 G5:1', 'D5:.5 D5:.5 D5:1 C5:.5 D5:.5 F#5:1',
      'B4:.5 B4:.5 D5:1 G5:1 F#5:1', 'E5:2 D5:.5 B4:.5 R:1',
      'G4:.5 B4:.5 D5:.5 G5:1 D5:.5 B4:1', 'C5:.5 E5:.5 G5:1 E5:.5 C5:.5 R:1',
      'A4:.5 C5:.5 E5:.5 A5:1 E5:.5 C5:1', 'B4:1 D5:1 R:2',
      'C5:.5 E5:.5 G5:1 C6:1 B5:.5 A5:.5', 'B5:.5 A5:.5 G5:1 D5:1 G5:1',
      'A5:.5 G5:.5 F#5:.5 E5:.5 D5:1 F#5:1', 'G5:2 R:.5 D5:.5 G5:1'
    ].join(' | '),
    ch: 'G C Am D7  C D G Em|D7  G C Am D7  C G D G',
    fil: fills({ 4: 'R:2 D6:.5 B5:.5 G5:.5 D5:.5', 8: 'R:3 F#5:.5 A5:.5', 12: 'R:2 G5:.5 A5:.5 B5:.5 D6:.5' })
  },
  // "Prikradeni po ledu" (led), e moll - pokradmu, staccato
  led: {
    key: 'E', mode: 'min', bpb: 4, bars: 16,
    mel: [
      'E4:.5 G4:.5 B4:.5 G4:.5 E4:.5 G4:.5 R:1', 'F#4:.5 A4:.5 C5:.5 A4:.5 F#4:.5 A4:.5 R:1',
      'G4:.5 B4:.5 D5:.5 B4:.5 G4:.5 B4:.5 D5:1', 'C5:.5 B4:.5 A4:.5 G4:.5 F#4:1 R:1',
      'E5:.5 R:.5 E5:.5 R:.5 D5:.5 E5:.5 G5:1', 'F#5:.5 R:.5 F#5:.5 R:.5 E5:.5 F#5:.5 A5:1',
      'G5:.5 F#5:.5 E5:.5 D5:.5 C5:.5 D5:.5 E5:1', 'B4:1.5 R:.5 B4:.5 C5:.5 D#5:1',
      'E4:.5 G4:.5 B4:.5 G4:.5 E4:.5 G4:.5 R:1', 'F#4:.5 A4:.5 C5:.5 A4:.5 F#4:.5 A4:.5 R:1',
      'G4:.5 B4:.5 D5:.5 B4:.5 G4:.5 B4:.5 D5:1', 'C5:.5 B4:.5 C5:.5 D5:.5 E5:1 R:1',
      'A4:.5 C5:.5 E5:.5 A5:1 G5:.5 E5:.5 C5:.5', 'B4:.5 D5:.5 F#5:.5 B5:1 A5:.5 F#5:.5 D5:.5',
      'G5:.5 F#5:.5 E5:.5 D5:.5 C5:.5 B4:.5 A4:.5 G4:.5', 'E4:.5 E4:.5 R:.5 E5:1 R:.5 E4:1'
    ].join(' | '),
    ch: 'Em Am|B7 G B7  Em D C B7  Em Am|B7 G Am  Am B7 C|B7 Em',
    fil: fills({ 4: 'R:3 B4:.5 E5:.5', 12: 'R:3 A4:.5 B4:.5' })
  },
  // "Hrejiva svetylka" (vecer), D dur - houpavy swing (tecka + sestnactina)
  vecer: {
    key: 'D', mode: 'maj', bpb: 4, bars: 16,
    mel: [
      'F#4:.75 A4:.25 D5:1 A4:.75 F#4:.25 A4:1', 'G4:.75 B4:.25 E5:1 D5:.75 B4:.25 G4:1',
      'A4:.75 C#5:.25 E5:1 C#5:.75 A4:.25 C#5:1', 'D5:2 R:2',
      'B4:.75 D5:.25 F#5:1 D5:.75 B4:.25 D5:1', 'E5:.75 D5:.25 C#5:1 B4:.75 A4:.25 B4:1',
      'C#5:.75 E5:.25 A5:1 E5:.75 C#5:.25 E5:1', 'D5:1.5 C#5:.5 B4:1 A4:1',
      'F#4:.75 A4:.25 D5:1 A4:.75 F#4:.25 A4:1', 'G4:.75 B4:.25 E5:1 D5:.75 B4:.25 G4:1',
      'A4:.75 C#5:.25 E5:1 C#5:.75 A4:.25 C#5:1', 'D5:1 E5:1 F#5:2',
      'G5:1.5 F#5:.5 E5:1 D5:1', 'E5:.75 F#5:.25 G5:1 F#5:.75 E5:.25 D5:1',
      'C#5:.75 D5:.25 E5:1 A4:.75 C#5:.25 E5:1', 'D5:3 R:1'
    ].join(' | '),
    ch: 'D G A A|D  Bm Em|A A A7  D G A A|D  G Em A D',
    fil: fills({ 4: 'R:2 A5:.75 F#5:.25 D5:1', 16: 'R:3 A4:.75 C#5:.25' })
  },
  // "Hlidka na valu" (pevnost), C dur - hravy pochod
  pev: {
    key: 'C', mode: 'maj', bpb: 4, bars: 16,
    mel: [
      'C5:.75 C5:.25 E5:.5 G5:.5 C6:1 R:1', 'B5:.75 B5:.25 G5:.5 D5:.5 G5:2',
      'A5:.75 A5:.25 F5:.5 C5:.5 F5:1 A5:1', 'G5:1.5 E5:.5 R:2',
      'C5:.75 C5:.25 E5:.5 G5:.5 C6:1 E6:1', 'D6:.75 D6:.25 B5:.5 G5:.5 D6:1 B5:1',
      'C6:.5 A5:.5 F5:.5 A5:.5 C6:1 A5:1', 'G5:.5 A5:.5 B5:.5 D6:.5 C6:2',
      'C5:.75 C5:.25 E5:.5 G5:.5 C6:1 R:1', 'B5:.75 B5:.25 G5:.5 D5:.5 G5:2',
      'A5:.75 A5:.25 F5:.5 C5:.5 F5:1 A5:1', 'G5:1 B5:1 D6:2',
      'E6:.75 E6:.25 E6:.5 D6:.5 C6:1 R:1', 'D6:.75 D6:.25 D6:.5 C6:.5 B5:1 R:1',
      'C6:.5 E6:.5 G6:.5 E6:.5 F6:.5 D6:.5 B5:.5 G5:.5', 'C6:1 G5:.5 E5:.5 C5:1 R:1'
    ].join(' | '),
    ch: 'C G F G  C G F G|C  C G F G  C G C|G C',
    fil: fills({ 4: 'R:2 C6:.5 E6:.5 G6:.5 E6:.5', 13: 'R:3 G5:.5 E5:.5', 14: 'R:3 D5:.5 G5:.5' })
  },
  // "Sny pod snehem" (noc), a moll - snivy, ale v pohybu
  noc: {
    key: 'A', mode: 'min', bpb: 4, bars: 16,
    mel: [
      'E5:1 A5:.5 G5:.5 E5:1 C5:1', 'D5:1 F5:.5 E5:.5 D5:1 A4:1',
      'C5:1 E5:.5 D5:.5 C5:1 G4:1', 'B4:2 R:2',
      'E5:1 A5:.5 G5:.5 E5:1 C6:1', 'D6:1 C6:.5 B5:.5 A5:1 F5:1',
      'E5:1.5 G5:.5 B5:1 G#5:1', 'A5:3 R:1',
      'E5:1 A5:.5 G5:.5 E5:1 C5:1', 'D5:1 F5:.5 E5:.5 D5:1 A4:1',
      'C5:1 E5:.5 D5:.5 C5:1 G4:1', 'B4:1 G#4:1 E4:2',
      'C5:1 E5:1 G5:1 C6:1', 'B5:1 G5:1 D5:1 G5:1',
      'A5:1 F5:1 D5:1 F5:1', 'E5:1 G#4:1 B4:1 E5:1'
    ].join(' | '),
    ch: 'Am Dm C E7  Am F E7 Am  Am Dm C E7  C G Dm E7',
    fil: fills({ 4: 'R:2 E6:.5 D6:.5 B5:.5 G#5:.5', 8: 'R:3 E5:.5 A4:.5' })
  },
  // "Hvezdny vrchol" (stromecek), A dur - slavnostni finale
  str: {
    key: 'A', mode: 'maj', bpb: 4, bars: 16,
    mel: [
      'E5:.5 A5:.5 E5:.5 A5:.5 C#6:1 R:1', 'D6:.5 B5:.5 G#5:.5 B5:.5 E6:2',
      'C#6:.5 E6:.5 C#6:.5 A5:.5 F#5:1 A5:1', 'B5:1.5 A5:.5 G#5:1 R:1',
      'A5:.75 A5:.25 A5:.5 B5:.5 C#6:1 E6:1', 'D6:.75 D6:.25 D6:.5 E6:.5 F#6:1 E6:1',
      'E6:1 C#6:1 B5:1 G#5:1', 'A5:2 R:1 E5:.5 G#5:.5',
      'E5:.5 A5:.5 E5:.5 A5:.5 C#6:1 R:1', 'D6:.5 B5:.5 G#5:.5 B5:.5 E6:2',
      'C#6:.5 E6:.5 C#6:.5 A5:.5 F#5:1 A5:1', 'B5:1.5 A5:.5 B5:1 C#6:1',
      'F#6:1.5 E6:.5 C#6:1 A5:1', 'B5:.5 C#6:.5 D6:.5 E6:.5 F#6:1 D6:1',
      'E6:.75 D6:.25 C#6:.5 B5:.5 A5:1 C#6:1', 'A5:1.5 E5:.5 A5:2'
    ].join(' | '),
    ch: 'A E F#m D|E7  A D A|E A  A E F#m D|E7  D|A E7 A E|A',
    fil: fills({ 1: 'R:3 E6:.5 C#6:.5', 4: 'R:3 C#6:.5 E6:.5' })
  }
};

// ------------------------------------------------------------------ nastroje (spec)
// k: 'p' = trzeny (exp. dosvit d), 's' = drzeny (attack a, release r); par: [pomer, amplituda, cent]
var SPEC = {
  box:   { k: 'p', w: 'sine', par: [[1, 1], [3, 0.2], [4, 0.1]], a: 0.004, d: 1.2, g: 0.5 },
  cel:   { k: 'p', w: 'sine', par: [[1, 1], [2, 0.28], [5, 0.07]], a: 0.003, d: 1.0, g: 0.5 },
  glock: { k: 'p', w: 'sine', par: [[1, 1], [2.76, 0.3], [5.4, 0.08]], a: 0.002, d: 0.9, g: 0.35 },
  xylo:  { k: 'p', w: 'sine', par: [[1, 1], [3.9, 0.28]], a: 0.002, d: 0.26, g: 0.6 },
  boxk:  { k: 'p', w: 'sine', par: [[1, 1], [3, 0.2], [4, 0.1]], a: 0.004, d: 0.55, g: 0.5 },
  glockk:{ k: 'p', w: 'sine', par: [[1, 1], [2.76, 0.3], [5.4, 0.08]], a: 0.002, d: 0.45, g: 0.35 },
  pizz:  { k: 'p', w: 'triangle', par: [[1, 1]], a: 0.003, d: 0.12, g: 0.55 },
  wood:  { k: 'p', w: 'sine', par: [[1, 1], [2.4, 0.4]], a: 0.001, d: 0.07, g: 0.5 },
  pad:   { k: 's', w: 'triangle', par: [[1, 0.5, -7], [1, 0.5, 7]], a: 0.4, r: 0.25, g: 0.3 },
  flute: { k: 's', w: 'sine', par: [[1, 1], [2, 0.1], [3, 0.04]], a: 0.05, r: 0.12, g: 0.45, vib: 6 },
  tuba:  { k: 's', w: 'triangle', par: [[1, 1], [2, 0.12]], a: 0.015, r: 0.12, g: 0.6 },
  bass:  { k: 's', w: 'triangle', par: [[1, 1], [2, 0.3]], a: 0.005, r: 0.06, g: 0.62 },
  chip:  { k: 's', w: 'square', par: [[1, 0.5]], a: 0.006, r: 0.05, g: 0.34, lp: 3000 },
  wah:   { k: 's', w: 'sawtooth', par: [[1, 1]], a: 0.03, r: 0.15, g: 0.3, flt: true },
  bells: { n: 'noise', g: 0.3 },
  kick:  { n: 'kick', g: 0.7 },
  snare: { n: 'snare', g: 0.5 },
  hat:   { n: 'hat', g: 0.22 },
  crash: { n: 'crash', g: 0.3 },
  timp:  { n: 'timp', g: 0.7 }
};

// ------------------------------------------------------------------ prekladac (data -> udalosti)
var PRIO = { m: 2, n: 2, b: 1, a: 1, o: 1, pad: 1, p: 0 };

function chordAt(chs, bar, beat, bpb) {
  var parts = chs[bar];
  var i = Math.floor(beat / (bpb / parts.length) + 1e-9);
  return parts[Math.min(i, parts.length - 1)];
}

function rootIn(pc, lo) {
  return lo + (((pc - lo) % 12) + 12) % 12;
}

function compileLayer(L, tune, chs, from, to, tr) {
  var bpb = tune.bpb, out = [], v = L.v == null ? 0.6 : L.v;
  var k = L.k, prio = PRIO[k], i, b, j;
  var scale = SCALES[tune.mode || 'maj'];
  var tonic = KEYPC[tune.key || 'C'];
  var t0 = from * bpb, t1 = to * bpb;
  var push = function (t, d, m) { out.push({ t: t, d: d, m: m, i: L.i, v: v, p: prio }); };
  var chTr = function (c) { return { pc: (c.pc + tr) % 12, iv: c.iv }; };

  if (k === 'm' || k === 'n') {
    var src = parseSeq(L.s || (L.f ? tune.fil : tune.mel));
    if (L.f || !L.s || L.full) {
      if (Math.abs(src.total - tune.bars * bpb) > 1e-9) {
        throw new Error('delka vrstvy ' + L.i + ' neodpovida taktum (' + src.total + ')');
      }
    }
    var sh = L.sh || 0, st = L.st || 1;
    for (i = 0; i < src.ev.length; i++) {
      var e = src.ev[i];
      if (!e.m.length) continue;
      if (e.t < t0 - 1e-9 || e.t >= t1 - 1e-9) continue;
      for (j = 0; j < e.m.length; j++) {
        var m = diaShift(e.m[j], L.dia || 0, tonic, scale) + tr + sh;
        var d = Math.min(e.d, t1 - e.t) * st;
        push(e.t - t0, d, m);
      }
    }
    return out;
  }
  for (b = from; b < to; b++) {
    var bt = (b - from) * bpb, c, ts, s;
    if (k === 'b') {
      var pat = L.pat || 'rf', at, ofs = null, dd;
      if (pat === 'drive') { at = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]; ofs = [0, 12, 0, 12, 0, 12, 0, 7]; dd = 0.4; }
      else if (pat === 'sync') { at = [0, 0.5, 1.5, 2, 2.5, 3.5]; ofs = [0, 12, 0, 7, 12, 7]; dd = 0.4; }
      else if (pat === 'walk') { at = [0, 1, 2, 3]; ofs = 'walk'; dd = 0.9; }
      else {
        at = pat === 'march' ? [0, 1, 2, 3] : pat === 'rf' && bpb === 4 ? [0, 2] : [0];
        if (bpb === 3 && pat === 'march') at = [0, 1, 2];
        dd = pat === 'long' ? bpb - 0.1 : pat === 'march' ? 0.8 : pat === 'waltz' ? 2.5 : 1.8;
      }
      for (j = 0; j < at.length; j++) {
        c = chTr(chordAt(chs, b, at[j], bpb));
        var root = rootIn(c.pc, 36);
        var note;
        if (ofs === 'walk') note = root + [0, c.iv[1], c.iv[2], c.iv[1]][j];
        else if (ofs) note = root + ofs[j];
        else {
          var fifth = (pat === 'march' && at[j] % 2 === 1) || (pat === 'rf' && at[j] === 2);
          note = fifth ? root + 7 : root;
        }
        push(bt + at[j], dd, note);
      }
    } else if (k === 'a') {
      var step = L.step || 0.5, seq = L.seq || [0, 1, 2, 1], lo = L.lo || 55, n = 0;
      for (s = 0; s < bpb - 1e-9; s += step) {
        c = chTr(chordAt(chs, b, s, bpb));
        var r0 = rootIn(c.pc, lo);
        var idx = seq[n % seq.length] % c.iv.length;
        push(bt + s, step * 0.9, r0 + c.iv[idx]);
        n++;
      }
    } else if (k === 'o') {
      var ats = L.at || (L.e ? [0.5, 1.5, 2.5, 3.5].slice(0, bpb) : bpb === 3 ? [1, 2] : [1, 3]);
      for (j = 0; j < ats.length; j++) {
        c = chTr(chordAt(chs, b, ats[j], bpb));
        var r1 = rootIn(c.pc, L.lo || 55);
        var tones = [r1, r1 + c.iv[1], r1 + c.iv[2]];
        ts = (L.n || 3) >= 3 ? tones : tones.slice(1, 3);
        for (s = 0; s < ts.length; s++) push(bt + ats[j], 0.25, ts[s]);
      }
    } else if (k === 'pad') {
      var parts = chs[b], plen = bpb / parts.length;
      for (j = 0; j < parts.length; j++) {
        c = chTr(parts[j]);
        var r2 = rootIn(c.pc, L.lo || 48);
        var tt = L.n === 2 ? [r2, r2 + c.iv[2]] : [r2, r2 + c.iv[1], r2 + c.iv[2]];
        for (s = 0; s < tt.length; s++) push(bt + j * plen, plen - 0.5, tt[s]);
      }
    } else if (k === 'p') {
      var pp = String(L.pat).replace(/\s+/g, '');
      var pm = L.m || (L.i === 'timp' ? 45 : 84);
      var pst = L.g || 0.5, pn = Math.round(bpb / pst);
      for (j = 0; j < pn; j++) {
        var ch = pp.charAt(j % pp.length);
        if (ch === '.') continue;
        var vv = ch === 'X' ? 1.3 : ch === 'o' ? 0.6 : 1;
        out.push({ t: bt + j * pst, d: 0.25, m: pm, i: L.i, v: v * vv, p: L.i === 'kick' || L.i === 'snare' ? 1 : 0 });
      }
    } else {
      throw new Error('neznamy druh vrstvy: ' + k);
    }
  }
  return out;
}

function mk(k, i, v, o) {
  var r = { k: k, i: i, v: v }, p;
  if (o) for (p in o) r[p] = o[p];
  return r;
}
function M(i, v, o) { return mk('m', i, v, o); }       // melodie (z pisne)
function N(i, v, s, o) { o = o || {}; o.s = s; return mk('n', i, v, o); } // vlastni noty
function B(i, v, pat, o) { o = o || {}; o.pat = pat; return mk('b', i, v, o); }
function A(i, v, o) { return mk('a', i, v, o); }
function O(i, v, o) { return mk('o', i, v, o); }
function PAD(v, o) { return mk('pad', 'pad', v, o); }
function F(i, v, o) { o = o || {}; o.f = true; return mk('n', i, v, o); } // vypln (hlas "odpovedi") z tune.fil
function P(i, v, pat, o) { o = o || {}; o.pat = pat; return mk('p', i, v, o); }

function compileTrack(id, spec) {
  var beat = 0, evs = [], secs = [], si, li, ei;
  for (si = 0; si < spec.sec.length; si++) {
    var s = spec.sec[si], tune = TUNES[s.t];
    if (!tune) throw new Error('neznama pisen ' + s.t);
    var from = s.from || 0, to = s.to || tune.bars, tr = s.tr || 0;
    var chs = parseChords(tune.ch);
    if (chs.length !== tune.bars) throw new Error('akordy: ' + s.t + ' ma ' + chs.length + ' taktu');
    var bars = to - from, beats = bars * tune.bpb;
    for (li = 0; li < s.L.length; li++) {
      var le = compileLayer(s.L[li], tune, chs, from, to, tr);
      for (ei = 0; ei < le.length; ei++) { le[ei].t += beat; le[ei].k = s.L[li].k; evs.push(le[ei]); }
    }
    secs.push({ t: beat, beats: beats, bars: bars, bpb: tune.bpb, tune: s.t });
    beat += beats;
  }
  for (ei = 0; ei < evs.length; ei++) evs[ei].o = ei;
  evs.sort(function (a, b) { return a.t - b.t || a.o - b.o; });
  var spb = 60 / spec.bpm, out = [];
  for (ei = 0; ei < evs.length; ei++) {
    var e = evs[ei];
    out.push({ t: e.t * spb, d: e.d * spb, m: e.m, i: e.i, v: e.v, p: e.p, k: e.k });
  }
  return { id: id, loop: true, bpm: spec.bpm, beats: beat, len: beat * spb, ev: out, secs: secs };
}

function compileJingle(id, spec) {
  var tune = { bpb: 4, bars: 1e9, key: 'C', mode: 'maj' };
  var evs = [], li, ei, end = 0, spb = 60 / spec.bpm;
  for (li = 0; li < spec.L.length; li++) {
    var le = compileLayer(spec.L[li], tune, null, 0, 1e9, 0);
    var tot = parseSeq(spec.L[li].s).total;
    if (tot > end) end = tot;
    for (ei = 0; ei < le.length; ei++) { le[ei].j = true; evs.push(le[ei]); }
  }
  evs.sort(function (a, b) { return a.t - b.t; });
  var out = [];
  for (ei = 0; ei < evs.length; ei++) {
    var e = evs[ei];
    out.push({ t: e.t * spb, d: e.d * spb, m: e.m, i: e.i, v: e.v, p: 3, k: e.k, j: true });
  }
  return { id: id, loop: false, bpm: spec.bpm, beats: end, len: end * spb, ev: out, secs: [] };
}

// ------------------------------------------------------------------ skladby (aranze)
// zpusob: sekce 1 = zaklad, sekce 2 = plnejsi (odpovedi, ozvena), sekce 3 = o tonu vys (tr: 2)
var TRACKS = {
  // Rolnicky na startu: vesele, chytlave
  lobby: { bpm: 112, sec: [
    { t: 'lobby', L: [
      M('chip', 0.45, { st: 0.7 }), M('box', 0.5, { sh: 12 }), B('bass', 0.55, 'walk'),
      P('kick', 0.6, 'x...x...'), P('wood', 0.35, '..x...x.'), P('bells', 0.3, 'oXoXoXoX')
    ] },
    { t: 'lobby', L: [
      M('chip', 0.45, { st: 0.7 }), M('box', 0.5, { sh: 12 }), F('glock', 0.4), B('bass', 0.55, 'walk'),
      O('pizz', 0.3, { e: true, n: 2, lo: 60 }), P('kick', 0.6, 'x...x...'), P('snare', 0.4, '..x...x.'),
      P('bells', 0.3, 'oXoXoXoX')
    ] },
    { t: 'lobby', tr: 2, L: [
      M('chip', 0.45, { st: 0.7 }), M('box', 0.5, { sh: 12 }), F('glock', 0.45), B('bass', 0.55, 'drive'),
      O('pizz', 0.3, { e: true, n: 2, lo: 60 }), P('kick', 0.65, 'x...x...'), P('snare', 0.45, '..x...x.'),
      P('hat', 0.4, 'xoxoxoxo')
    ] }
  ] },

  // Skoc a seber: poskakujici, hnaci basa
  den: { bpm: 126, sec: [
    { t: 'den', L: [
      M('chip', 0.5, { st: 0.6 }), B('bass', 0.6, 'drive'), P('kick', 0.7, 'x...x...'),
      P('snare', 0.5, '..x...x.'), P('bells', 0.3, 'oXoXoXoX')
    ] },
    { t: 'den', L: [
      M('chip', 0.5, { st: 0.6 }), M('box', 0.4, { sh: 12, st: 0.5 }), F('glock', 0.45),
      B('bass', 0.58, 'drive'), O('pizz', 0.3, { e: true, n: 2, lo: 60 }),
      P('kick', 0.7, 'x...x...'), P('snare', 0.5, '..x...x.'), P('hat', 0.35, 'xoxoxoxo')
    ] },
    { t: 'den', tr: 2, L: [
      M('chip', 0.5, { st: 0.6 }), M('box', 0.4, { sh: 12, st: 0.5 }), F('glock', 0.45),
      B('bass', 0.58, 'sync'), O('pizz', 0.3, { e: true, n: 2, lo: 60 }),
      P('kick', 0.7, 'x..xx...'), P('snare', 0.5, '..x...x.'), P('bells', 0.3, 'oXoXoXoX')
    ] }
  ] },

  // Prikradeni po ledu: pokradmu, staccato, nezbedne
  led: { bpm: 132, sec: [
    { t: 'led', L: [
      M('chip', 0.5, { st: 0.5 }), B('bass', 0.6, 'sync'), P('kick', 0.7, 'x...x...'),
      P('snare', 0.45, '..x...x.'), P('hat', 0.3, 'x.x.x.x.')
    ] },
    { t: 'led', L: [
      M('chip', 0.48, { st: 0.5 }), M('cel', 0.35, { sh: 12, st: 0.5 }), F('glock', 0.45),
      B('bass', 0.58, 'sync'), O('xylo', 0.25, { e: true, n: 2, lo: 60 }),
      P('kick', 0.7, 'x...x...'), P('snare', 0.45, '..x...x.'), P('hat', 0.3, 'xoxoxoxo')
    ] },
    { t: 'led', tr: 2, L: [
      M('chip', 0.5, { st: 0.5 }), M('xylo', 0.35, { sh: 12, st: 0.5 }), F('glock', 0.45),
      B('bass', 0.58, 'drive'), O('pizz', 0.28, { e: true, n: 2, lo: 60 }),
      P('kick', 0.7, 'x..xx...'), P('snare', 0.45, '..x...x.'), P('bells', 0.3, 'oXoXoXoX')
    ] }
  ] },

  // Hrejiva svetylka: houpavy swing, jemny beat
  vecer: { bpm: 100, sec: [
    { t: 'vecer', L: [
      M('box', 0.65), M('chip', 0.22, { st: 0.7 }), B('bass', 0.45, 'walk'), PAD(0.2, { n: 2 }),
      P('kick', 0.4, 'x...x...'), P('wood', 0.3, '..x...x.'), P('bells', 0.22, 'o.o.o.o.')
    ] },
    { t: 'vecer', L: [
      M('flute', 0.4), M('cel', 0.4, { sh: 12 }), F('glock', 0.4), B('bass', 0.45, 'walk'),
      P('kick', 0.45, 'x...x...'), P('snare', 0.3, '..x...x.'), P('hat', 0.22, 'xoxoxoxo')
    ] }
  ] },

  // Hlidka na valu: hravy pochod
  pevnost: { bpm: 120, sec: [
    { t: 'pev', L: [
      M('chip', 0.5, { st: 0.7 }), B('bass', 0.6, 'march'), P('kick', 0.7, 'x...x...'),
      P('snare', 0.5, '..x...x.'), P('wood', 0.3, 'x.x.x.x.')
    ] },
    { t: 'pev', L: [
      M('chip', 0.5, { st: 0.7 }), M('glock', 0.4, { sh: 12, st: 0.6 }), F('glock', 0.4),
      B('bass', 0.6, 'march'), O('pizz', 0.3, { e: true, n: 2, lo: 60 }),
      P('kick', 0.7, 'x...x...'), P('snare', 0.5, '..x...x.'), P('hat', 0.3, 'xoxoxoxo')
    ] },
    { t: 'pev', tr: 2, L: [
      M('chip', 0.5, { st: 0.7 }), M('flute', 0.35), F('glock', 0.4),
      B('bass', 0.6, 'march'), O('pizz', 0.3, { e: true, n: 2, lo: 60 }),
      P('kick', 0.7, 'x..xx...'), P('snare', 0.5, '..x...x.'), P('timp', 0.3, 'x.......', { m: 48 }),
      P('bells', 0.3, 'oXoXoXoX')
    ] }
  ] },

  // Sny pod snehem: snive, ale s tahem
  noc: { bpm: 96, sec: [
    { t: 'noc', L: [
      M('cel', 0.55), M('chip', 0.18, { st: 0.8 }), PAD(0.2, { n: 2 }), B('bass', 0.45, 'walk'),
      P('kick', 0.4, 'x...x...'), P('wood', 0.28, '..x...x.'), P('bells', 0.2, 'o.o.o.o.')
    ] },
    { t: 'noc', L: [
      M('cel', 0.5), F('glock', 0.4), PAD(0.2, { n: 2 }), B('bass', 0.45, 'walk'),
      A('glock', 0.12, { step: 1, seq: [0, 1, 2, 1], lo: 72 }),
      P('kick', 0.42, 'x...x...'), P('snare', 0.28, '..x...x.'), P('hat', 0.2, 'x.x.x.x.')
    ] }
  ] },

  // Hvezdny vrchol: slavnostni, velke finale
  stromecek: { bpm: 138, sec: [
    { t: 'str', L: [
      M('chip', 0.5, { st: 0.7 }), M('box', 0.4, { sh: 12 }), B('bass', 0.6, 'drive'),
      P('kick', 0.7, 'x...x...'), P('snare', 0.5, '..x...x.'), P('bells', 0.3, 'oXoXoXoX')
    ] },
    { t: 'str', L: [
      M('chip', 0.5, { st: 0.7 }), M('box', 0.4, { sh: 12 }), F('glock', 0.45), PAD(0.15, { n: 2 }),
      B('bass', 0.58, 'drive'), P('kick', 0.7, 'x...x...'), P('snare', 0.5, '..x...x.'),
      P('hat', 0.3, 'xoxoxoxo')
    ] },
    { t: 'str', tr: 2, L: [
      M('chip', 0.5, { st: 0.8 }), M('flute', 0.3), M('glock', 0.4, { sh: 12 }), F('glock', 0.45),
      B('bass', 0.58, 'sync'), O('pizz', 0.28, { e: true, n: 2, lo: 60 }),
      P('kick', 0.72, 'x..xx...'), P('snare', 0.5, '..x...x.')
    ] }
  ] }
};

var JINGLES = {
  vitezstvi: { bpm: 132, L: [
    N('chip', 0.5, 'C5:.25 E5:.25 G5:.25 C6:.25 E6:.25 G6:.25 E6:.25 G6:.25 C7:5'),
    N('glock', 0.5, 'R:2 G6:.25 C7:.25 E7:.25 G7:4.25'),
    N('tuba', 0.55, 'C3:1 G2:1 C3:1 G2:1 C3:3'),
    N('timp', 0.5, 'C2:1 G2:.5 G2:.5 C2:1 R:1 C2:3'),
    N('crash', 0.7, 'R:2 C5:5')
  ] },
  finale: { bpm: 126, L: [
    N('chip', 0.5, 'C5:.5 E5:.5 G5:.5 C6:.5 E6:1 C6:1 | D5:.5 F5:.5 A5:.5 D6:.5 F6:1 D6:1 | E5:.5 G5:.5 B5:.5 E6:.5 G6:1 E6:1 | G5:.5 B5:.5 D6:.5 G6:.5 B6:1 G6:1 | C6+G6:4'),
    N('glock', 0.45, 'R:16 C7+E7:4'),
    N('tuba', 0.6, 'C3:1 C3:1 G2:1 G2:1 | D3:1 D3:1 A2:1 A2:1 | E3:1 E3:1 B2:1 B2:1 | G2:1 G2:1 D3:1 D3:1 | C3:4'),
    N('timp', 0.5, 'C2:1 R:1 C2:1 R:1 D2:1 R:1 D2:1 R:1 E2:1 R:1 E2:1 R:1 G2:1 R:1 G2:1 R:1 C2:4'),
    N('crash', 0.7, 'R:16 C5:4')
  ] },
  uroven: { bpm: 120, L: [
    N('chip', 0.5, 'C5:.2 E5:.2 G5:.2 C6:.2 E6:.2 G6:.2 C7:2'),
    N('glock', 0.4, 'R:1.2 G6:.2 C7:.2 E7:.2 G7:1.4'),
    N('crash', 0.5, 'R:1.2 C5:2')
  ] },
  darek: { bpm: 120, L: [
    N('chip', 0.45, 'G5:.2 C6:.2 E6:.2 G6:.2 C7:.8'),
    N('glock', 0.4, 'R:.8 E7:.2 G7:.2 C8:.4'),
    N('crash', 0.4, 'R:.8 C5:.8')
  ] },
  prohra: { bpm: 100, L: [
    N('wah', 0.6, 'F4:.375 E4:.375 Eb4:.375 D4:.875'),
    N('tuba', 0.4, 'F3:.375 E3:.375 Eb3:.375 D3:.875')
  ] },
  // ---- nove (noc 22. 12.): kratke citace k udalostem; zadna koleda, jen cinkani a bubny
  kouzlo: { bpm: 150, L: [
    N('glock', 0.4, 'E6:.125 G6:.125 B6:.125 E7:.125 G7:.125 B7:.125 C8:.75'),
    N('glockk', 0.3, 'R:.5 E7+B7:1')
  ] },
  prasatko: { bpm: 144, L: [
    N('xylo', 0.45, 'E6:.125 G6:.125 C7:.125 E7:.125 G7:.125 C8:.125 E7:.125 C8:.125 G7:.125 C8:.125'),
    N('glock', 0.4, 'R:1.25 C7+E7+G7:2'),
    N('chip', 0.4, 'R:1.25 G5:.25 C6:.25 E6:.25 G6:1.25'),
    N('tuba', 0.45, 'R:1.25 C3:.5 G2:.5 C3:1.25'),
    N('crash', 0.5, 'R:1.25 C5:2')
  ] },
  eskalace: { bpm: 120, L: [
    N('snare', 0.35, 'C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125'),
    N('timp', 0.55, 'C2:.5 C2:.5 G2:.5 G2:.5 C2:1.5'),
    N('chip', 0.4, 'R:2 G4:.25 C5:.25 E5:.25 G5:1.25'),
    N('tuba', 0.5, 'R:2 C3:.5 C3:.25 G2:1.25'),
    N('crash', 0.5, 'R:2 C5:1.5')
  ] },
  smrt: { bpm: 96, L: [
    N('timp', 0.6, 'C2:.5 R:.5 C2:.5 R:.5 C2:.5 C2:.5 C2:.5 G2:.5 C2:2'),
    N('tuba', 0.5, 'R:2 C3:.5 C3:.5 Eb3:2'),
    N('wah', 0.4, 'R:2 G4:.5 Eb4:.5 C4:2'),
    N('crash', 0.5, 'R:3 C5:2'),
    N('glock', 0.35, 'R:5 G6:.25 E6:.25 C6:.75')
  ] },
  rozhodnuti: { bpm: 120, L: [
    N('snare', 0.35, 'C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125 C5:.125'),
    N('timp', 0.5, 'G2:.5 G2:.5 G2:.5 G2:.25 G2:.25')
  ] },
  jezisek: { bpm: 100, L: [
    N('glock', 0.4, 'C7:.25 G7:.25 E7:.25 B7:.25 D7:.25 A7:.25 C8:1.5'),
    N('cel', 0.3, 'R:.5 G6+B6:.5 E6+G6+C7:1.5')
  ] }
};

var LEVEL_TRACK = ['lobby', 'den', 'den', 'den', 'led', 'led', 'led', 'vecer', 'pevnost', 'noc', 'stromecek'];

// kompilace s cache
var cache = {};
function getTrack(id) {
  if (!Object.prototype.hasOwnProperty.call(TRACKS, id)) return null;
  if (!cache['t:' + id]) cache['t:' + id] = compileTrack(id, TRACKS[id]);
  return cache['t:' + id];
}
function getJingle(id) {
  if (!Object.prototype.hasOwnProperty.call(JINGLES, id)) return null;
  if (!cache['j:' + id]) cache['j:' + id] = compileJingle(id, JINGLES[id]);
  return cache['j:' + id];
}
function getAny(id) { return getTrack(id) || getJingle(id); }

// okno, po ktere hlas pocitame jako "zivy" (shodne pro engine i test)
function voiceWin(ev) {
  var sp = SPEC[ev.i];
  if (!sp) return 0.1;
  if (sp.n === 'noise') return 0.15;
  if (sp.n === 'kick') return 0.2;
  if (sp.n === 'timp') return 0.4;
  if (sp.n === 'snare') return 0.2;
  if (sp.n === 'hat') return 0.08;
  if (sp.n === 'crash') return 0.9;
  if (sp.k === 'p') return sp.a + 0.7 * sp.d;
  return Math.max(ev.d, sp.a + 0.03) + 0.7 * sp.r;
}

// ------------------------------------------------------------------ WebAudio engine
var W = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
function getDoc() { return typeof document !== 'undefined' ? document : null; }
function noop() {}

var ctx = null, failed = false;
var master, comp, mix, musicBus, jingleBus, noiseBuf = null;
var level = 1, muted = false;
var players = [], cur = null, timer = null, live = [], duckEnd = 0;
var listening = false, suspendedByHide = false;

function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

function build() {
  var AC = W.AudioContext || W.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20; comp.knee.value = 24; comp.ratio.value = 3;
  comp.attack.value = 0.01; comp.release.value = 0.3;
  master = ctx.createGain();
  master.gain.value = muted ? 0 : MASTER * level;
  mix = ctx.createGain();
  musicBus = ctx.createGain();
  jingleBus = ctx.createGain();
  musicBus.connect(mix); jingleBus.connect(mix);
  mix.connect(master);
  // jednoduchy "pokoj": lowpass + zpetnovazebni delay
  var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
  var dly = ctx.createDelay(0.5); dly.delayTime.value = 0.17;
  var fb = ctx.createGain(); fb.gain.value = 0.3;
  var wet = ctx.createGain(); wet.gain.value = 0.22;
  mix.connect(lp); lp.connect(dly); dly.connect(fb); fb.connect(dly); dly.connect(wet); wet.connect(master);
  master.connect(comp); comp.connect(ctx.destination);
  return true;
}

function tryResume() {
  if (!ctx || !ctx.resume) return;
  try {
    if (ctx.state !== 'running') {
      var p = ctx.resume();
      if (p && p.catch) p.catch(noop);
    }
  } catch (e) { /* nic */ }
}

var GEST = ['keydown', 'click', 'touchstart', 'touchend', 'mousedown', 'pointerdown'];
function onGesture() {
  tryResume();
  if (ctx && ctx.state === 'running') {
    var d = getDoc();
    if (d && d.removeEventListener) for (var i = 0; i < GEST.length; i++) d.removeEventListener(GEST[i], onGesture, true);
    listening = false;
  }
}

function onVis() {
  var d = getDoc();
  if (!ctx || !d) return;
  try {
    if (d.hidden) {
      stopTimer();
      if (ctx.state === 'running' && ctx.suspend) { suspendedByHide = true; var p = ctx.suspend(); if (p && p.catch) p.catch(noop); }
    } else {
      suspendedByHide = false;
      tryResume();
      if (players.length) startTimer();
    }
  } catch (e) { /* nic */ }
}

function init() {
  if (failed) return false;
  if (ctx) { tryResume(); return true; }
  try {
    if (!build()) { failed = true; return false; }
  } catch (e) { failed = true; ctx = null; return false; }
  try {
    var d = getDoc();
    if (d && d.addEventListener) {
      for (var i = 0; i < GEST.length; i++) d.addEventListener(GEST[i], onGesture, true);
      d.addEventListener('visibilitychange', onVis, false);
      listening = true;
    }
  } catch (e2) { /* nic */ }
  tryResume();
  souboryUvod();
  return true;
}

function startTimer() { if (!timer) timer = setInterval(tick, TICK_MS); }
function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

function getNoise() {
  if (!noiseBuf) {
    var n = Math.floor(ctx.sampleRate);
    noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    var ch = noiseBuf.getChannelData(0);
    for (var i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function purgeLive(at) {
  var j = 0;
  for (var i = 0; i < live.length; i++) if (live[i] > at) live[j++] = live[i];
  live.length = j;
}

function voiceP(sp, ev, t, dest) {
  var f = mtof(ev.m);
  var peak = sp.g * ev.v;
  if (peak < 0.001) return;
  var env = ctx.createGain(), g = env.gain, endT, hold = 0;
  g.setValueAtTime(0.0001, t);
  g.linearRampToValueAtTime(peak, t + sp.a);
  if (sp.k === 'p') {
    endT = t + sp.a + sp.d;
    g.exponentialRampToValueAtTime(0.0005, endT);
  } else {
    hold = Math.max(ev.d, sp.a + 0.03);
    g.setValueAtTime(peak, t + hold);
    endT = t + hold + sp.r;
    g.exponentialRampToValueAtTime(0.0005, endT);
  }
  env.connect(dest);
  var inp = env;
  if (sp.flt) {
    var fl = ctx.createBiquadFilter();
    fl.type = 'lowpass'; fl.Q.value = 6;
    fl.frequency.setValueAtTime(500, t);
    fl.frequency.linearRampToValueAtTime(1800, t + hold * 0.5);
    fl.frequency.linearRampToValueAtTime(600, t + hold);
    fl.connect(env);
    inp = fl;
  } else if (sp.lp) {
    var fl2 = ctx.createBiquadFilter();
    fl2.type = 'lowpass'; fl2.Q.value = 0.7; fl2.frequency.value = sp.lp;
    fl2.connect(env);
    inp = fl2;
  }
  for (var i = 0; i < sp.par.length; i++) {
    var pr = sp.par[i], fr = f * pr[0];
    if (fr > 12000) continue;
    var o = ctx.createOscillator();
    o.type = sp.w;
    o.frequency.setValueAtTime(fr, t);
    if (sp.flt) o.frequency.exponentialRampToValueAtTime(fr * 0.94, t + hold);
    if (pr[2]) o.detune.setValueAtTime(pr[2], t);
    if (pr[1] !== 1) {
      var pg = ctx.createGain(); pg.gain.value = pr[1];
      o.connect(pg); pg.connect(inp);
    } else {
      o.connect(inp);
    }
    if (sp.vib && i === 0) {
      var lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.setValueAtTime(5.4, t);
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(sp.vib, t + 0.3);
      lfo.connect(lg); lg.connect(o.detune);
      lfo.start(t); lfo.stop(endT + 0.03);
    }
    o.start(t);
    o.stop(endT + 0.03);
  }
}

function voiceBell(sp, ev, t, dest) {
  var src = ctx.createBufferSource();
  src.buffer = getNoise();
  var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6500;
  var env = ctx.createGain(), g = env.gain, peak = sp.g * ev.v, offs = [0, 0.035, 0.07], am = [1, 0.7, 0.5];
  g.setValueAtTime(0.0001, t);
  for (var i = 0; i < 3; i++) {
    var s = t + offs[i];
    g.setValueAtTime(0.0001, s);
    g.linearRampToValueAtTime(peak * am[i], s + 0.004);
    g.exponentialRampToValueAtTime(0.0005, s + 0.034);
  }
  src.connect(hp); hp.connect(env); env.connect(dest);
  src.start(t, Math.random() * 0.5, 0.2);
}

function voiceNz(sp, ev, t, dest) {
  var snare = sp.n === 'snare', hat = sp.n === 'hat';
  var len = snare ? 0.2 : hat ? 0.07 : 0.9, peak = sp.g * ev.v;
  var src = ctx.createBufferSource();
  src.buffer = getNoise();
  var fl = ctx.createBiquadFilter();
  if (snare) { fl.type = 'bandpass'; fl.frequency.value = 1900; fl.Q.value = 0.8; }
  else { fl.type = 'highpass'; fl.frequency.value = hat ? 8000 : 5000; }
  var env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(peak, t + 0.002);
  env.gain.exponentialRampToValueAtTime(0.0005, t + len);
  src.connect(fl); fl.connect(env); env.connect(dest);
  src.start(t, Math.random() * 0.5, len + 0.02);
  if (snare) {
    var o = ctx.createOscillator(), e2 = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(190, t);
    e2.gain.setValueAtTime(0.0001, t);
    e2.gain.linearRampToValueAtTime(peak * 0.6, t + 0.002);
    e2.gain.exponentialRampToValueAtTime(0.0005, t + 0.1);
    o.connect(e2); e2.connect(dest);
    o.start(t); o.stop(t + 0.12);
  }
}

function voiceKick(sp, ev, t, dest) {
  var o = ctx.createOscillator(), env = ctx.createGain(), peak = sp.g * ev.v;
  o.type = 'sine';
  o.frequency.setValueAtTime(130, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(peak, t + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0005, t + 0.28);
  o.connect(env); env.connect(dest);
  o.start(t); o.stop(t + 0.3);
}

function voiceTimp(sp, ev, t, dest) {
  var f = mtof(ev.m), env = ctx.createGain(), peak = sp.g * ev.v;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(peak, t + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0005, t + 0.7);
  env.connect(dest);
  var a = [[1, 1], [1.6, 0.25]];
  for (var i = 0; i < 2; i++) {
    var o = ctx.createOscillator(), pg = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f * a[i][0] * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(f * a[i][0], t + 0.07);
    pg.gain.value = a[i][1];
    o.connect(pg); pg.connect(env);
    o.start(t); o.stop(t + 0.72);
  }
}

function sched(ev, at, dest) {
  var sp = SPEC[ev.i];
  if (!sp) return;
  var win = voiceWin(ev);
  purgeLive(at);
  if (!ev.j) {
    if (live.length >= MAXV && ev.p < 2) return;
    if (live.length >= MAXV + 3) return;
  }
  live.push(at + win);
  try {
    if (sp.n === 'noise') voiceBell(sp, ev, at, dest);
    else if (sp.n === 'kick') voiceKick(sp, ev, at, dest);
    else if (sp.n === 'snare' || sp.n === 'hat' || sp.n === 'crash') voiceNz(sp, ev, at, dest);
    else if (sp.n === 'timp') voiceTimp(sp, ev, at, dest);
    else voiceP(sp, ev, at, dest);
  } catch (e) { /* ticho misto vyjimky */ }
}

function tick() {
  if (!ctx) return;
  var d = getDoc();
  if (d && d.hidden) return;
  var now = ctx.currentTime, limit = now + LOOKAHEAD, keep = [], pi;
  for (pi = 0; pi < players.length; pi++) {
    var p = players[pi];
    if (p.stopAt && now > p.stopAt) {
      try { p.out.disconnect(); } catch (e) { /* nic */ }
      continue;
    }
    keep.push(p);
    if (p.fading) continue;
    var c = p.c, n = c.ev.length, guard = 0;
    while (guard++ < 100000) {
      var ev = c.ev[p.idx], at = p.loopStart + ev.t;
      if (at > limit) break;
      if (at >= now - 0.03) sched(ev, at, p.out);
      p.idx++;
      if (p.idx >= n) { p.idx = 0; p.loopStart += c.len; }
    }
  }
  players = keep;
  if (!players.length) stopTimer();
}

function fadeOut(p, sec) {
  var now = ctx.currentTime, g = p.out.gain;
  p.fading = true;
  g.cancelScheduledValues(now);
  g.setValueAtTime(g.value, now);
  g.linearRampToValueAtTime(0, now + sec);
  p.stopAt = now + sec + 0.1;
}

function hraj(id) {
  if (!Object.prototype.hasOwnProperty.call(TRACKS, id)) return false;
  if (cur === id) return true;
  cur = id;
  if (!init() || !ctx) return false;
  if (SOUB && !fChyba) { hrajSoubor(id); return true; }
  try {
    var c = getTrack(id), now = ctx.currentTime, had = false, i;
    for (i = 0; i < players.length; i++) {
      if (!players[i].fading) { fadeOut(players[i], XFADE); had = true; }
    }
    var out = ctx.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(1, now + (had ? XFADE : 0.3));
    out.connect(musicBus);
    players.push({ id: id, c: c, out: out, idx: 0, loopStart: now + 0.06, fading: false, stopAt: 0 });
    startTimer();
    tryResume();
  } catch (e) { return false; }
  return true;
}

function stop(ms) {
  cur = null;
  if (!ctx) return;
  try {
    var sec = (ms == null ? 800 : ms) / 1000;
    for (var i = 0; i < players.length; i++) if (!players[i].fading) fadeOut(players[i], Math.max(0.02, sec));
    fadeSoubor(Math.max(0.02, sec));
  } catch (e) { /* nic */ }
}

function jingle(id) {
  if (!getJingle(id) || !init() || !ctx) return false;
  if (SOUB && !fChyba) { jingleSoubor(id); return true; }
  return jingleSynth(id);
}

function jingleSynth(id) {
  var c = getJingle(id);
  if (!c || !ctx) return false;
  try {
    tryResume();
    var t0 = ctx.currentTime + 0.05, rel = t0 + c.len + 0.5;
    var g = musicBus.gain;
    g.cancelScheduledValues(t0);
    g.setValueAtTime(g.value, t0);
    g.linearRampToValueAtTime(DUCK, t0 + 0.08);
    if (rel > duckEnd) duckEnd = rel;
    g.setValueAtTime(DUCK, duckEnd);
    g.linearRampToValueAtTime(1, duckEnd + 0.7);
    for (var i = 0; i < c.ev.length; i++) sched(c.ev[i], t0 + c.ev[i].t, jingleBus);
  } catch (e) { return false; }
  return true;
}

function applyMaster() {
  if (!ctx) return;
  try {
    var now = ctx.currentTime, g = master.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(muted ? 0 : MASTER * level, now + 0.05);
    if (fMaster) { fMaster.gain.cancelScheduledValues(now); fMaster.gain.setValueAtTime(fMaster.gain.value, now); fMaster.gain.linearRampToValueAtTime(muted ? 0 : level, now + 0.05); }
  } catch (e) { /* nic */ }
}

function hlasitost(v) {
  if (v == null) return level;
  v = +v;
  if (!(v >= 0)) v = 0;
  level = v > 1 ? 1 : v;
  applyMaster();
  return level;
}

function ticho(b) {
  muted = !!b;
  applyMaster();
  return muted;
}

function jeTicho() { return muted; }

function proUroven(n) {
  n = Math.floor(+n);
  var id = n >= 10 ? LEVEL_TRACK[10] : LEVEL_TRACK[Math.max(0, n)] || 'lobby';
  fDalsi = LEVEL_TRACK[Math.min(10, Math.max(1, n + 1))];
  hraj(id);
  return id;
}

// dekóduj skladbu úrovně n dopředu (lobby: vybraná úroveň), ať po startu hned hraje
function priprav(n) {
  n = Math.floor(+n);
  fDalsi = LEVEL_TRACK[Math.min(10, Math.max(1, n))];
  if (SOUB && !fChyba && ctx && fsrcId && !fbuf[fDalsi]) nactiSoubor(fDalsi, noop);
}

function stav() {
  return {
    ctx: ctx ? ctx.state : (failed ? 'nedostupny' : 'nevytvoren'),
    skladba: cur,
    ticho: muted,
    hlasitost: level,
    hlasy: live.length,
    prehravace: players.length,
    cas: ctx ? ctx.currentTime : 0,
    skryto: !!(getDoc() && getDoc().hidden),
    soubor: SOUB && !fChyba ? (fsrcId || (cur && fload[cur] ? 'nacitam ' + cur : null)) : 'synteza',
    sr: ctx ? ctx.sampleRate : 0
  };
}

// ------------------------------------------------------------------ offline vykresleni (test / nahled)
function wave(w, ph) {
  if (w === 'triangle') return 0.6366 * Math.asin(Math.sin(ph));
  if (w === 'square') return 0.8 * (Math.sin(ph) + Math.sin(3 * ph) / 3 + Math.sin(5 * ph) / 5);
  if (w === 'sawtooth') {
    return 0.64 * (Math.sin(ph) + Math.sin(2 * ph) / 2 + Math.sin(3 * ph) / 3 + Math.sin(4 * ph) / 4);
  }
  return Math.sin(ph);
}

function renderEv(out, ev, st, sr) {
  var sp = SPEC[ev.i];
  if (!sp) return;
  var i0 = Math.floor(st * sr), TP = 2 * Math.PI, i, k, n;
  var peak = sp.g * ev.v;
  if (sp.n === 'noise') {
    var seed = (i0 * 2654435761) >>> 0, prev = 0, offs = [0, 0.035, 0.07], am = [1, 0.7, 0.5];
    n = Math.floor(0.2 * sr);
    for (i = 0; i < n && i0 + i < out.length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      var x = seed / 2147483648 - 1, hp = x - prev; prev = x;
      var tt = i / sr, a = 0;
      for (k = 0; k < 3; k++) {
        var u = tt - offs[k];
        if (u >= 0 && u < 0.05) a += am[k] * (u < 0.004 ? u / 0.004 : Math.exp(-(u - 0.004) / 0.012));
      }
      out[i0 + i] += hp * 0.5 * a * peak;
    }
    return;
  }
  if (sp.n === 'snare' || sp.n === 'hat' || sp.n === 'crash') {
    var isS = sp.n === 'snare', isH = sp.n === 'hat';
    var dl = isS ? 0.2 : isH ? 0.07 : 0.9, dt = isS ? 0.05 : isH ? 0.012 : 0.28;
    var sd = (i0 * 2654435761 + 12345) >>> 0, pv = 0;
    n = Math.floor(dl * sr);
    for (i = 0; i < n && i0 + i < out.length; i++) {
      sd = (sd * 1664525 + 1013904223) >>> 0;
      var xx = sd / 2147483648 - 1, hh = xx - pv; pv = xx;
      var tq = i / sr, aa = tq < 0.002 ? tq / 0.002 : Math.exp(-(tq - 0.002) / dt);
      var sm = isS ? (0.3 * xx + 0.3 * hh + 0.5 * Math.sin(TP * 190 * tq) * Math.exp(-tq / 0.04)) : hh * 0.5;
      out[i0 + i] += sm * aa * peak;
    }
    return;
  }
  if (sp.n === 'kick' || sp.n === 'timp') {
    var f0 = sp.n === 'kick' ? 45 : mtof(ev.m), len = sp.n === 'kick' ? 0.3 : 0.7;
    var tau = sp.n === 'kick' ? 0.045 : 0.03, ph = 0;
    n = Math.floor(len * sr);
    for (i = 0; i < n && i0 + i < out.length; i++) {
      var t1 = i / sr;
      var fr = f0 + (sp.n === 'kick' ? 85 : f0 * 0.5) * Math.exp(-t1 / tau);
      ph += TP * fr / sr;
      var e1 = t1 < 0.004 ? t1 / 0.004 : Math.pow(0.0005 / peak, (t1 - 0.004) / (len - 0.004));
      out[i0 + i] += Math.sin(ph) * e1 * peak;
    }
    return;
  }
  var f = mtof(ev.m), a2 = sp.a, hold = 0, endT;
  if (sp.k === 'p') endT = a2 + sp.d;
  else { hold = Math.max(ev.d, a2 + 0.03); endT = hold + sp.r; }
  n = Math.floor(endT * sr);
  var env = new Float32Array(n), v;
  var na = Math.max(1, Math.floor(a2 * sr));
  var decay = sp.k === 'p' ? Math.pow(0.0005 / peak, 1 / (sp.d * sr)) : Math.pow(0.0005 / peak, 1 / (sp.r * sr));
  var hs = sp.k === 'p' ? na : Math.floor(hold * sr);
  v = peak;
  for (i = 0; i < n; i++) {
    if (i < na) env[i] = peak * (i / na);
    else if (i < hs) env[i] = peak;
    else { if (i === hs || i === na) v = peak; env[i] = v; v *= decay; }
  }
  for (k = 0; k < sp.par.length; k++) {
    var pr = sp.par[k], fr2 = f * pr[0] * Math.pow(2, (pr[2] || 0) / 1200);
    if (fr2 > 12000 || fr2 > sr * 0.45) continue;
    var inc = TP * fr2 / sr, ph2 = 0, amp = pr[1];
    for (i = 0; i < n && i0 + i < out.length; i++) {
      out[i0 + i] += wave(sp.w, ph2) * env[i] * amp;
      ph2 += inc;
    }
  }
}

function vykresli(id, seconds, sampleRate) {
  var c = getAny(id);
  if (!c) throw new Error('neznama skladba ' + id);
  seconds = seconds > 0 ? seconds : 30;
  var sr = sampleRate || 22050;
  var out = new Float32Array(Math.floor(seconds * sr));
  var loops = c.loop ? Math.ceil(seconds / c.len) : 1, L, i;
  for (L = 0; L < loops; L++) {
    for (i = 0; i < c.ev.length; i++) {
      var st = L * c.len + c.ev[i].t;
      if (st >= seconds) break;
      renderEv(out, c.ev[i], st, sr);
    }
  }
  for (i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 0.6);
  return out;
}

// ------------------------------------------------------------------ predrenderovane soubory
// Slabá TV (Tizen) nestíhá syntézu desítek hlasů v reálném čase: hudba zněla pomalu a trhaně.
// Skladby a jingly jsou proto vykreslené předem (test/_vyrob_hudbu.mjs, stejný zvukový kód přes
// OfflineAudioContext) do public/hudba/*.wav (TV dekóduje 91 s OGG 48 s, WAV 6 s) a tady se jen přehrávají;
// skladbu další úrovně dekóduje dopředu (priprav), aby úroveň nezačínala potichu. Syntéza zůstává jako záloha
// (soubor se nenačte) a pro ?hudba=synth.
var SOUB = true, SOUB_DIR = '/hudba/', SOUB_EXT = '.wav', fChyba = false, fUvod = false, fDalsi = null;
var fbuf = {}, fload = {}, fsrc = null, fsrcId = null, fMaster = null, fDuck = null, fDuckEnd = 0;

function souboryUvod() {
  if (fUvod || !ctx) return;
  fUvod = true; W.__hudbaStav = stav;
  try { if (/[?&]hudba=synth/.test((W.location && W.location.search) || '')) SOUB = false; } catch (e) { /* nic */ }
  if (!SOUB) return;
  fGraf();
  for (var k in JINGLES) if (Object.prototype.hasOwnProperty.call(JINGLES, k)) nactiSoubor('j-' + k, noop);
}

function fGraf() {
  if (fMaster || !ctx) return;
  fMaster = ctx.createGain(); fMaster.gain.value = muted ? 0 : level; fMaster.connect(ctx.destination);
  fDuck = ctx.createGain(); fDuck.connect(fMaster);
}

function nactiSoubor(id, hotovo) {
  if (fbuf[id]) { hotovo(fbuf[id]); return; }
  if (fload[id]) { fload[id].push(hotovo); return; }
  fload[id] = [hotovo];
  function konec(b) {
    var l = fload[id]; if (!l) return;
    fload[id] = null;
    if (b) {
      fbuf[id] = b;
      // v paměti nech jen jingly, právě hranou a novou skladbu (dekódovaná skladba má desítky MB)
      for (var k in fbuf) if (k !== id && k !== fsrcId && k !== cur && k !== fDalsi && k.charAt(1) !== '-' && Object.prototype.hasOwnProperty.call(fbuf, k)) delete fbuf[k];
    }
    for (var i = 0; i < l.length; i++) { try { l[i](b); } catch (e) { /* nic */ } }
  }
  try {
    var x = new XMLHttpRequest();
    x.open('GET', SOUB_DIR + id + SOUB_EXT, true);
    x.responseType = 'arraybuffer';
    x.onload = function () {
      if (x.status !== 200 || !x.response) { konec(null); return; }
      try {
        var pr = ctx.decodeAudioData(x.response, function (b) { konec(b); }, function () { konec(null); });
        if (pr && pr.catch) pr.catch(function () { konec(null); });
      } catch (e) { konec(null); }
    };
    x.onerror = function () { konec(null); };
    x.send();
  } catch (e) { konec(null); }
}

function fadeSoubor(sec) {
  if (!fsrc || !ctx) return;
  var now = ctx.currentTime, f = fsrc;
  fsrc = null; fsrcId = null;
  try {
    f.g.gain.cancelScheduledValues(now); f.g.gain.setValueAtTime(f.g.gain.value, now); f.g.gain.linearRampToValueAtTime(0, now + sec);
    f.s.stop(now + sec + 0.1);
  } catch (e) { /* nic */ }
}

function hrajSoubor(id) {
  fGraf();
  nactiSoubor(id, function (b) {
    if (cur !== id) return;
    if (!b) { fChyba = true; cur = null; hraj(id); return; } // záloha: živá syntéza
    try {
      var now = ctx.currentTime, had = !!fsrc;
      fadeSoubor(XFADE);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(1, now + (had ? XFADE : 0.3));
      g.connect(fDuck);
      var s = ctx.createBufferSource();
      s.buffer = b; s.loop = true; s.connect(g); s.start(now + 0.05);
      fsrc = { s: s, g: g }; fsrcId = id;
      tryResume();
      if (fDalsi && fDalsi !== id) setTimeout(function () { if (fDalsi && !fbuf[fDalsi]) nactiSoubor(fDalsi, noop); }, 4000);
    } catch (e) { /* nic */ }
  });
}

function jingleSoubor(id) {
  fGraf();
  var chci = ctx.currentTime;
  nactiSoubor('j-' + id, function (b) {
    if (!b) { jingleSynth(id); return; }
    if (ctx.currentTime - chci > 1.5) return; // načítal se moc dlouho, už by nesedělo k události
    try {
      tryResume();
      var t0 = ctx.currentTime + 0.03, rel = t0 + b.duration, g = fDuck.gain;
      g.cancelScheduledValues(t0); g.setValueAtTime(g.value, t0); g.linearRampToValueAtTime(DUCK, t0 + 0.08);
      if (rel > fDuckEnd) fDuckEnd = rel;
      g.setValueAtTime(DUCK, fDuckEnd); g.linearRampToValueAtTime(1, fDuckEnd + 0.7);
      var s = ctx.createBufferSource(); s.buffer = b; s.connect(fMaster); s.start(t0);
    } catch (e) { /* nic */ }
  });
}

// pro vykreslení souborů (test/_vyrob_hudbu.mjs): vše naplánovat najednou do OfflineAudioContext
function rezimVykresleni() { SOUB = false; fUvod = true; }
function naplanujVse(id, loops, t0) {
  var c = getAny(id), tr = Object.prototype.hasOwnProperty.call(TRACKS, id);
  if (!c || !ctx) return 0;
  for (var L = 0; L < loops; L++) for (var i = 0; i < c.ev.length; i++) sched(c.ev[i], t0 + L * c.len + c.ev[i].t, tr ? musicBus : jingleBus);
  return c.len;
}
function resetCtx() { stopTimer(); ctx = null; failed = false; noiseBuf = null; live = []; players = []; cur = null; duckEnd = 0; }

// ------------------------------------------------------------------ export
var hudba = {
  init: init,
  hraj: hraj,
  stop: stop,
  jingle: jingle,
  hlasitost: hlasitost,
  ticho: ticho,
  jeTicho: jeTicho,
  proUroven: proUroven,
  priprav: priprav,
  stav: stav,
  skladby: Object.keys(TRACKS),
  jingly: Object.keys(JINGLES),
  _vykresli: vykresli,
  _prelozit: getAny,
  _okno: voiceWin,
  _data: { TUNES: TUNES, SPEC: SPEC, TRACKS: TRACKS, JINGLES: JINGLES, SCALES: SCALES, KEYPC: KEYPC, LEVEL_TRACK: LEVEL_TRACK },
  _parseSeq: parseSeq,
  _tick: tick,
  _rezimVykresleni: rezimVykresleni,
  _naplanujVse: naplanujVse,
  _ctx: function () { return ctx; },
  _reset: resetCtx,
  _maxHlasu: MAXV
};

export { init, hraj, stop, jingle, hlasitost, ticho, jeTicho, proUroven, priprav, stav };
export default hudba;
