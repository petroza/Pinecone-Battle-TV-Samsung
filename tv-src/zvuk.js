// Zvuky: soubory z /zvuk/ (chybějící se tiše přeskočí), záložní WebAudio syntezátor a hudba z hudba.js.
import H from './hudba.js';
// zvukové efekty v /zvuk/ – predehrej() je dekóduje předem
const FX = ['dopad_snih', 'vybuch_snih', 'prak_vystrel', 'prak_natah', 'svist', 'bomba_vybuch', 'bomba_tik', 'led_prask', 'led_tristi', 'zmrznuti',
  'cepice', 'au', 'jasot', 'darek', 'zvonek', 'rolnicka', 'pernicek', 'kapr', 'prskavka', 'vitr', 'tik', 'klik'];
export class Zvuk {
  // ctxX: jen pro offline náhled (test/zvuky_nahled.mjs) – dodá OfflineAudioContext
  constructor(ctxX) {
    this.ctx = null; this.mute = false; this.master = null; this.nz = null; this.lastF = {}; this.hmusic = null; this.act = 0;
    if (!ctxX) { try { H.init(); } catch (e) { /* hudba je nepovinná */ } }
    try {
      const AC = ctxX ? null : (window.AudioContext || window.webkitAudioContext);
      if (AC || ctxX) {
        this.ctx = ctxX || new AC();
        this.master = this.ctx.createGain(); this.master.gain.value = 0.5;
        // lehký limiter: součet zvuků nikdy neořízne (hudba má vlastní kompresor)
        const cm = this.ctx.createDynamicsCompressor();
        cm.threshold.value = -10; cm.knee.value = 8; cm.ratio.value = 8; cm.attack.value = 0.003; cm.release.value = 0.15;
        this.master.connect(cm); cm.connect(this.ctx.destination);
        const n = this.ctx.sampleRate;
        const b = this.ctx.createBuffer(1, n, n), d = b.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        this.nz = b;
      }
    } catch (e) { this.ctx = null; }
  }
  // hudba: lobby nebo číslo úrovně (hudba.js přehrává předem vykreslené /hudba/*.wav, syntéza je záloha)
  hraj(kdo) {
    if (this.hmusic === kdo) return; this.hmusic = kdo;
    try { if (kdo === 'lobby') H.hraj('lobby'); else H.proUroven(kdo); } catch (e) { /* nic */ }
  }
  // v lobby dekóduj dopředu skladbu vybrané úrovně (TV ji dekóduje několik sekund)
  priprav(n) { try { H.priprav(n); } catch (e) { /* nic */ } }
  jingle(id) { try { if (!this.mute) H.jingle(id); } catch (e) { /* nic */ } }
  // zvukový soubor; stejný zvuk se nespustí dřív než za `min` s (ochrana před spamem u sérií výbuchů)
  soubor(name, vol, min) {
    if (this.mute) return;
    const now = Date.now(), m = (min === undefined ? 0.06 : min) * 1000;
    if (this.lastF[name] && now - this.lastF[name] < m) return;
    this.lastF[name] = now;
    // předem dekódovaný buffer (bez cuknutí); jinak záloha přes <audio>, ale ne během dekódování
    const b = this.fb && this.fb[name];
    if (b && this.ctx) {
      try {
        const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
        src.buffer = b; g.gain.value = vol || 0.6; src.connect(g); g.connect(this.fxOut || c.destination); src.start();
      } catch (e) { /* nic */ }
      return;
    }
    if (this.fload && this.fload[name]) return; // právě se dekóduje – raději ticho než sekání
    try { const a = new Audio('/zvuk/' + name + '.mp3'); a.volume = vol || 0.6; a.onerror = () => {}; const pr = a.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* nic */ }
  }
  // Petr 24. 12.: při dopadu se obraz cukal – <audio> se na Tizenu při každém přehrání načítá a dekóduje
  // v hlavním vlákně. Efekty proto jednou předem (po jednom, s pauzou) dekódujeme do WebAudio bufferů.
  predehrej() {
    if (this.fb || !this.ctx || typeof XMLHttpRequest === 'undefined') return;
    this.fb = {}; this.fload = {};
    // efekty jdou mimo kompresor (stejná hlasitost jako dřív u <audio>); ztlumení řeší fxOut
    this.fxOut = this.ctx.createGain(); this.fxOut.gain.value = this.mute ? 0 : 1; this.fxOut.connect(this.ctx.destination);
    const fronta = FX.slice(), c = this.ctx;
    const dalsi = () => {
      const n = fronta.shift(); if (!n) return;
      this.fload[n] = 1;
      const hotovo = () => { delete this.fload[n]; setTimeout(dalsi, 120); };
      const x = new XMLHttpRequest(); x.open('GET', '/zvuk/' + n + '.mp3'); x.responseType = 'arraybuffer';
      x.onload = () => {
        if (x.status !== 200) return hotovo();
        try {
          const p = c.decodeAudioData(x.response, (buf) => { this.fb[n] = buf; hotovo(); }, hotovo);
          if (p && p.catch) p.catch(() => {});
        } catch (e) { hotovo(); }
      };
      x.onerror = hotovo; x.send();
    };
    dalsi();
  }
  odemkni() { try { H.init(); } catch (e) { /* nic */ } if (this.ctx && this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) { /* nic */ } } }
  toggle() { this.mute = !this.mute; if (this.master) this.master.gain.value = this.mute ? 0 : 0.5; if (this.fxOut) this.fxOut.gain.value = this.mute ? 0 : 1; try { H.ticho(this.mute); } catch (e) { /* nic */ } return this.mute; }

  // stejný syntetický zvuk nejdřív za `min` s; vrací true, když smí zahrát
  lim(name, min) { const n = Date.now(); if (this.lastF['~' + name] && n - this.lastF['~' + name] < min * 1000) return false; this.lastF['~' + name] = n; return !this.mute; }
  tone(f0, f1, dur, type, vol, delay) {
    const c = this.ctx; if (!c || this.mute || this.act > 40) return;
    this.act++;
    const t = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.onended = () => { this.act--; }; o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  // att: náběh (s) – pro nafouknutí závanu; bez něj okamžitý začátek
  noise(dur, f0, f1, vol, delay, att) {
    const c = this.ctx; if (!c || this.mute || !this.nz || this.act > 40) return;
    this.act++;
    const t = c.currentTime + (delay || 0);
    const s = c.createBufferSource(); s.buffer = this.nz;
    const fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 0.9;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(50, f1), t + dur);
    const g = c.createGain();
    if (att) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + att); } else g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.onended = () => { this.act--; }; s.connect(fl); fl.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur + 0.02);
  }
  natah() { this.tone(180, 520, 0.28, 'triangle', 0.18); }
  vystrel() { this.tone(520, 160, 0.18, 'triangle', 0.2); this.noise(0.5, 600, 2400, 0.25, 0.03); }
  plop(r) { const k = r || 5; this.tone(160 - k * 4, 50, 0.22, 'sine', 0.55); this.noise(0.25, 1400, 300, 0.35); }
  odraz() { this.tone(300, 520, 0.08, 'square', 0.1); }
  klobouk() { this.tone(900, 260, 0.14, 'sine', 0.4); this.tone(1400, 500, 0.1, 'triangle', 0.2, 0.05); }
  zasyp() { this.noise(0.6, 900, 120, 0.4); this.tone(90, 40, 0.5, 'sine', 0.4); }
  tik() { this.tone(1200, 1200, 0.05, 'square', 0.08); }
  natahu() { this.tone(660, 880, 0.16, 'triangle', 0.18); this.tone(880, 1320, 0.2, 'triangle', 0.14, 0.12); }
  cinkot() { [1318, 1568, 1976, 2349].forEach((f, i) => this.tone(f, f, 0.5, 'sine', 0.16, i * 0.09)); }
  dar() { this.cinkot(); }
  sanky() { for (let i = 0; i < 7; i++) this.tone(2200 + (i % 3) * 300, 2200 + (i % 3) * 300, 0.12, 'triangle', 0.07, i * 0.17); }
  join() { this.tone(520, 780, 0.12, 'triangle', 0.2); this.tone(780, 1040, 0.14, 'triangle', 0.16, 0.1); }
  fanfara() { [523, 659, 784, 1047, 784, 1047, 1318].forEach((f, i) => this.tone(f, f, 0.3, 'triangle', 0.22, i * 0.15)); }
  prask() { this.noise(0.3, 2200, 500, 0.3); this.tone(220, 90, 0.15, 'sine', 0.25); }
  led() { this.noise(0.18, 5000, 1800, 0.22); [2637, 3136, 2093].forEach((f, i) => this.tone(f, f * 0.9, 0.2, 'triangle', 0.1, i * 0.04)); }
  buch() { this.tone(110, 35, 0.35, 'sine', 0.5); this.noise(0.2, 900, 200, 0.2); }
  smajl() { this.tone(700, 1100, 0.1, 'sine', 0.2); }

  // ---- nové zvuky (noc 22. 12.); všechno krátké, tiché a bez dlouhých ocasů
  snehWhoosh() { this.noise(0.4, 450, 1700, 0.4, 0, 0.12); }                       // sněhová koule letí
  snehPouf() { this.noise(0.24, 1800, 380, 0.3); this.tone(150, 60, 0.2, 'sine', 0.3); } // měkký dopad
  vlockaStopa() { [2093, 2637, 3136, 3951].forEach((f, i) => this.tone(f, f, 0.22, 'sine', 0.08, i * 0.06)); } // let kouzelné vločky
  vlockaSkrz() { [4186, 3520, 5274, 4699, 6272].forEach((f, i) => { this.tone(f, f * 0.99, 0.16, 'sine', 0.07, i * 0.035); this.tone(f * 1.5, f * 1.5, 0.1, 'triangle', 0.025, i * 0.035); }); } // sklenné cinknutí zdí
  uhliDopad() {
    this.tone(95, 40, 0.3, 'sine', 0.55); this.noise(0.14, 520, 150, 0.4); this.noise(0.4, 750, 200, 0.18, 0.05);
    [0.1, 0.17, 0.26, 0.31, 0.43].forEach((d, i) => this.noise(0.03, 2800 + i * 400, 1800, 0.12, d)); // praskání
  }
  uhliPal() { this.tone(110, 70, 0.22, 'triangle', 0.3); this.noise(0.25, 300, 150, 0.2); }      // těžká koule odchází
  prasatkoOink() { this.tone(620, 1000, 0.09, 'sine', 0.16); this.tone(1240, 2000, 0.09, 'triangle', 0.04); this.tone(900, 520, 0.13, 'sine', 0.15, 0.1); this.tone(1800, 1040, 0.13, 'triangle', 0.03, 0.1); }
  prasatkoBoing() { this.tone(240, 760, 0.24, 'sine', 0.22); this.tone(480, 1500, 0.2, 'triangle', 0.07); this.tone(300, 620, 0.12, 'sine', 0.1, 0.22); }
  prasatkoPryc() { [3136, 2637, 2093, 1568].forEach((f, i) => this.tone(f, f * 0.96, 0.28, 'sine', 0.075 - i * 0.015, i * 0.08)); }
  vanice() { this.noise(2.0, 260, 1000, 0.5, 0, 0.8); this.noise(1.6, 700, 300, 0.25, 0.3, 0.7); } // závan větru (nafoukne se a odezní)
  dvojPop() { this.tone(950, 320, 0.07, 'sine', 0.2); this.noise(0.05, 3200, 1500, 0.1); this.tone(1150, 380, 0.07, 'sine', 0.18, 0.11); this.noise(0.05, 3400, 1600, 0.09, 0.11); }
  stranka() { this.noise(0.5, 320, 1500, 0.28, 0, 0.18); this.tone(330, 520, 0.3, 'sine', 0.05); }   // úvodní tabule úrovně
  pop() { if (this.lim('pop', 0.25)) this.tone(720, 520, 0.05, 'sine', 0.05); }                  // pruhy a tlačítka, jen šeptem
}
