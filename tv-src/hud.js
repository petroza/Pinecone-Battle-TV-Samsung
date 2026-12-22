// HUD v DOM nad plátnem (návrhový prostor 1280×720, škáluje se transformem). Papírové karty s tmavě modrým obrysem (VYTVARNE-VEDENI.md).
const INK = '#22305a';
const DVOJ_OD = 5, SMRT_OD = 7; // eskalace sázek (pravidla.js BAL)
const BOURKA_OD = 8; // od tohoto kola vánice (pravidla.js)
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function drawQR(cv, text) {
  const ctx = cv.getContext('2d');
  const S = cv.width;
  ctx.clearRect(0, 0, S, S);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, S, S);
  if (typeof window.qrcode !== 'function') { ctx.fillStyle = '#333'; ctx.font = '20px sans-serif'; ctx.fillText('QR chybí', 40, S / 2); return; }
  let q;
  try { q = window.qrcode(0, 'M'); q.addData(text); q.make(); } catch (e) { return; }
  const n = q.getModuleCount(), quiet = 3;
  const cs = S / (n + quiet * 2);
  ctx.fillStyle = INK;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!q.isDark(r, c)) continue;
    ctx.fillRect(Math.floor((c + quiet) * cs), Math.floor((r + quiet) * cs), Math.ceil(cs), Math.ceil(cs));
  }
}

function shade(hex, k) {
  const c = hexRGBlocal(hex);
  return 'rgb(' + c.map((v) => Math.max(0, Math.min(255, Math.round(v * k)))).join(',') + ')';
}
function hexRGBlocal(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map((c) => c + c).join(''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
function lum(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 0.5;
  const v = parseInt(m[1], 16);
  return (0.299 * (v >> 16) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
}
const isWhite = (hex) => lum(hex) > 0.93;
const ringOf = (hex) => (lum(hex) > 0.7 ? INK : hex);

// čepice (život): beanie s bambulí; ztracená = prázdný obrys
function hatSvg(on, hex, w, pop) {
  const wh = isWhite(hex);
  const fill = on ? hex : 'none';
  const pom = on ? (wh ? INK : '#fffdf8') : 'none';
  const rib = wh ? '#b9c9e6' : INK;
  // ztracená čepice: bez výplně, obrys α 0,35, měřítko 0,8 (dole vystředěná); bílá čepice hráče: plná bílá, plný obrys, tmavá bambule
  const g0 = on ? '<g' : '<g opacity="0.35" transform="translate(2.4 4.4) scale(0.8)"';
  return '<svg class="hatI' + (pop ? ' pop' : '') + '" width="' + w + '" height="' + Math.round(w * 0.92) + '" viewBox="0 0 24 22">' + g0 + ' stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round">' +
    '<path d="M4 16C4 8.5 7.5 6.5 12 6.5s8 2 8 9.5z" fill="' + fill + '"/>' +
    '<rect x="2.5" y="14.5" width="19" height="5.5" rx="2.5" fill="' + fill + '"/>' +
    (on ? '<path d="M8 15v4.5M12 15v4.5M16 15v4.5" stroke="' + rib + '" stroke-opacity="0.35" stroke-width="1"/>' : '') +
    '<circle cx="12" cy="4" r="3" fill="' + pom + '"/></g></svg>';
}
function hatsHtml(cepice, hex, lostIdx, w) {
  let h = '';
  for (let k = 0; k < 3; k++) h += hatSvg(k < cepice, hex, w, k === lostIdx);
  return h;
}
function starSvg(w, fill) {
  return '<svg width="' + w + '" height="' + w + '" viewBox="0 0 24 24"><path d="M12 2l3 6.9 7.5.7-5.7 5 1.8 7.4L12 18l-6.6 4 1.8-7.4-5.7-5 7.5-.7z" fill="' + (fill || '#ffc93c') + '" stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round"/></svg>';
}
function robotSvg(w) {
  return '<svg class="rob" width="' + w + '" height="' + w + '" viewBox="0 0 16 16"><g stroke="' + INK + '" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"><path d="M8 5V2.5"/><circle cx="8" cy="1.8" r="1.1" fill="#ffc93c"/><rect x="2" y="5" width="12" height="9" rx="2.5" fill="#fffdf8"/></g><circle cx="5.7" cy="9.4" r="1.4" fill="' + INK + '"/><circle cx="10.3" cy="9.4" r="1.4" fill="' + INK + '"/></svg>';
}
function medal(hex, portret, cls) {
  if (!portret) return dotHtml(hex, cls);
  return '<span class="dot hd' + (cls ? ' ' + cls : '') + '" style="box-shadow:0 0 0 ' + (cls === 'big' || cls === 'lob' ? 3 : 2) + 'px ' + hex + ',0 0 0 ' + (cls === 'big' || cls === 'lob' ? 5 : 3) + 'px #22305a"><img src="' + portret + '" onerror="this.style.display=\'none\'"></span>';
}
function dotHtml(hex, cls) {
  return '<span class="dot' + (cls ? ' ' + cls : '') + (isWhite(hex) ? ' wd' : '') + '" style="background:' + hex + '"></span>';
}

// ikony pro plovoucí kartičky (SVG v návrhových barvách, bez emoji)
function ikonaSvg(n, w, hex) {
  const st = ' stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"';
  const T = (b) => '<svg width="' + w + '" height="' + w + '" viewBox="0 0 24 24" style="margin-right:' + (w > 30 ? 0 : 6) + 'px">' + b + '</svg>';
  const face = (mouth, eyes) => '<circle cx="12" cy="12" r="9.5" fill="#ffd45a"' + st + '/>' + eyes + mouth;
  switch (n) {
    case 'sisku': return T('<path d="M12 2.5c3.2 1.6 5 4.8 5 8.6 0 4.6-2.2 9.4-5 10.4-2.8-1-5-5.8-5-10.4 0-3.8 1.8-7 5-8.6z" fill="#b8793c"' + st + '/><path d="M8 8.5q4 2 8 0M7.6 12q4.4 2.2 8.8 0M8.6 15.6q3.4 1.6 6.8 0" fill="none" stroke="#8a5426" stroke-width="1.3"/>');
    case 'darek': return T('<rect x="3.5" y="9.5" width="17" height="11" rx="1.5" fill="#d8453c"' + st + '/><rect x="2.5" y="6.5" width="19" height="4.5" rx="1.5" fill="#e8665a"' + st + '/><path d="M12 6.5v14" stroke="#f6d36a" stroke-width="3"/><path d="M12 6.5C9 1.5 5.5 4 8 6.5M12 6.5c3-5 6.500-2.500 4 0" fill="none"' + st + '/>');
    case 'hvezda': return T('<path d="M12 2l3 6.9 7.5.7-5.7 5 1.8 7.4L12 18l-6.6 4 1.8-7.4-5.7-5 7.5-.7z" fill="#ffc93c"' + st + '/>');
    case 'cepice': return T('<path d="M4 16C4 8.5 7.5 6.5 12 6.5s8 2 8 9.5z" fill="' + (hex || '#e0352b') + '"' + st + '/><rect x="2.5" y="14.5" width="19" height="5.5" rx="2.5" fill="' + (hex || '#e0352b') + '"' + st + '/><circle cx="12" cy="4" r="3" fill="#fffdf8"' + st + '/>');
    case 'smajl0': return T('<path d="M12 2l3 6.9 7.5.7-5.7 5 1.8 7.4L12 18l-6.6 4 1.8-7.4-5.7-5 7.5-.7z" fill="#ffc93c"' + st + '/><path d="M3 4l2 2M21 4l-2 2M12 0.5v2" fill="none"' + st + '/>');
    case 'smajl1': return T(face('<path d="M7 13.5q5 6 10 0z" fill="#7a2a2a"' + st + '/>', '<path d="M6.5 9.5l3-1.5M17.5 9.5l-3-1.5" fill="none"' + st + '/>'));
    case 'smajl2': return T(face('<ellipse cx="12" cy="16.5" rx="2.6" ry="3.2" fill="#7a2a2a"' + st + '/>', '<circle cx="8.3" cy="9.5" r="2.2" fill="#fff"' + st + '/><circle cx="15.7" cy="9.5" r="2.2" fill="#fff"' + st + '/><circle cx="8.3" cy="9.5" r=".9" fill="' + INK + '"/><circle cx="15.7" cy="9.5" r=".9" fill="' + INK + '"/>'));
    case 'smajl3': return T('<path d="M12 2L6.5 9.500h3L5 16h4.500L7 20.500h10L14.500 16H19l-4.500-6.500h3z" fill="#2fa36a"' + st + '/><rect x="10.500" y="20.500" width="3" height="2.500" fill="#7a4a26"' + st + '/><circle cx="10" cy="14" r="1.200" fill="#e0352b"/><circle cx="14" cy="10.500" r="1.200" fill="#ffc93c"/>');
    case 'smajl4': return T('<path d="M12 2v20M3.300 7l17.400 10M3.300 17L20.700 7" fill="none" stroke="#6aaee8" stroke-width="2.200" stroke-linecap="round"/><path d="M12 2v20M3.300 7l17.400 10M3.300 17L20.700 7" fill="none" stroke="#fff" stroke-width="0.8"/>');
    case 'smajl5': return T('<path d="M12 2.500c3.200 1.600 5 4.800 5 8.600 0 4.600-2.200 9.400-5 10.400-2.800-1-5-5.800-5-10.400 0-3.800 1.800-7 5-8.600z" fill="#b8793c"' + st + '/>');
    case 'omracen': return T(face('<path d="M8 17q4-3 8 0" fill="none"' + st + '/>', '<path d="M6.500 7.500l4 4M10.500 7.500l-4 4M13.500 7.500l4 4M17.500 7.500l-4 4" fill="none"' + st + '/>'));
  }
  return '';
}

// zlaté prasátko jako malá ikona (trofej)
function prasatkoIkona(h) {
  return '<svg class="pig" width="' + Math.round(h * 1.25) + '" height="' + h + '" viewBox="0 0 25 20"><path d="M4 16 L4 19 M9 16 L9 19 M16 16 L16 19 M20 16 L20 19" stroke="#22305a" stroke-width="2.4" stroke-linecap="round"/>' +
    '<path d="M3.5 7 Q1 4 2.5 3" fill="none" stroke="#22305a" stroke-width="1.6" stroke-linecap="round"/><ellipse cx="11.5" cy="10.5" rx="9" ry="6.6" fill="#f4c23a" stroke="#22305a" stroke-width="1.5"/>' +
    '<path d="M15 5 L16.5 1.2 L19 5 Z" fill="#d79a1e" stroke="#22305a" stroke-width="1.2" stroke-linejoin="round"/><ellipse cx="21" cy="11" rx="2.8" ry="2.5" fill="#f3a98a" stroke="#22305a" stroke-width="1.3"/>' +
    '<circle cx="17" cy="8.4" r="1" fill="#22305a"/><path d="M7 5.2 L12 5" stroke="#22305a" stroke-width="1.2" stroke-linecap="round"/></svg>';
}

export class Hud {
  constructor(root, sprDir) {
    this.root = root;
    this.dir = (sprDir || '/spr').replace(/\/$/, '');
    this.img = {};
    this.UI = { ui_stuha_cervena: [1600, 296, [520, 86, 746, 116]], ui_stuha_zlata: [1600, 288, [521, 82, 744, 115]], ui_stuha_modra: [1600, 293, [520, 82, 743, 119]], ui_cedule: [1024, 407, [367, 90, 603, 298], [216, 230, 78]], ui_stitek2: [846, 497, [372, 181, 408, 288]], ui_hodiny: [490, 620, null, [251, 382, 173]], ui_cedulka: [384, 512, [42, 71, 299, 163]] };
    ['ui_stuha_cervena', 'ui_stuha_zlata', 'ui_stuha_modra', 'ui_cedule', 'ui_stitek2', 'ui_hodiny', 'ui_cedulka', 'ui_hvezda', 'ui_vetvicka', 'ui_masle'].forEach((n) => this.nactiObr(n));
    this.pre = [];
    ['veverka', 'liska', 'zajic', 'jezek', 'medved', 'sova', 'jelen', 'jezevec', 'vlk', 'divocak'].forEach((z) => { const im = new Image(); im.src = this.dir + '/' + z + '_hlava.png'; this.pre.push(im); for (let v = 0; v < 8; v++) { const iv = new Image(); iv.src = this.dir + '/' + z + '_hlava_' + v + '.png'; this.pre.push(iv); } });
    root.innerHTML =
      '<div id="hKolo" class="card"></div>' +
      '<div id="hVitr" class="card"></div><div id="hStake"></div>' +
      '<div id="hTah"><div id="hTahC" class="card"><span id="hTahChip"></span><span id="hTahTx"><span class="l" id="hTahL">Na tahu</span><span id="hTahJm"></span></span>' +
      '<span id="hTimer"><svg width="48" height="48" viewBox="0 0 60 60"><circle cx="30" cy="30" r="25" fill="none" stroke="#e6ecf7" stroke-width="7"/><circle id="hRing" cx="30" cy="30" r="25" fill="none" stroke-width="6" stroke-linecap="round" stroke-dasharray="157.08" stroke-dashoffset="0" transform="rotate(-90 30 30)"/></svg><span id="hCas"></span></span></div></div>' +
      '<div id="hPoradi"></div>' +
      '<div id="hTags"></div><div id="hFloat"></div>' +
      '<div id="hIntro"></div><div id="hBanner"></div>' +
      '<div id="hLobby"><div id="hTitle">Šišková bitva</div>' +
      '<div id="hLobbyBox"><div id="hQrCard" class="card"><canvas id="hQr" width="300" height="300"></canvas><div id="hUrl"></div></div>' +
      '<div id="hHraci" class="card"><div class="lbl">Hráči <span id="hPocet"></span></div><div id="hSeznam"></div></div></div>' +
      '<div id="hJak" class="card"><div class="lp"><span class="li"><svg width="40" height="54" viewBox="0 0 40 54"><rect x="6" y="2" width="28" height="50" rx="6" fill="#22305a"/><rect x="10" y="9" width="20" height="33" rx="2" fill="#bfe3ff"/><circle cx="20" cy="47" r="2.4" fill="#fffdf8"/><path d="M14 16h5v5h-5zM21 16h5v5h-5zM14 23h5v5h-5zM23 25h3v3h-3z" fill="#22305a"/></svg></span><span class="lt">Naskenuj kód a vyber si zvířátko</span></div><div class="lp"><span class="li"><svg width="46" height="54" viewBox="0 0 46 54"><path d="M23 52 V34 M23 34 L10 8 M23 34 L36 8" fill="none" stroke="#8a5a2e" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M23 52 V34 M23 34 L10 8 M23 34 L36 8" fill="none" stroke="#22305a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".5"/><path d="M10 9 Q23 36 36 9" fill="none" stroke="#e0352b" stroke-width="3"/><ellipse cx="23" cy="28" rx="6" ry="4.5" fill="#a0693a" stroke="#22305a" stroke-width="2"/></svg></span><span class="lt">Natáhni prak prstem dolů a pusť</span></div><div class="lp"><span class="li"><img src="' + this.dir + '/cepice_2.png" width="54" height="54"></span><span class="lt">Sestřel soupeřům čepice – vyhraje ten, kdo si čepici udrží jako poslední</span></div><div class="lm">Dárky, rolničky a zlaté prasátko dávají lepší šišky</div></div><div id="hNapoveda" class="card"></div><div id="hLocal"></div></div>' +
      '<div id="hKonec"><div id="hDim"></div><div id="hConf"></div><div id="hBurst"></div><div id="hKonecBox"><div id="hKW"></div><div id="hKCol" class="card"><div id="hKT"></div></div><div id="hKBtn"></div><div id="hKonecN"></div></div></div>' +
      '<div id="hUvod"></div><div id="hOff"></div>';
    const g = (id) => document.getElementById(id);
    this.e = { kolo: g('hKolo'), stake: g('hStake'), vitr: g('hVitr'), tah: g('hTah'), tahJm: g('hTahJm'), tahChip: g('hTahChip'), tahC: g('hTahC'), tahL: g('hTahL'), timer: g('hTimer'), ring: g('hRing'), cas: g('hCas'),
      poradi: g('hPoradi'), tags: g('hTags'), fl: g('hFloat'), intro: g('hIntro'), uvod: g('hUvod'), banner: g('hBanner'),
      lobby: g('hLobby'), qr: g('hQr'), url: g('hUrl'), seznam: g('hSeznam'), pocet: g('hPocet'), napoveda: g('hNapoveda'), local: g('hLocal'), konec: g('hKonec'),
      konecN: g('hKonecN'), kw: g('hKW'), ktab: g('hKT'), kbtn: g('hKBtn'), conf: g('hConf'), burst: g('hBurst'), off: g('hOff'), title: g('hTitle') };
    this.c = {};
    this.tagEls = {}; this.tagW = {};
    this.prevCep = {};
    this.bq = []; this.bT = 0; this.bPh = 0; this.bRect = null; this.bCur = null;
    this.introT = 0; this.afterT = 0; this.faze = '';
    this.tagBox = {}; this.obstFn = null; this.ownerFn = null; this.flOwn = {}; this.limit = false; this.konecText = '';
    this.uv = { st: 0, t: 0, hold: 3.2, fade: 0.8, imgs: {}, bad: {} }; this.rychle = false; this.uvodOff = false;
    this.tMax = 0; this.tPid = null;
  }

  nactiObr(n) {
    const im = new Image();
    im.onload = () => { if (im.naturalWidth > 0) this.img[n] = im; };
    im.src = this.dir + '/' + n + '.png';
  }
  ok(n) { return !!this.img[n]; }
  url(n) { return this.dir + '/' + n + '.png'; }

  set(key, el, val, html) {
    if (this.c[key] === val) return;
    this.c[key] = val;
    if (html) el.innerHTML = val; else el.textContent = val;
  }
  show(el, on, key) { const k = 'v' + key; if (this.c[k] === on) return; this.c[k] = on; el.style.display = on ? 'block' : 'none'; }

  // adresa pod QR: dva řádky (adresa / ?m=kód), každý se nikdy nezalamuje a písmo se vejde do karty
  setQR(url) {
    if (this.c.qrUrl === url) return; this.c.qrUrl = url; drawQR(this.e.qr, url);
    const u = url.replace(/^https?:\/\//, ''), i = u.indexOf('?'), a = i > 0 ? u.slice(0, i) : u, b = i > 0 ? u.slice(i) : '';
    if (!this.mc) this.mc = document.createElement('canvas').getContext('2d');
    let fs = 20; const FF = '"Baloo 2", "Trebuchet MS", system-ui, sans-serif';
    for (; fs > 14; fs--) { this.mc.font = '800 ' + fs + 'px ' + FF; if (Math.max(this.mc.measureText(a).width, this.mc.measureText(b).width) <= 262) break; }
    this.e.url.style.fontSize = fs + 'px';
    this.e.url.innerHTML = '<span>' + esc(a) + '</span>' + (b ? '<span>' + esc(b) + '</span>' : '');
  }

  // Stuha s hláškou: jeden slot nahoře (y 98–198), hlášky se řadí do fronty, nikdy dvě naráz.
  // Vjezd 0,25 s, držení ~1,7 s, odjezd 0,17 s (nahoru + průhlednost) – žádné dlouhé blednutí. hex = barva stuhy (červená, zlatá = bonus, modrá = led).
  // opt.keep = hláška přežije střídání hráčů (start hry), opt.hold = vlastní doba držení v s
  banner(text, hex, opt) {
    if (!text || this.faze === 'konec') return;
    text = String(text);
    if (this.bCur && this.bCur.t === text && this.bPh === 1) return;
    for (let i = 0; i < this.bq.length; i++) if (this.bq[i].t === text) return;
    this.bq.push({ t: text, hex: hex || '#e0352b', keep: !!(opt && opt.keep), hold: (opt && opt.hold) || 0 });
    while (this.bq.length > 3) { let k = 0; for (let i = 0; i < this.bq.length; i++) if (!this.bq[i].keep) { k = i; break; } this.bq.splice(k, 1); }
  }
  // zavřít stuhu: soft = jen události (hit, dárek…) a aktuální stuha odjede; hard = vše pryč hned (konec, úvod)
  bannerClear(hard) {
    this.bq = hard ? [] : this.bq.filter((q) => q.keep);
    if (!this.bPh) return;
    if (hard) this._bannerOff();
    else if (this.bPh === 1 && this.bCur && !this.bCur.keep) { this.bPh = 2; this.bT = 0.17; this.e.banner.className = 'out'; }
  }
  _bannerOff() {
    const el = this.e.banner;
    el.style.display = 'none'; el.innerHTML = ''; el.className = ''; el.style.left = '0px'; el.style.top = '112px';
    this.bPh = 0; this.bT = 0; this.bRect = null; this.bCur = null;
  }
  get blokuje() { return this.uv.st === 1 || this.introT > 0 || this.afterT > 0; }

  _banner(dt) {
    const el = this.e.banner;
    if (this.bPh) {
      this.bT -= dt;
      if (this.bT > 0) return;
      if (this.bPh === 1) { this.bPh = 2; this.bT = 0.17; el.className = 'out'; return; }
      this._bannerOff();
    }
    if (!this.bq.length || this.blokuje) return;
    const b = this.bq.shift();
    const dark = lum(b.hex) > 0.55;
    const rn = this._stuhaObr(b.hex);
    el.innerHTML = rn ? this._stuhaNova(b.t, rn, true) : this._stuha(b.t, b.hex, dark);
    this._stuhaCanvas(el);
    el.style.display = 'block';
    el.className = '';
    void el.offsetWidth; // restart animace
    el.className = 'go';
    this.bCur = b; this.bPh = 1;
    this.bT = 0.25 + (b.hold || (b.t.length > 38 ? 2.2 : 1.7));
    const rb = el.firstChild, w = rb ? rb.offsetWidth : 700, h = rb ? rb.offsetHeight : 100;
    const P = this._misto(w, h);
    el.style.left = P.dx + 'px'; el.style.top = P.y + 'px';
    if (rb) { const t = P.s < 1 ? 'scale(' + P.s + ')' : ''; rb.style.webkitTransformOrigin = rb.style.transformOrigin = '50% 0'; rb.style.webkitTransform = rb.style.transform = t; }
    const ww = w * P.s;
    this.bRect = [640 + P.dx - ww / 2 - 4, P.y, 640 + P.dx + ww / 2 + 4, P.y + h * P.s];
  }

  // kam se stuha vejde: výchozí slot nahoře (y 98), jinak posun do strany, zmenšení (≥ 70 %), nakonec pruh nad spodním panelem; nikdy přes karty nahoře ani spodní pruh
  _misto(w, h) {
    let O = []; try { O = this.obstFn ? this.obstFn() : []; } catch (e) { O = []; }
    for (const id in this.tagBox) { const b = this.tagBox[id]; if (b) O.push(b); }
    const hit = (r) => { for (let i = 0; i < O.length; i++) { const q = O[i]; if (r[0] < q[2] + 4 && r[2] > q[0] - 4 && r[1] < q[3] + 4 && r[3] > q[1] - 4) return true; } return false; };
    const tryAt = (y, s) => {
      const ww = w * s, hh = h * s;
      for (const d of [0, -40, 40, -80, 80, -140, 140, -200, 200, -280, 280, -360, 360, -440, 440, -520, 520]) {
        const x0 = 640 + d - ww / 2; if (x0 < 6 || x0 + ww > 1274) continue;
        if (!hit([x0, y, x0 + ww, y + hh])) return { dx: d, y, s };
      }
      return null;
    };
    for (const s of [1, 0.85, 0.7]) { const r = tryAt(112, s); if (r) return r; }
    for (const s of [1, 0.85, 0.7]) { const r = tryAt(Math.round(612 - h * s), s); if (r) return r; }
    return { dx: 0, y: 112, s: 0.85 };
  }

  _stuhaObr(hex) {
    const h = String(hex || '').toLowerCase();
    const c = /^#[0-9a-f]{6}$/.test(h) ? hexRGBlocal(h) : [224, 53, 43];
    const n = h === '#2f86dc' || (c[2] > c[0] + 40 && c[2] > 150) ? 'ui_stuha_modra' : lum(h) > 0.6 ? 'ui_stuha_zlata' : 'ui_stuha_cervena';
    return this.ok(n) ? n : null;
  }

  // 3-dílná stuha: pevné konce, natažený střed v obdélníku `text`; kreslí se do canvasu po vložení (_stuhaCanvas)
  // rozdělení hlášky na nadpis + podřádek: "Ježíšek přinesl dárek – Cecílie: cukrová hůl!" -> ["Ježíšek přinesl dárek!", "Cecílie · cukrová hůl"]
  _stuhaRozdel(txt) {
    const up = (s) => s.charAt(0).toUpperCase() + s.slice(1), lo = (s) => s.charAt(0).toLowerCase() + s.slice(1);
    const clean = (s) => s.replace(/[\s!.,;:]+$/, '').replace(/^[\s!.,;:]+/, '');
    const bit = (s) => clean(s).split(/\s*[:]\s+|\.\s+|!\s+|\s+a\s+(?=střílí|znovu)/).map(clean).filter((x) => x);
    let t = String(txt).replace(/\s+/g, ' ').trim(), m;
    if ((m = /^(.+?) [–-] (.+)$/.exec(t))) {
      const a = m[1], b = m[2];
      if (a.split(' ').length >= 3) { const d = b.replace(/:\s+/g, ' · ').replace(/[!.]+$/, ''); return [clean(a) + '!', d]; }
      const mm = /^([^!?]*[!?])\s*(.*)$/.exec(b);
      if (mm) { const rest = bit(mm[2]).map((x, i) => lo(x)); return [up(mm[1]), [a].concat(rest).join(' · ')]; }
      return [up(clean(b)) + (/[!?]$/.test(b) ? b.slice(-1) : ''), a];
    }
    if ((m = /^([^:!?]+):\s*(.+)$/.exec(t))) return [clean(m[1]) + '!', clean(m[2])];
    if ((m = /^([^!?]*[!?])\s+(.+)$/.exec(t))) return [m[1], bit(m[2]).join(' · ')];
    return [t, ''];
  }
  // rozlišení plátna stuhy: skutečný počet fyzických pixelů na návrhový pixel (4K TV), min. 2
  _q() { return Math.max(2, Math.min(4, Math.ceil((window.innerWidth / 1280) * (window.devicePixelRatio || 1)))); }
  _stuhaNova(txt, n, rozdel) {
    if (!this.mc) this.mc = document.createElement('canvas').getContext('2d');
    if (rozdel) return this._stuhaText(txt, n);
    const U = this.UI[n], k = 104 / U[1], T = U[2], L = Math.round(T[0] * k), R = Math.round((U[0] - T[0] - T[2]) * k), th = Math.round(T[3] * k), ty = Math.round(T[1] * k), q = this._q();
    let fs = Math.min(36, Math.round(th * 0.88));
    this.mc.font = '800 ' + fs + 'px "Baloo 2", "Trebuchet MS", system-ui, sans-serif';
    let tw = Math.ceil(this.mc.measureText(txt).width);
    const maxMid = 640;
    if (tw > maxMid) { fs = Math.max(22, Math.floor(fs * maxMid / tw)); this.mc.font = '800 ' + fs + 'px "Baloo 2", "Trebuchet MS", system-ui, sans-serif'; tw = Math.ceil(this.mc.measureText(txt).width); }
    const sh = Math.max(0, L - R), mid = Math.max(Math.round(T[2] * k), tw + 30 + sh), w = L + mid + R, h = Math.round(U[1] * k);
    return '<div class="rib3" style="width:' + w + 'px;height:' + h + 'px"><canvas data-n="' + n + '" data-l="' + L + '" data-r="' + R + '" data-w="' + w + '" data-h="' + h + '" data-q="' + q + '" width="' + w * q + '" height="' + h * q + '" style="width:' + w + 'px;height:' + h + 'px"></canvas>' +
      '<span class="ribt3" style="left:' + L + 'px;width:' + mid + 'px;box-sizing:border-box;padding-right:' + sh + 'px;top:' + (ty + 3) + 'px;height:' + th + 'px;line-height:' + th + 'px;font-size:' + fs + 'px">' + esc(txt) + '</span></div>';
  }
  // stuha události: JEDEN řádek (nadpis + podrobnost), výška 100 px, text 22–32 px; šířka se přizpůsobí, nikdy se nezalamuje
  _stuhaText(txt, n) {
    const mc = this.mc, U = this.UI[n], T = U[2], sp = n === 'ui_stuha_zlata' ? 'zl' : n === 'ui_stuha_modra' ? 'mo' : 'ce', q = this._q();
    const parts = this._stuhaRozdel(txt), hl = parts[0], dt = parts[1];
    const FF = '"Baloo 2", "Trebuchet MS", system-ui, sans-serif', MAXMID = 700;
    const k = 100 / U[1], L = Math.round(T[0] * k), R = Math.round((U[0] - T[0] - T[2]) * k);
    const mw = (s, fs, wt, ls) => { mc.font = wt + ' ' + fs + 'px ' + FF; return Math.ceil(mc.measureText(s).width + ls * s.length); };
    let hs = 32, dsz = 24;
    const need = () => mw(hl, hs, 700, 0.5) + (dt ? 22 + mw(dt, dsz, 600, 0.2) : 0) + 2 * (Math.round(hs * 0.5) + 14) + 28;
    for (; hs > 22 && need() > MAXMID; hs -= 1) dsz = Math.max(18, Math.round(hs * 0.76));
    dsz = Math.max(18, Math.round(hs * 0.76));
    const sh = Math.max(0, L - R), mid = Math.max(Math.round(T[2] * k), Math.min(MAXMID, need())) + sh;
    const w = L + mid + R, h = Math.round(U[1] * k), ty = Math.round((T[1] - 6) * k), th = Math.round((T[3] + 16) * k), sw = Math.round(hs * 0.5);
    const star = '<svg class="st" width="' + sw + '" height="' + sw + '" viewBox="0 0 20 20"><path d="M10 1 L12.4 7.6 L19 10 L12.4 12.4 L10 19 L7.6 12.4 L1 10 L7.6 7.6 Z" fill="#ffd45a" stroke="#22305a" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    return '<div class="rib3" style="width:' + w + 'px;height:' + h + 'px"><canvas data-n="' + n + '" data-l="' + L + '" data-r="' + R + '" data-w="' + w + '" data-h="' + h + '" data-q="' + q + '" width="' + w * q + '" height="' + h * q + '" style="width:' + w + 'px;height:' + h + 'px"></canvas>' +
      '<div class="ribt3 rt2 ' + sp + '" style="left:' + L + 'px;width:' + mid + 'px;box-sizing:border-box;padding-right:' + sh + 'px;top:' + ty + 'px;height:' + th + 'px"><div class="rh" style="font-size:' + hs + 'px;line-height:' + th + 'px">' + star + '<span class="r1">' + esc(hl) + '</span>' +
      (dt ? '<span class="r2" style="font-size:' + dsz + 'px">' + esc(dt) + '</span>' : '') + star + '</div></div></div>';
  }
  _stuhaCanvas(el) {
    const cv = el.querySelector('canvas[data-n]'); if (!cv) return;
    const n = cv.getAttribute('data-n'), im = this.img[n], U = this.UI[n], T = U[2];
    const L = +cv.getAttribute('data-l'), R = +cv.getAttribute('data-r'), w = +cv.getAttribute('data-w'), h = +cv.getAttribute('data-h'), q = +cv.getAttribute('data-q') || 2;
    const g = cv.getContext('2d'); g.scale(q, q);
    if (g.imageSmoothingQuality !== undefined) g.imageSmoothingQuality = 'high';
    const sR = T[0] + T[2];
    g.drawImage(im, 0, 0, T[0], U[1], 0, 0, L, h);
    g.drawImage(im, T[0], 0, T[2], U[1], L, 0, w - L - R, h);
    g.drawImage(im, sR, 0, U[0] - sR, U[1], w - R, 0, R, h);
  }

  // stuha: vlnitý pás s dvoutónovými cípy, stehem, sněhovou čepicí s rampouchy, cesmínou vlevo a zlatým zvonkem vpravo
  _stuha(txt, hex, tmavy) {
    if (!this.mc) this.mc = document.createElement('canvas').getContext('2d');
    const fs = Math.round(Math.max(26, Math.min(43, 43 * 24 / Math.max(24, txt.length))));
    this.mc.font = '800 ' + fs + 'px "Baloo 2", "Trebuchet MS", system-ui, sans-serif';
    const tw = Math.ceil(this.mc.measureText(txt).width), w = tw + 132, h = 56, m = 20, dk = shade(hex, 0.7), lt = shade(hex, 1.25);
    const top = (x) => +(6 + Math.sin(x / w * 6.283 * 1.5) * 2.2).toFixed(1), bot = (x) => +(h - 2 + Math.sin(x / w * 6.283 * 1.5) * 2.2).toFixed(1);
    let pt = 'M' + m + ' ' + top(m);
    for (let x = m + 10; x <= w - m; x += 10) pt += ' L' + x + ' ' + top(x);
    pt += ' L' + (w - m) + ' ' + top(w - m) + ' L' + (w - m) + ' ' + bot(w - m);
    for (let x = w - m - 10; x >= m; x -= 10) pt += ' L' + x + ' ' + bot(x);
    pt += ' L' + m + ' ' + bot(m) + ' Z';
    const tailL = 'M2 12 L' + (m + 8) + ' 12 L' + (m + 8) + ' ' + (h + 2) + ' L2 ' + (h + 2) + ' L12 ' + (h / 2 + 7) + ' Z', tailR = 'M' + (w - 2) + ' 12 L' + (w - m - 8) + ' 12 L' + (w - m - 8) + ' ' + (h + 2) + ' L' + (w - 2) + ' ' + (h + 2) + ' L' + (w - 12) + ' ' + (h / 2 + 7) + ' Z';
    const nb = Math.floor((w - 2 * m - 16) / 16);
    let cap = 'M' + (m + 8) + ' ' + (top(m + 8) + 2);
    for (let i = 0; i < nb; i++) { const x0 = m + 8 + i * 16; cap += ' Q' + (x0 + 8) + ' ' + (top(x0 + 8) - 9) + ' ' + (x0 + 16) + ' ' + (top(x0 + 16) + 2); }
    cap += ' L' + (m + 8 + nb * 16) + ' ' + (top(m + 8 + nb * 16) + 5);
    for (let i = nb; i > 0; i--) { const x0 = m + 8 + i * 16; cap += ' Q' + (x0 - 8) + ' ' + (top(x0 - 8) + 8) + ' ' + (x0 - 16) + ' ' + (top(x0 - 16) + 5); }
    cap += ' Z';
    let ric = ''; for (const f of [0.22, 0.5, 0.76]) { const x = Math.round(w * f); ric += '<path d="M' + (x - 3) + ' ' + (top(x) + 4) + ' L' + x + ' ' + (top(x) + 14) + ' L' + (x + 3) + ' ' + (top(x) + 4) + ' Z" fill="#fff" stroke="#22305a" stroke-width="1.2" stroke-linejoin="round"/>'; }
    const holly = '<g transform="translate(' + (m - 6) + ' ' + (h / 2 - 14) + ')"><path d="M0 10 L9 3 L14 11 L9 18 Z" fill="#2fa36a" stroke="#22305a" stroke-width="1.4" stroke-linejoin="round"/><path d="M8 13 L18 7 L20 16 L12 20 Z" fill="#1f7f55" stroke="#22305a" stroke-width="1.4" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.4" fill="#e0352b" stroke="#22305a" stroke-width="1.3"/><circle cx="6" cy="14" r="2.8" fill="#e0352b" stroke="#22305a" stroke-width="1.3"/></g>';
    const bell = '<g transform="translate(' + (w - m - 12) + ' ' + (h / 2 - 8) + ')"><path d="M1 14 Q2 3 8 3 Q14 3 15 14 Z" fill="#ffc93c" stroke="#22305a" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="15.5" r="2" fill="#7a4a26" stroke="#22305a" stroke-width="1"/></g>';
    return '<div class="rib2" style="width:' + w + 'px;height:' + (h + 10) + 'px"><svg width="' + w + '" height="' + (h + 10) + '" viewBox="0 0 ' + w + ' ' + (h + 10) + '">' +
      '<path d="' + tailL + '" fill="' + dk + '" stroke="#22305a" stroke-width="2.4" stroke-linejoin="round"/><path d="' + tailR + '" fill="' + dk + '" stroke="#22305a" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<path d="' + pt + '" transform="translate(3 4)" fill="rgba(34,48,90,.28)"/>' +
      '<path d="' + pt + '" fill="' + hex + '" stroke="#22305a" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M' + (m + 6) + ' ' + (top(m + 6) + 7) + ' L' + (w - m - 6) + ' ' + (top(w - m - 6) + 7) + ' L' + (w - m - 6) + ' ' + (bot(w - m - 6) - 5) + ' L' + (m + 6) + ' ' + (bot(m + 6) - 5) + ' Z" fill="none" stroke="' + lt + '" stroke-width="1.6" stroke-dasharray="5 4" opacity=".8"/>' +
      '<path d="' + cap + '" fill="#fff" stroke="#22305a" stroke-width="2" stroke-linejoin="round"/>' + ric + holly + bell + '</svg>' +
      '<span class="ribt2" style="font-size:' + fs + 'px;color:' + (tmavy ? '#22305a' : '#fff') + (tmavy ? '' : ';text-shadow:-2px -2px 0 #22305a,2px -2px 0 #22305a,-2px 2px 0 #22305a,2px 2px 0 #22305a,0 3px 0 #22305a,0 -2px 0 #22305a,-2px 0 0 #22305a,2px 0 0 #22305a') + '">' + esc(txt) + '</span></div>';
  }

  // ---- úvodní obrázek úrovně (celoobrazovkový, Ken Burns, pak prolnutí do scény) ----
  uvImg(n) {
    const U = this.uv; n = n | 0;
    if (n < 1 || n > 10) return null;
    if (U.imgs[n] !== undefined) return U.imgs[n];
    const im = new Image();
    im.onerror = () => { U.bad[n] = 1; };
    im.src = this.dir + '/uvod_' + (n < 10 ? '0' : '') + n + '.jpg';
    return (U.imgs[n] = im);
  }
  get uvodDrzi() { return this.uv.st === 1; }
  uvodPreskoc() { if (this.uv.st === 1) this.uv.t = Math.max(this.uv.t, this.uv.hold); }
  _uvodStart(d, n, pocet, jmeno) {
    const U = this.uv, im = this.uvImg(n);
    if (this.uvodOff || !im || U.bad[n] || !im.complete || !im.naturalWidth || !this.e.uvod) return false;
    const el = this.e.uvod;
    U.hold = this.rychle ? 0.5 : 3.2; U.fade = this.rychle ? 0.3 : 0.8; U.t = 0;
    el.innerHTML = '<div class="uvI"><img src="' + im.src + '" width="1280" height="720"></div><div class="uvB">' + this.tabule(n, pocet, jmeno).replace('<div id="hVeil"></div>', '') + '</div>';
    el.className = ''; el.style.display = 'block'; el.style.opacity = '1';
    el.style.webkitTransition = el.style.transition = 'none';
    void el.offsetWidth;
    el.className = 'on' + (this.rychle ? '' : ' kb');
    U.st = 1;
    this.e.kolo.style.visibility = 'hidden'; this.e.tags.style.visibility = 'hidden'; this.e.tah.style.visibility = 'hidden'; this.e.vitr.style.visibility = 'hidden';
    this.bannerClear(true); this.clearFloaters();
    return true;
  }
  _uvodKrok(dt) {
    const U = this.uv, el = this.e.uvod;
    U.t += Math.min(dt, 0.1);
    if (U.st === 1 && U.t >= U.hold) {
      U.st = 2; U.t = 0;
      this.e.kolo.style.visibility = 'visible'; this.e.tags.style.visibility = 'visible'; this.e.tah.style.visibility = 'visible'; this.e.vitr.style.visibility = 'visible';
      this.afterT = 0.5;
      const tr = 'opacity ' + U.fade + 's linear'; el.style.webkitTransition = tr; el.style.transition = tr; el.style.opacity = '0';
    } else if (U.st === 2 && U.t >= U.fade + 0.05) {
      U.st = 0; el.style.display = 'none'; el.innerHTML = ''; el.className = '';
    }
  }

  // úvodní tabule úrovně: dřevěná cedule na provazech, sněhová čepice s rampouchy, větvičky, hvězdičky postupu a lístek s nápovědou
  _intro(d, dt) {
    if (this.uv.st) { this._uvodKrok(dt); }
    const el = this.e.intro, hide = (on) => { const v = on ? 'hidden' : 'visible'; this.e.kolo.style.visibility = v; this.e.tags.style.visibility = v; this.e.tah.style.visibility = v; this.e.vitr.style.visibility = v; };
    if (this.afterT > 0) this.afterT -= Math.min(dt, 0.1);
    if (this.introT > 0) { this.introT -= dt; if (this.introT <= 0) { el.style.display = 'none'; hide(false); this.afterT = 0.5; } return; }
    if (d.faze !== 'hra') { this.c.introK = ''; return; }
    if (d.uroven == null && !d.urovenJmeno) return;
    const k = d.uroven + '|' + d.urovenJmeno;
    if (this.c.introK === k) return;
    this.c.introK = k;
    if (this._uvodStart(d, d.uroven, d.urovenPocet || 10, d.urovenJmeno || '')) return;
    el.innerHTML = this.tabule(d.uroven, d.urovenPocet || 10, d.urovenJmeno || '');
    el.style.display = 'block'; el.className = ''; void el.offsetWidth; el.className = 'go';
    hide(true); this.bannerClear(true); this.clearFloaters();
    this.introT = 2.0;
  }

  tabule(n, pocet, jmeno) {
    if (this.ok('ui_cedule')) return this.tabuleNova(n, pocet, jmeno);
    return this.tabuleStara(n, pocet, jmeno);
  }

  tabuleStara(n, pocet, jmeno) {
    const HINT = ['', 'Mírné kopce – lehký začátek', 'Kdo je nahoře, vidí všechny', 'Hluboké údolí mezi dvěma vrcholy', 'Led odráží šišky', 'Ze smrků padá sníh na hlavu', 'Skalní věže a hluboké škvíry', 'Komín chalupy dává dárek', 'Ledové věže a spousta kostek', 'Vítr se mění každý tah', 'Baňky a hvězda dávají dárky'];
    const fs = jmeno.length <= 12 ? 70 : Math.max(34, Math.round(70 * 12 / jmeno.length));
    let st = '';
    for (let i = 1; i <= pocet; i++) {
      const cur = i === n, done = i < n, r = cur ? 9 : 6;
      const pts = []; for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, q = k % 2 ? r * 0.45 : r; pts.push((Math.cos(a) * q).toFixed(1) + ',' + (Math.sin(a) * q).toFixed(1)); }
      st += '<svg width="' + (cur ? 22 : 16) + '" height="' + (cur ? 22 : 16) + '" viewBox="-11 -11 22 22"><polygon points="' + pts.join(' ') + '" fill="' + (done || cur ? '#ffc93c' : 'none') + '" stroke="' + (done || cur ? '#22305a' : 'rgba(34,48,90,.45)') + '" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    }
    const lane = (x) => '<svg class="lano" style="left:' + x + 'px" width="12" height="200" viewBox="0 0 12 200"><rect x="2" y="0" width="8" height="200" fill="#fff" stroke="#22305a" stroke-width="2"/><path d="M2 8 L10 0 M2 28 L10 20 M2 48 L10 40 M2 68 L10 60 M2 88 L10 80 M2 108 L10 100 M2 128 L10 120 M2 148 L10 140 M2 168 L10 160 M2 188 L10 180" stroke="#e0352b" stroke-width="4"/></svg>';
    let rampouchy = ''; for (let i = 0; i < 9; i++) { const x = 40 + i * 54 + (i % 2) * 8, h = 12 + (i * 7 % 10); rampouchy += '<path d="M' + (x - 5) + ' 20 L' + x + ' ' + (20 + h) + ' L' + (x + 5) + ' 20 Z" fill="#fff" stroke="#22305a" stroke-width="1.6" stroke-linejoin="round"/>'; }
    let hrbolky = 'M6 24 '; for (let i = 0; i < 10; i++) hrbolky += 'Q' + (6 + i * 49 + 24) + ' ' + (i % 2 ? -4 : -10) + ' ' + (6 + (i + 1) * 49) + ' 22 '; hrbolky += 'L496 30 L6 30 Z';
    const vetev = (tr) => '<g transform="' + tr + '"><path d="M0 0 Q14 6 30 -2" fill="none" stroke="#22305a" stroke-width="2.4"/><path d="M4 2 L0 -9 L12 -3 Z M14 4 L12 -8 L24 -2 Z M24 0 L26 -12 L34 -3 Z" fill="#2fa36a" stroke="#22305a" stroke-width="1.6" stroke-linejoin="round"/><circle cx="20" cy="6" r="4" fill="#e0352b" stroke="#22305a" stroke-width="1.5"/><circle cx="11" cy="9" r="3.4" fill="#e0352b" stroke="#22305a" stroke-width="1.5"/></g>';
    return '<div id="hVeil"></div><div id="hBrd">' +
      '<div class="plk"><svg width="507" height="200" viewBox="0 0 507 200"><rect x="3" y="26" width="501" height="170" rx="12" fill="#d7a96a" stroke="#22305a" stroke-width="3"/>' +
      '<rect x="6" y="29" width="495" height="52" rx="9" fill="#e9c58f"/><rect x="6" y="84" width="495" height="52" rx="0" fill="#e9c58f"/><rect x="6" y="139" width="495" height="54" rx="9" fill="#e9c58f"/>' +
      '<path d="M3 82 H504 M3 137 H504" stroke="#22305a" stroke-width="2"/>' +
      '<path d="M30 52 Q90 46 150 53 M250 66 Q320 60 400 67 M60 110 Q130 104 200 111 M300 124 Q380 118 470 125 M40 166 Q110 160 180 167 M280 178 Q360 172 440 179" fill="none" stroke="#b9793f" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="' + hrbolky + '" transform="translate(0 6)" fill="#fff" stroke="#22305a" stroke-width="2.4" stroke-linejoin="round"/>' + rampouchy.replace(/<path/g, '<path transform="translate(0 12)"') +
      vetev('translate(20 36) rotate(8)') + vetev('translate(487 36) scale(-1 1) rotate(8)') + '</svg>' +
      '<div class="tab">ÚROVEŇ ' + n + ' / ' + pocet + '</div><div class="nm" style="font-size:' + fs + 'px">' + esc(jmeno) + '</div><div class="hv">' + st + '</div></div>' +
      '<div class="hint">' + esc(HINT[n] || '') + '</div></div>';
  }

  // nová cedule: ui_cedule.png (věnec = číslo úrovně), záložka, jméno, hvězdy postupu, nápověda na štítku ui_stitek2.png
  tabuleNova(n, pocet, jmeno) {
    const HINT = ['', 'Mírné kopce – lehký začátek', 'Kdo je nahoře, vidí všechny', 'Hluboké údolí mezi dvěma vrcholy', 'Led odráží šišky', 'Ze smrků padá sníh na hlavu', 'Skalní věže a hluboké škvíry', 'Komín chalupy dává dárek', 'Ledové věže a spousta kostek', 'Vítr se mění každý tah', 'Baňky a hvězda dávají dárky'];
    const hint = n >= pocet ? 'Velké finále – ' + (HINT[n] || '').toLowerCase() : (HINT[n] || '');
    const k = 0.58, C = this.UI.ui_cedule, W = Math.round(C[0] * k), H = Math.round(C[1] * k), T = C[2], R = C[3];
    const tx = Math.round(T[0] * k), ty = Math.round(T[1] * k), tw = Math.round(T[2] * k), th = Math.round(T[3] * k);
    const nm = jmeno.length <= 12 ? 54 : Math.max(26, Math.round(54 * 12 / jmeno.length));
    const hf = Math.max(17, Math.min(24, Math.floor(tw / (hint.length * 0.52))));
    let st = '';
    for (let i = 1; i <= pocet; i++) {
      const cur = i === n, done = i < n, w = cur ? 40 : 28;
      st += '<img src="' + this.url('ui_hvezda') + '" width="' + w + '" height="' + Math.round(w * 464 / 486) + '" class="' + (cur ? 'cur' : done ? 'done' : 'fut') + '">';
    }
    const rc = Math.round(R[2] * k);
    return '<div id="hVeil"></div><div id="hBrd" class="nova" style="left:' + Math.round((1280 - W) / 2) + 'px;width:' + W + 'px">' +
      '<div class="lanoN" style="left:' + Math.round(W * 0.22) + 'px"></div><div class="lanoN" style="left:' + Math.round(W * 0.78) + 'px"></div>' +
      '<div class="plk" style="width:' + W + 'px;height:' + H + 'px"><img src="' + this.url('ui_cedule') + '" width="' + W + '" height="' + H + '">' +
      '<div class="kr" style="left:' + Math.round(R[0] * k) + 'px;top:' + Math.round(R[1] * k) + 'px;width:' + rc * 2 + 'px;height:' + rc * 2 + 'px;margin:-' + rc + 'px 0 0 -' + rc + 'px;line-height:' + rc * 2 + 'px;font-size:' + (n >= 10 ? 44 : 58) + 'px">' + n + '</div>' +
      '<div class="tx" style="left:' + tx + 'px;top:' + ty + 'px;width:' + tw + 'px;height:' + th + 'px">' +
      '<div class="tab">ÚROVEŇ ' + n + ' / ' + pocet + '</div>' +
      '<div class="nm" style="font-size:' + nm + 'px">' + esc(jmeno) + '</div><div class="hv">' + st + '</div><div class="ht" style="font-size:' + hf + 'px">' + esc(hint).replace(/ [–-] /g, '<i class="nd"></i>') + '</div></div></div></div>';
  }

  // d: {faze, kolo, vitr, naTahu, zbyva, hraci:[{pid,jmeno,hex,hat,cepice,zije,naTahu,robot,vyhry?,staty?:{zasahy,cepice,cile,zdi},obr?}], poradi:[pid], vitez, lide, lokalni, jePripojeno, uroven?, urovenJmeno?, urovenPocet?}
  update(d) {
    const dt = d.dt || 0.016;
    const lobby = d.faze === 'lobby', hra = d.faze === 'hra', konec = d.faze === 'konec';
    this.show(this.e.lobby, lobby, 'lobby');
    this.show(this.e.konec, konec, 'konec');
    this.show(this.e.kolo, hra, 'kolo0'); this.show(this.e.vitr, hra, 'vitr0'); this.show(this.e.tah, hra && !!d.naTahu, 'tah'); this.show(this.e.poradi, hra, 'por');
    this.show(this.e.tags, !konec, 'tags'); this.show(this.e.fl, !konec, 'fl');
    this.e.title.style.display = lobby ? 'block' : 'none';
    this.faze = d.faze;
    if (konec) { if (!this.c.kz) { this.c.kz = 1; this.bannerClear(true); this.clearFloaters(); } } else { this.c.kz = 0; this.c.burst = ''; }
    if (hra && d.naTahu !== this.c.nt) { const pr = this.c.nt; this.c.nt = d.naTahu; if (d.naTahu && pr !== d.naTahu) this.bannerClear(false); } // hláška o minulém tahu s novým hráčem mizí
    if (!hra) this.c.nt = null;
    if (d.uroven) { this.uvImg(d.uroven); if (!lobby) this.uvImg(d.uroven + 1); else { this.uvImg(d.uroven + 1); this.uvImg(d.uroven - 1); } }
    this._banner(dt); this._intro(d, dt); this._plovaky();
    this.show(this.e.stake, hra && (d.kolo | 0) >= DVOJ_OD, 'stake');
    if (hra) {
      const sk = (d.kolo | 0) >= SMRT_OD ? 2 : (d.kolo | 0) >= DVOJ_OD ? 1 : 0;
      if (this.c.sk !== sk) { this.c.sk = sk; this.e.stake.className = sk === 2 ? 'smrt' : 'dvoj'; this.e.stake.textContent = sk === 2 ? 'Poslední svíčka' : 'Zásah ×2'; }
      const kolo = '<span class="kl">' + (d.uroven != null ? 'Úroveň ' + esc(d.uroven) + '/' + (d.urovenPocet || 10) + ' · ' : '') + 'Kolo <b>' + esc(d.kolo) + '</b></span>';
      const nm = d.uroven != null && d.urovenJmeno ? '<span class="ln">' + esc(d.urovenJmeno) + '</span>' : '';
      this.set('kolo', this.e.kolo, kolo + nm + '<i class="orn bow"></i>', true);
      const v = d.vitr, mag = Math.abs(v);
      const dir = v >= 0 ? 1 : -1, step = mag < 0.04 ? 0 : mag < 0.35 ? 1 : mag < 0.7 ? 2 : 3;
      const storm = (d.kolo | 0) >= BOURKA_OD, key = 'v' + dir + step + (storm ? 's' : '');
      if (this.c.vitrK !== key) {
        const prvni = this.c.vitrK === undefined;
        this.c.vitrK = key;
        this.e.vitr.className = 'card' + (storm ? ' storm' : '');
        if (!prvni) { void this.e.vitr.offsetWidth; this.e.vitr.className += ' chg'; }
        const slovo = storm ? 'vánice' : ['bezvětří', 'slabý', 'střední', 'silný'][step];
        // větrný rukáv: pět vnořených článků, každý se natáčí o kousek víc než předchozí
        let inner = '';
        for (let k = 4; k >= 0; k--) {
          const w0 = 12 - k * 1.7, w1 = 12 - (k + 1) * 1.7, L = 10.5;
          inner = '<g id="sk' + k + '"><polygon points="0,' + (-w0) + ' ' + L + ',' + (-w1) + ' ' + L + ',' + w1 + ' 0,' + w0 + '" fill="' + (k % 2 ? '#ffffff' : '#e0352b') + '" stroke="' + INK + '" stroke-width="2" stroke-linejoin="round"/><g transform="translate(' + L + ',0)">' + inner + '</g></g>';
        }
        const sv = '<svg width="56" height="33" viewBox="0 0 110 64"><line x1="55" y1="62" x2="55" y2="10" stroke="' + INK + '" stroke-width="5" stroke-linecap="round"/><circle cx="55" cy="10" r="3.5" fill="' + INK + '"/><g id="sk">' + inner + '</g></svg>';
        this.e.vitr.innerHTML = sv + '<span class="vs">' + slovo + '</span><i class="orn sprig2"></i>';
        const q = (id) => this.e.vitr.querySelector('#' + id);
        this.sock = { root: q('sk'), seg: [0, 1, 2, 3, 4].map((k) => q('sk' + k)), dir, step, uhel: [84, 55, 26, 5][step] };
        this.sockT = 0;
      }
      this.sockT += dt; this.sockAcc = (this.sockAcc || 0) + dt;
      if (this.sock && this.sockAcc >= 1 / 15) {
        this.sockAcc = 0;
        const S = this.sock, t = this.sockT, st = S.step;
        const amp = [1.5, 3, 5, 7][st], fr = [0.7, 2.4, 3.4, 4.6][st], rip = [2, 5, 7, 9][st];
        S.root.setAttribute('transform', 'translate(55,11) scale(' + S.dir + ',1) rotate(' + (S.uhel + amp * Math.sin(t * fr) + amp * 0.4 * Math.sin(t * fr * 2.3)).toFixed(1) + ')');
        S.seg.forEach((g, k) => { g.setAttribute('transform', k ? 'rotate(' + (rip * Math.sin(t * fr * 1.6 - k * 0.9) * (st ? 1 : 0.6)).toFixed(1) + ')' : ''); });
      }
      const p = d.hraci.filter((h) => h.naTahu)[0];
      if (p) {
        this.set('tahChip', this.e.tahChip, medal(p.hex, p.portret, 'big'), true);
        this.set('tahJm', this.e.tahJm, esc(p.jmeno), true);
        const jl = (p.jmeno || '').length, fs = jl <= 8 ? 36 : Math.max(23, Math.round(36 * 8.6 / jl));
        if (this.c.jfs !== fs) { this.c.jfs = fs; this.e.tahJm.style.fontSize = fs + 'px'; }
        if (this.c.pcol !== p.hex) { this.c.pcol = p.hex; this.e.tahC.style.setProperty('--pc', p.hex); this.e.tahL.style.color = lum(p.hex) > 0.7 ? '#22305a' : p.hex; }
        const z = d.zbyva;
        if (this.tPid !== p.pid) { this.tPid = p.pid; this.tMax = z; const c = this.e.tahC; c.className = 'card'; void c.offsetWidth; c.className = 'card flip'; }
        if (z > this.tMax) this.tMax = z;
        this.set('cas', this.e.cas, z > 0 ? String(z) : '', false);
        const frac = this.tMax > 0 ? Math.max(0, Math.min(1, z / this.tMax)) : 0;
        const off = (157.08 * (1 - frac)).toFixed(1);
        if (this.c.ring !== off) { this.c.ring = off; this.e.ring.style.strokeDashoffset = off; }
        if (this.c.hod !== this.ok('ui_hodiny')) { this.c.hod = this.ok('ui_hodiny'); this.e.timer.className = (this.c.hod ? 'hod ' : '') + (this.c.hot ? 'hot' : ''); this.e.timer.style.backgroundImage = this.c.hod ? 'url(' + this.url('ui_hodiny') + ')' : ''; }
        const hot = z <= 10;
        if (this.c.hot !== hot) { this.c.hot = hot; this.e.timer.className = (this.c.hod ? 'hod ' : '') + (hot ? 'hot' : ''); }
      } else { this.tPid = null; }
      const key2 = d.hraci.map((h) => (h.portret ? 'P' : '') + h.pid + h.cepice + (h.naTahu ? 'T' : '') + (h.zije ? 1 : 0) + h.jmeno + (h.vyhry || 0) + (h.robot ? 'r' : '')).join('|') + '#' + d.poradi.join(',');
      if (this.c.por !== key2) {
        this.c.por = key2;
        const order = d.poradi.length ? d.poradi : d.hraci.map((h) => h.pid);
        const byId = {}; d.hraci.forEach((h) => { byId[h.pid] = h; });
        const n = order.length;
        const pw = Math.min(240, Math.floor(1220 / Math.max(1, n)) - 6);
        let html = '';
        order.forEach((pid) => {
          const h = byId[pid]; if (!h) return;
          const lost = this.prevCep[pid] != null && this.prevCep[pid] > h.cepice ? h.cepice : -1;
          this.prevCep[pid] = h.cepice;
          const hh = '<span class="hats">' + hatsHtml(h.cepice, h.hex, lost, n > 5 ? 12 : 16) + '</span>', nmH = '<b class="nm">' + esc(h.jmeno) + '</b>';
          html += '<div class="chip card' + (h.naTahu ? ' now' : '') + (h.zije ? '' : ' dead') + (n <= 5 ? ' big' : ' dens') + '" style="' + (n <= 5 ? 'min-width:150px' : 'width:' + pw + 'px') + '">' + medal(h.hex, h.portret) +
            (h.robot ? robotSvg(14).replace('class="rob"', 'class="rob rb"') : '') + (n <= 5 ? nmH + (h.vyhry > 0 ? '<span class="win">' + starSvg(13) + h.vyhry + '</span>' : '') + hh : '<span class="two">' + nmH + hh + '</span>' + (h.vyhry > 0 ? '<span class="win">' + starSvg(13) + h.vyhry + '</span>' : '')) + '</div>';
        });
        this.e.poradi.innerHTML = html;
      }
    }
    if (lobby) {
      const key3 = d.lide.map((l) => l.pid + l.jmeno + l.hex + (l.on ? 1 : 0)).join('|');
      if (this.c.lide !== key3) {
        this.c.lide = key3;
        let html = '';
        d.lide.forEach((l) => { html += '<div class="slot' + (l.on ? '' : ' off') + '" style="--pc:' + l.hex + '">' + medal(l.hex, l.portret, 'lob') + '<span class="sj">' + esc(l.jmeno) + '</span></div>'; });
        for (let i = d.lide.length; i < 8; i++) html += '<div class="slot volno"><span class="vk">+</span><span class="sj">volno</span></div>';
        this.e.seznam.innerHTML = html;
        this.e.pocet.textContent = d.lide.length + '/8';
      }
      const n = d.lide.length;
      this.set('nap', this.e.napoveda, n >= 2 ? 'Stiskni <b>OK</b> a hra začne' : n === 1 ? (d.boti === false ? 'Počítačoví soupeři jsou vypnutí.<br>Ať se připojí aspoň ještě jeden hráč' : 'Hraješ sám? Přidám ti tři soupeře.<br>Stiskni <b>OK</b> nebo Start v telefonu') : (d.tv === false ? 'Server není dostupný…' : 'Naskenuj kód mobilem a připoj se'), true);
      this.set('loc', this.e.local, d.lokalni ? 'Pozor: stránka běží na localhostu. Telefony potřebují adresu počítače v síti, např. http://192.168.x.x:8791/' : '', false);
    }
    if (konec) this._konec(d);
    this.set('off', this.e.off, d.jePripojeno === false ? 'Připojuji k serveru…' : '', false);
    this.show(this.e.off, d.jePripojeno === false, 'off');
  }

  _konec(d) {
    const G = (window.__hra && window.__hra.hra) || {};
    const finale = d.finale != null ? !!d.finale : !!G.finale;
    const sampionId = d.sampion != null ? d.sampion : G.sampion;
    if (!this.c.conf) {
      let c = '';
      for (let i = 0; i < 30; i++) {
        const x = (i * 97) % 1240 + 10, dl = ((i * 53) % 40) / 10, du = 5 + (i % 5);
        c += '<i class="cf" style="left:' + x + 'px;-webkit-animation-delay:-' + dl + 's;animation-delay:-' + dl + 's;-webkit-animation-duration:' + du + 's;animation-duration:' + du + 's">' + (i < 20 ? starSvg(14 + (i % 3) * 3) : '<span></span>') + '</i>';
      }
      this.e.conf.innerHTML = c; this.c.conf = 1;
    }
    const wid = finale ? sampionId : d.vitez;
    const w = d.hraci.filter((h) => h.pid === wid)[0];
    const pocet = d.urovenPocet || 10, n = d.uroven || 1;
    const head = (h, cls) => (h && h.portret ? '<span class="dot hd ' + cls + '" style="box-shadow:0 0 0 3px ' + h.hex + ',0 0 0 5px #22305a"><img src="' + esc(h.portret) + '"></span>' : '<span class="dot ' + cls + '" style="background:' + (h ? h.hex : '#fff') + ';border:3px solid #22305a"></span>');
    const nm = w ? w.jmeno : 'Remíza!';
    const remizisti = w ? [] : d.hraci.filter((h) => h.zije);
    const remizaZnak = '<span class="dot kh0 remiza" style="display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 35% 30%,#fff3b0,#ffc93c 70%,#e0a21a);border:3px solid #22305a">' + (this.ok('ui_hvezda') ? '<img src="' + this.url('ui_hvezda') + '" style="width:62%;height:auto;display:block">' : '<b style="font-size:40px;color:#22305a">&#9733;</b>') + '</span>';
    const nfs = nm.length <= 12 ? 60 : Math.max(28, Math.round(60 * 12 / nm.length));
    let top, ox = 640, oy = 230;
    if (finale) {
      const rib = this._stuhaObr('#ffc93c');
      const ribT = w ? 'ŠAMPION VÁNOC' : 'VÁNOČNÍ FINÁLE'; const ribH = rib ? this._stuhaNova(ribT, rib) : this._stuha(ribT, '#ffc93c', true);
      top = '<div class="kfin">' + ribH + '</div><div class="champ">' + (this.ok('ui_hvezda') ? '<img class="cst" src="' + this.url('ui_hvezda') + '" width="52" height="50">' : '') + (w ? head(w, 'cbig') : remizaZnak) + '<div class="cnm" style="font-size:' + nfs + 'px">' + esc(nm) + '</div></div>';
    } else {
      const k = 0.7, C = this.UI.ui_cedule, W = Math.round(C[0] * k), H = Math.round(C[1] * k), T = C[2], R = C[3];
      const rc = Math.round(R[2] * k), hr = rc - 2;
      let st = '';
      for (let i = 1; i <= pocet; i++) { const cur = i === n, done = i < n, ww = cur ? 40 : 28; st += '<img src="' + this.url('ui_hvezda') + '" width="' + ww + '" height="' + Math.round(ww * 464 / 486) + '" class="' + (cur ? 'cur' : done ? 'done' : 'fut') + '">'; }
      const sz = w && w.staty ? w.staty.zasahy : null;
      const ht = w ? (this.konecText ? this.konecText : this.limit ? 'Limit kol – nejvíc čepic' : 'Čepic zbývá ' + (w.cepice != null ? w.cepice : '–')) + (sz != null ? ' · sundáno ' + sz : '') : (remizisti.length > 1 ? (remizisti.length <= 3 ? 'Remizovali: ' + remizisti.map((h) => h.jmeno).join(', ') : 'Remíza – ' + remizisti.length + ' hráčů') : 'Nikdo nevyhrál');
      if (this.ok('ui_cedule')) {
        top = '<div class="kb" style="width:' + W + 'px;height:' + H + 'px"><img src="' + this.url('ui_cedule') + '" width="' + W + '" height="' + H + '">' +
          '<span class="kh" style="left:' + (Math.round(R[0] * k) - hr) + 'px;top:' + (Math.round(R[1] * k) - hr) + 'px;width:' + hr * 2 + 'px;height:' + hr * 2 + 'px">' + (w ? head(w, 'kh0') : remizaZnak) + '</span>' +
          '<div class="tx" style="left:' + Math.round(T[0] * k) + 'px;top:' + Math.round(T[1] * k) + 'px;width:' + Math.round(T[2] * k) + 'px;height:' + Math.round(T[3] * k) + 'px">' +
          '<div class="tab">' + (w ? 'HURÁ, VÝHRA!' : 'KONEC ÚROVNĚ ' + n + ' / ' + pocet) + '</div><div class="nm" style="font-size:' + nfs + 'px">' + esc(nm) + '</div><div class="hv">' + st + '</div><div class="ht">' + esc(ht) + '</div></div></div>';
      } else top = '<div class="kb0"><div class="lbl">Vítěz</div><div class="cnm" style="font-size:' + nfs + 'px">' + esc(nm) + '</div></div>';
    }
    if (this.c.kw !== top) { this.c.kw = top; this.e.kw.innerHTML = top; if (finale) this._stuhaCanvas(this.e.kw); }
    this.e.konec.className = finale ? 'fin' : '';
    // krátký prasknutí hvězdiček a vloček u vítěze (jen CSS, ~1,6 s)
    const bk = (finale ? 'F' : 'L') + wid + '|' + n + '|' + d.kolo;
    if (this.c.burst !== bk) {
      this.c.burst = bk;
      const ke = this.e.kw.querySelector('.kh, .cbig, .remiza');
      if (ke) { const ur = this.root.getBoundingClientRect(), sc = ur.width / 1280 || 1, r = ke.getBoundingClientRect(); ox = Math.round((r.left + r.width / 2 - ur.left) / sc); oy = Math.round((r.top + r.height / 2 - ur.top) / sc); }
      const cols = ['#ffc93c', '#ffffff', '#ff7a6e', '#7fd0ff', '#a6e86a'];
      let b = '<div class="bo" style="left:' + ox + 'px;top:' + oy + 'px">';
      for (let i = 0; i < 30; i++) {
        const a = i / 30 * 6.2832 + (i % 3) * 0.17, dist = 150 + (i * 37) % 250, dx = Math.round(Math.cos(a) * dist), dy = Math.round(Math.sin(a) * dist * 0.75 + 50), dl = ((i % 6) * 0.05).toFixed(2);
        b += '<i class="bp" style="--dx:' + dx + 'px;--dy:' + dy + 'px;-webkit-animation-delay:' + dl + 's;animation-delay:' + dl + 's">' + (i % 2 ? starSvg(14 + (i % 3) * 4, cols[i % 5]) : '<span style="background:' + cols[i % 5] + '"></span>') + '</i>';
      }
      this.e.burst.innerHTML = b + '</div>';
    }
    // tabulka: pořadí = vítěz, pak nejvíc zbylých čepic (finále: nejvíc výher), pak zásahy; stejné sloupce na konci úrovně i ve finále
    const zas = (h) => (h.staty && h.staty.zasahy) || 0;
    const rows = d.hraci.slice();
    rows.sort((a, b) => ((b.pid === wid ? 1 : 0) - (a.pid === wid ? 1 : 0)) || (finale ? (b.vyhry || 0) - (a.vyhry || 0) : (b.cepice || 0) - (a.cepice || 0)) || (zas(b) - zas(a)));
    const f = (v) => (v == null ? '–' : esc(v));
    const maTro = rows.some((h) => (h.trofeje || 0) > 0);
    const cols = ['Pořadí', 'Hráč', 'Sundané<br>čepice', 'Zásahy<br>cílů', 'Výhry'].concat(maTro ? [prasatkoIkona(18) + '<br>Trofeje'] : []);
    let t = '<table class="' + (rows.length > 6 ? 'dens' : '') + '"><tr>' + cols.map((c, i) => '<th' + (i === 0 ? ' class="rk"' : i === 1 ? ' class="n"' : '') + '>' + c + '</th>').join('') + '</tr>';
    rows.forEach((h, i) => {
      const s = h.staty || {}, vy = h.vyhry != null ? esc(h.vyhry) : '–';
      const cells = [f(s.zasahy), f(s.cile), vy];
      if (maTro) cells.push(h.trofeje ? '<span class="tro">' + prasatkoIkona(20) + '×' + esc(h.trofeje) + '</span>' : '–');
      t += '<tr' + (h.pid === wid ? ' class="w"' : '') + '><td class="rk"><b>' + (i + 1) + '.</b></td><td class="n">' + (finale && h.pid === wid && this.ok('ui_hvezda') ? '<img class="wst" src="' + this.url('ui_hvezda') + '" width="26" height="25">' : '') + medal(h.hex, h.portret, 'tb') + (h.robot ? robotSvg(13) : '') + '<b>' + esc(h.jmeno) + '</b>' + (finale ? '' : '<span class="rh">' + hatsHtml(h.cepice || 0, h.hex, -1, 13) + '</span>') + '</td>' + cells.map((c) => '<td>' + c + '</td>').join('') + '</tr>';
    });
    this.set('ktab', this.e.ktab, t + '</table>', true);
    const dalsi = d.uroven != null && !finale;
    this.set('kbtn', this.e.kbtn, dalsi ? 'Další úroveň ▶' : 'Hrát znovu ▶', false);
    this.set('kn', this.e.konecN, dalsi ? 'Pokračuj: <b>OK</b> na ovladači nebo v telefonu' : 'Hrát znovu: <b>OK</b> na ovladači nebo „Hrát znovu“ v telefonu', true);
  }

  // zpráva = stejná malovaná stuha jako ostatní události (barva podle obsahu, jednotný slot nahoře)
  toast(txt, sec, hex) {
    txt = String(txt || '');
    const c = hex || (/led|zmrz/i.test(txt) ? '#2f86dc' : /začíná|zvuk/i.test(txt) ? '#ffc93c' : '#e0352b');
    this.banner(txt, c, { keep: /začíná/i.test(txt), hold: Math.min(2.2, (sec || 1.6) * 0.8) });
  }

  // jmenovky nad zvířátky; list: [{pid, x, y, jmeno, hex, hat, cepice, vis, tah, robot}] v px návrhového prostoru
  tags(list) {
    const seen = {};
    for (const t of list) {
      seen[t.pid] = 1;
      let el = this.tagEls[t.pid];
      if (!el) {
        el = document.createElement('div'); el.className = 'tag card';
        this.e.tags.appendChild(el); this.tagEls[t.pid] = el; el._k = ''; el._c = t.cepice;
      }
      const k = (t.pod ? 'P' : '') + t.jmeno + t.hex + (t.tah ? 1 : 0) + t.cepice + (t.robot ? 'r' : '') + (t.dead ? 'd' : '');
      if (el._k !== k) {
        const lost = el._c > t.cepice ? t.cepice : -1;
        el._c = t.cepice; el._k = k;
        el.innerHTML = '<span class="ti">' + (t.robot ? robotSvg(11) : '') + '<span class="tn">' + esc(t.jmeno) + '</span><span class="th">' + hatsHtml(t.cepice, t.hex, lost, 13) + '</span></span>';
        el.className = 'tag card' + (t.tah ? ' tahtag' : '') + (t.dead ? ' mrtvy' : '') + (t.pod ? ' pod' : '');
        el.style.borderColor = ringOf(t.hex);
        el.style.display = 'block'; this.tagW[t.pid] = el.offsetWidth; el._v = 'block';
      }
      let vis = t.vis && t.usazen !== false && !t.dead ? 'block' : 'none'; // vypadlí hráči nemají jmenovku (jsou šedě ve spodním pruhu)
      const tw2 = (this.tagW[t.pid] || 100) / 2, bx = [t.x - tw2, t.y - 30 - (t.pod ? 7 : 0), t.x + tw2, t.y + (t.pod ? 0 : 7)];
      this.tagBox[t.pid] = vis === 'block' ? bx : null;
      const B = this.bRect; // schová se jen ta jmenovka, která by ležela pod stuhou
      if (vis === 'block' && B && this.bPh && bx[0] < B[2] && bx[2] > B[0] && bx[1] < B[3] && bx[3] > B[1]) vis = 'none';
      if (el._v !== vis) {
        el._v = vis; el.style.display = vis;
        const ti = el.firstChild;
        if (vis === 'block' && el._u === 0 && ti) { ti.className = 'ti'; void ti.offsetWidth; ti.className = 'ti popin'; }
      }
      el._u = t.usazen === false ? 0 : 1;
      if (el._pd !== t.pd) { el._pd = t.pd; const lim = Math.max(0, (this.tagW[t.pid] || 100) / 2 - 14); el.style.setProperty('--pd', Math.round(Math.max(-lim, Math.min(lim, t.pd || 0))) + 'px'); }
      const tr = 'translate(' + Math.round(t.x) + 'px,' + Math.round(t.y) + 'px) translate(-50%,-100%)';
      if (el._t !== tr) { el._t = tr; el.style.webkitTransform = tr; el.style.transform = tr; }
    }
    for (const id in this.tagEls) if (!seen[id]) { this.e.tags.removeChild(this.tagEls[id]); delete this.tagEls[id]; delete this.tagBox[id]; }
  }

  floater(x, y, txt, big) {
    if (this.faze !== 'hra' || this.blokuje) return;
    const el = document.createElement('div');
    el.className = 'floater' + (big ? ' fbig' : '');
    el.textContent = txt;
    el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px';
    this.e.fl.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 1900);
  }

  // plovoucí kartička s nakreslenou ikonou (žádné systémové emoji); y = spodní hrana kartičky těsně nad jmenovkou majitele,
  // pid = majitel (jeden plovák na hráče), vždy celá v obraze
  plovak(x, y, txt, ikona, hex, pid, ohex) {
    if (this.faze !== 'hra' || this.blokuje) return;
    if (pid && this.flOwn[pid] && this.flOwn[pid].el.parentNode) this.flOwn[pid].el.parentNode.removeChild(this.flOwn[pid].el);
    const el = document.createElement('div');
    el.className = 'floater fc';
    el.innerHTML = (ikona ? ikonaSvg(ikona, txt ? 24 : 34, hex) : '') + (txt ? '<span>' + esc(txt) + '</span>' : '');
    el.style.left = '0px'; el.style.top = '0px';
    if (ohex) { el.style.borderColor = ohex; el.style.setProperty('--oc', ohex); }
    this.e.fl.appendChild(el);
    const F = { el, pid, w: el.offsetWidth, h: el.offsetHeight, x, y, t: 0, seq: (this._flSeq = (this._flSeq || 0) + 1) };
    this._plovakPoloha(F);
    if (pid) this.flOwn[pid] = F;
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); if (pid && this.flOwn[pid] === F) delete this.flOwn[pid]; }, 1700);
  }
  // plovák drží nad majitelem (jmenovka/hlava), do obrazu a nikdy přes cizí jmenovku
  _plovakPoloha(F) {
    let x = F.x, y = F.y;
    if (F.pid && this.ownerFn) { const a = this.ownerFn(F.pid); if (a) { x = a[0]; y = a[1]; } }
    const w = F.w, h = F.h;
    x = Math.max(w / 2 + 16, Math.min(1280 - w / 2 - 16, x));
    for (let n = 0; n < 6; n++) {
      let hitB = null;
      for (const id in this.tagBox) { if (id === F.pid) continue; const b = this.tagBox[id]; if (b && x - w / 2 < b[2] && x + w / 2 > b[0] && y - h < b[3] && y > b[1] - 4) { hitB = b; break; } }
      if (!hitB) break; y = hitB[1] - 6;
    }
    // novější plovák se nikdy nekryje se starším (posune se nad něj)
    for (let n = 0; n < 4; n++) {
      let hit = null;
      for (const id in this.flOwn) { const G = this.flOwn[id]; if (G === F || !G.el.parentNode || G.seq > F.seq || G.px === undefined) continue; if (x - w / 2 < G.px + G.w / 2 + 4 && x + w / 2 > G.px - G.w / 2 - 4 && y - h < G.py + 4 && y > G.py - G.h - 4) { hit = G; break; } }
      if (!hit) break; y = hit.py - hit.h - 6;
    }
    y = Math.max(h + 104, Math.min(700, y));
    if (F.px !== Math.round(x) || F.py !== Math.round(y)) { F.px = Math.round(x); F.py = Math.round(y); F.el.style.left = F.px + 'px'; F.el.style.top = F.py + 'px'; }
  }
  _plovaky() { for (const id in this.flOwn) { const F = this.flOwn[id]; if (F.el.parentNode) this._plovakPoloha(F); } }
  clearFloaters() { this.e.fl.innerHTML = ''; this.flOwn = {}; }
}
