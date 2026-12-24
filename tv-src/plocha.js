// Canvas 2D vykreslování ve stylu staré pohlednice: cachované vrstvy (pozadí, terén), sprity, efekty, sněžení, papírový rámeček.
import { N, DX, W as SVET, heightAt, slopeAt, dnoVody, vodniHladina, vodniRozsah } from './fyzika.js';
import { BS } from './bloky.js';
import { fitK } from './jmenovky.js';
import { postavStrom, spriteSvetel, zavej } from './strom.js';
import { INK, SNIH, PAPIR, mkCanvas, texTile, multiplyTex, rrect, fbPozadi, fbOblaky, palUroven } from './kresba.js';

export const QUAL = { tv: { w: 960, min: 960, flakes: 24 }, nizka: { w: 1280, flakes: 30 }, stredni: { w: 1920, flakes: 70 }, vysoka: { w: 3840, flakes: 90 } };
const VYSKA_POSTAVY = 9; // výška zvířátka ve světových jednotkách
const DELKA_SISKY = { n: 3.8, g: 4.4, c: 4.4, h: 4.2, j: 4.4, i: 4.6, s: 4.4, b: 4.9, o: 7.2, z: 4.4, r: 4.4, m: 4.4, q: 3.1, x: 4.6, y: 2.6, a: 2.8, k: 3.6, p: 4.1 };
const PORADI_SISEK = 'sbozrm';
// svět je zvednutý, aby spodní pruh pořadí nezakrýval hřiště: svět y = 0 leží LIFT_U nad spodním okrajem plátna
export const LIFT_U = 11;
const RYB_H = 3;
const CIL_VYSKA = { hvezda: 3.8, banka: 2.4, darek: 4.6, snehulak: 10.2, krmelec: 6.6, stromek: 9.6, zvonek: 3.2 };

// výška usazení stromu: nejnižší povrch pod patou (±1,5 u) mínus ponor 0,3 u
// patka stromu: nejnižší terén pod celou šířkou kmene/koruny (±max(1,5; 0,2·výška)), ponor 0,3 u – strom nikdy nevisí přes hranu
function padSed(h, x, v) { const hw = Math.max(1.5, 0.2 * (v || 10)); let m = Math.min(heightAt(h, x - hw), heightAt(h, x + hw)); for (let d = -hw; d <= hw + 0.01; d += 0.5) m = Math.min(m, heightAt(h, x + d)); return m - 0.3; }
export class Plocha {
  constructor(canvas, spr, q, stageW) {
    this.cv = canvas; this.g = canvas.getContext('2d');
    this.spr = spr;
    this.q = 'stredni';
    this.t = 0;
    this.h = null; this.h0 = null; this.dekor = [];
    this.jez = null; this.ruiny = []; this.parts = []; this.jisk = []; this.tyc = []; this.kr = []; this.hats = []; this.bursts = []; this.trail = []; this.hatch = []; this.shardy = [];
    this.zoom = 0; this.shake = 0; this.flash = 0; this.flakes = []; this.flakeT = 0;
    this.msSum = 0; this.msN = 0; this.msAvg = 0;
    this.sprVer = -1;
    this.k = 1; this.liftU = LIFT_U; this.mista = []; this.cileU = [];
    this.stormTo = 0; this.stormK = 0; this.stormFl = []; this.stormCv = null; this.vigCv = null;
    this.setQuality(q, stageW);
  }

  setQuality(q, stageW) {
    if (!QUAL[q]) q = 'stredni';
    this.q = q;
    // skutečná šířka displeje v pixelech (CSS šířka scény × devicePixelRatio); plátno se kreslí v ní, nejvýš do stropu kvality
    const dpr = window.devicePixelRatio || 1, nativ = Math.round((stageW || 1280) * dpr);
    let w = Math.min(QUAL[q].w || 3840, Math.max(QUAL[q].min || 1280, nativ));
    w = Math.round(w / 16) * 16;
    this.W = w; this.H = Math.round((w * 9) / 16); this.S = w / SVET;
    this.cv.width = this.W; this.cv.height = this.H;
    this.spr.setPpu(this.S * 0.8);
    this.bg = mkCanvas(this.W, this.H); this.ter = mkCanvas(this.W, this.H);
    this.tex = this.tex || texTile(256);
    this.zr = {}; this.zrNew = {}; this.cloudX = 0; this.cloudCv = null; this.blokT = {}; this.pops = []; this.saze = []; this.ppop = null; this.pskok = null; this.pstart = -9; this.treeCv = null; this.svetSpr = null; this.zareCv = null; this.stormCv = null; this.vigCv = null;
    this.pal = this.pal || palUroven(2); this.pevny = this.pevny || null; this.objekty = this.objekty || []; this.led = this.led || []; this.tree = null; this.ruiny = this.ruiny || [];
    this.bgDirty = true; this.terDirty = true;
    this.nFlakes = QUAL[q].flakes;
    this.buildFlakes();
    this.flakes = [];
    const n = this.nFlakes;
    for (let i = 0; i < n; i++) {
      const c = i < n * 0.45 ? 0 : i < n * 0.85 ? 1 : 2;
      this.flakes.push({ x: Math.random() * 170 - 5, y: Math.random() * 95, c, d: (Math.random() * 4) | 0, s: Math.random() * 6.28, v: 0.8 + Math.random() * 0.4 });
    }
  }

  // sněhové vločky: hvězdičky bez obrysu, 4 vzory x 3 velikosti x 3 předotočené varianty x 2 barvy (bílá na obloze, bledě modrá nad sněhem)
  buildFlakes() {
    const S = this.S, sizes = [0.7, 1.1, 1.5], out = [];
    for (let c = 0; c < 3; c++) {
      const px = Math.max(c === 2 ? 14 : c === 1 ? 9 : 6, Math.round(sizes[c] * S)), pair = [];
      for (let col = 0; col < 2; col++) {
        const row = [];
        for (let d = 0; d < 4; d++) {
          const vs = [];
          for (let v = 0; v < 3; v++) {
            const cv = mkCanvas(px + 4, px + 4), g = cv.getContext('2d'), R = px / 2;
            g.translate((px + 4) / 2, (px + 4) / 2); g.rotate(v * 0.35 + d * 0.2); g.lineCap = 'round';
            g.strokeStyle = col ? '#c3daf4' : '#ffffff'; g.fillStyle = g.strokeStyle; g.lineWidth = Math.max(1.1, px * (c === 0 ? 0.16 : 0.1)); g.beginPath();
            for (let k = 0; k < 6; k++) {
              g.save(); g.rotate(k * Math.PI / 3);
              g.moveTo(0, 0); g.lineTo(R, 0);
              if (c > 0) {
                const br = d === 3 ? [0.35, 0.6, 0.8] : d === 1 ? [0.5] : [0.4, 0.7];
                for (let b = 0; b < br.length; b++) { const x = R * br[b], l = R * (d === 3 ? 0.2 : 0.32) * (1.1 - br[b] * 0.5); g.moveTo(x, 0); g.lineTo(x + l * 0.7, l); g.moveTo(x, 0); g.lineTo(x + l * 0.7, -l); }
              }
              g.restore();
            }
            g.stroke();
            vs.push(cv);
          }
          row.push(vs);
        }
        pair.push(row);
      }
      out.push(pair);
    }
    this.flakeImg = out;
  }

  // prostředí úrovně: paleta oblohy, pevné jádro, objekty, led
  setProstredi(n, u, pevny) {
    this.pal = palUroven(n); this.padS = {}; this.pevny = pevny || null; this.objekty = (u && u.objekty) || []; this.led = (u && u.led) || [];
    this.mista = (u && u.mista) || []; this.cileU = (u && u.cile) || [];
    this.rb = this.objekty.find((o) => o.typ === 'rybnik') || null; this.vodaL = null; this.vodaMin = null; this.vodaRate = 0;
    this.uroven = n; this.treeCv = null; this.tree = null; this.svetSpr = null; this.ruiny = [];
    this.fitWorld();
    this.bgDirty = true; this.terDirty = true;
  }

  // měřítko světa tak, aby nejvyšší věci (vrchol, hvězda) nelezly pod horní HUD (banner na tahu uprostřed, chip a vítr v rozích)
  fitWorld() { this.k = fitK(this.h, this.pevny, this.objekty, this.cileU, this.mista); }
  // svět -> návrhový prostor HUD 1280×720 (stejná transformace jako plátno)
  dx(x) { return 640 + (x * 8 - 640) * this.k; }
  dy(y) { return 720 - this.liftU * 8 - y * 8 * this.k; }
  setTerrain(h, h0) { this.h = h; this.h0 = h0; this.terDirty = true; }
  setDekor(list) { this.padS = {}; this.dekor = (list || []).map((d) => ({ typ: d.typ, x: d.x, v: d.v, pol: d.pol || 3, y0: this.h ? heightAt(this.h, d.x) : 0 })); this.terDirty = true; }

  // ---- vrstvy ----
  buildFrame() {
    const W = this.W, H = this.H, b = Math.round(W * 26 / 1920), rad = Math.round(W * 30 / 1920), k = H / 1080;
    const c = mkCanvas(W, H), g = c.getContext('2d');
    g.fillStyle = PAPIR; g.fillRect(0, 0, W, H);
    multiplyTex(g, this.tex, W, H, 0.10);
    g.globalCompositeOperation = 'destination-out';
    rrect(g, b, b, W - 2 * b, H - 2 * b, rad); g.fill();
    g.globalCompositeOperation = 'source-over';
    // vnitřní stín okna: nahoře a vlevo 6 px, alfa 0.18
    const sh = Math.max(3, Math.round(6 * k));
    let gr = g.createLinearGradient(0, b, 0, b + sh); gr.addColorStop(0, 'rgba(34,48,90,0.18)'); gr.addColorStop(1, 'rgba(34,48,90,0)');
    g.fillStyle = gr; g.fillRect(b + rad * 0.3, b, W - 2 * b - rad * 0.6, sh);
    gr = g.createLinearGradient(b, 0, b + sh, 0); gr.addColorStop(0, 'rgba(34,48,90,0.18)'); gr.addColorStop(1, 'rgba(34,48,90,0)');
    g.fillStyle = gr; g.fillRect(b, b + rad * 0.3, sh, H - 2 * b - rad * 0.6);
    rrect(g, b, b, W - 2 * b, H - 2 * b, rad); g.lineWidth = Math.max(1.5, 3 * k); g.strokeStyle = INK; g.stroke();
    this.fr = c; this.frB = 0;
  }

  buildBg() {
    const g = this.bg.getContext('2d'), W = this.W, H = this.H;
    const den = this.pal.nebe === 'den', im = den ? null : this.spr.pozadi(this.pal.nebe);
    if (im && im.naturalWidth) {
      const k = Math.max(W / im.naturalWidth, H / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
      g.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
      let lo = 1e9; if (this.h) for (let i = 8; i < N - 8; i += 4) lo = Math.min(lo, this.h[i]); if (lo > 1e8) lo = 8;
      const yy = (u) => H - (this.liftU + u * this.k) * this.S, gr = g.createLinearGradient(0, yy(lo + 14), 0, yy(lo));
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(150,170,230,0.35)');
      g.fillStyle = gr; g.fillRect(0, yy(lo + 14), W, H - yy(lo + 14));
      this.cloudCv = null;
      if (this.pal.hreben) g.drawImage(fbPozadi(W, H, this.pal, { k: this.k, lift: this.liftU, prekryv: true, wallTop: this.wallTop() }), 0, 0); // hřebeny, smrčky a hvězdy přes obrázek noci
    } else { g.drawImage(fbPozadi(W, H, this.pal, { k: this.k, lift: this.liftU, wallTop: this.wallTop() }), 0, 0); this.cloudCv = this.pal.nebe === 'den' ? fbOblaky(W, H) : null; }
    multiplyTex(g, this.tex, W, H, 0.07);
    this.bgDirty = false; this.sprVer = this.spr.ver;
  }

  // noční sníh: hloubka místo jedné fialové desky – tmavnutí do hloubky, vrstvené závěje, měsíční světlo a stín na svazích, třpyt
  nocHloubka(g, hb, bs, step) {
    const S = this.S, W = this.W, H = this.H, pal = this.pal;
    const gd = g.createLinearGradient(0, H * 0.28, 0, H); gd.addColorStop(0, 'rgba(120,140,225,0)'); gd.addColorStop(0.55, 'rgba(84,104,200,0.32)'); gd.addColorStop(1, 'rgba(46,60,150,0.62)');
    g.fillStyle = gd; g.fillRect(0, 0, W, H);
    // závěje: 4 vlnité vrstvy pod povrchem, střídavě světlejší a tmavší, každá se světlou horní hranou
    const L = [[5.5, 'rgba(214,224,250,0.5)', 0.5, 0.0], [12, 'rgba(120,140,222,0.42)', 0.9, 1.7], [20, 'rgba(178,194,244,0.34)', 1.1, 3.1], [30, 'rgba(70,88,180,0.34)', 1.4, 4.4]];
    for (const q of L) {
      const y = (i) => Math.min(hb[i] - q[0], bs[i] - q[0] * 0.45) - q[2] * Math.sin(i * DX * 0.21 + q[3]) - q[2] * 0.6 * Math.sin(i * DX * 0.57 + q[3] * 2);
      g.beginPath(); g.moveTo(0, H); for (let i = 0; i < N; i += 2) g.lineTo(i * DX * S, H - y(i) * S); g.lineTo((N - 1) * DX * S, H - y(N - 1) * S); g.lineTo(W, H); g.closePath(); g.fillStyle = q[1]; g.fill();
      g.beginPath(); for (let i = 0; i < N; i += 2) { const X = i * DX * S, Y = H - y(i) * S; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }
      g.strokeStyle = 'rgba(235,242,255,0.38)'; g.lineWidth = Math.max(1, 0.16 * S); g.stroke();
    }
    // měsíc vpravo nahoře: svahy sklopené doprava jsou osvětlené (světlý pás pod hranou), sklopené doleva v modrém stínu.
    // Každý pás je JEDEN vyhlazený polygon s plynule se měnící tloušťkou (žádné sloupce, žádné schody ani pruhy)
    const tl = new Float32Array(N), ts = new Float32Array(N);
    for (let i = 3; i < N - 3; i++) { const sl = (hb[i + 3] - hb[i - 3]) / (6 * DX), a = Math.min(1, Math.abs(sl) / 1.1); if (sl < 0) tl[i] = 5.5 * a; else ts[i] = 5.5 * a; }
    const hlad = (t) => { const o = new Float32Array(N), R = Math.round(1.6 / DX); for (let i = 0; i < N; i++) { let q = 0, c = 0; for (let j = -R; j <= R; j++) { const k = i + j; if (k >= 0 && k < N) { q += t[k]; c++; } } o[i] = q / c; } return o; };
    for (const q of [[hlad(hlad(tl)), 'rgba(255,255,255,0.78)'], [hlad(hlad(ts)), 'rgba(58,78,176,0.5)']]) {
      const t = q[0]; g.fillStyle = q[1];
      let i = 0;
      while (i < N) {
        if (t[i] < 0.12) { i++; continue; }
        let j = i; while (j < N && t[j] >= 0.12) j++;
        g.beginPath();
        for (let k = i; k < j; k++) { const X = k * DX * S, Y = H - hb[k] * S; if (k === i) g.moveTo(X, Y); else g.lineTo(X, Y); }
        for (let k = j - 1; k >= i; k--) g.lineTo(k * DX * S, H - (hb[k] - t[k]) * S);
        g.closePath(); g.fill();
        i = j;
      }
    }
    // sněhový třpyt: čtyřcípé jiskřičky u povrchu a níž řídčeji
    let sd = 12345; const rn = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; };
    g.fillStyle = '#ffffff';
    for (let n = 0; n < 130; n++) {
      const x = rn() * 160, i = Math.min(N - 1, Math.round(x / DX)), d = 0.4 + rn() * rn() * 20, k = (0.1 + rn() * 0.2) * S, X = x * S, Y = H - (hb[i] - d) * S;
      g.globalAlpha = 0.35 + 0.5 * (1 - d / 20.5);
      g.beginPath(); g.moveTo(X - k, Y); g.lineTo(X, Y - k * 0.3); g.lineTo(X + k, Y); g.lineTo(X, Y + k * 0.3); g.moveTo(X, Y - k); g.lineTo(X + k * 0.3, Y); g.lineTo(X, Y + k); g.lineTo(X - k * 0.3, Y); g.fill();
    }
    g.globalAlpha = 1;
  }

  // výška koruny zdi sněhové pevnosti v pozadí: nad většinou terénu (75. percentil + 4 u), ale věže ještě pod horním HUD
  wallTop() {
    if (!this.h) return 36;
    const a = []; for (let i = 8; i < N - 8; i += 4) a.push(this.h[i]);
    a.sort((x, y) => x - y);
    return Math.max(32, Math.min(42, a[Math.floor(a.length * 0.75)] + 4));
  }

  hy(x) { return this.H - heightAt(this.h, x) * this.S; }

  buildTerrain() {
    const g = this.ter.getContext('2d'), S = this.S, W = this.W, H = this.H, h = this.h;
    this.terBuild = (this.terBuild || 0) + 1;
    g.clearRect(0, 0, W, H);
    g.lineJoin = 'round'; g.lineCap = 'round';
    const step = (this.q === 'nizka' || this.q === 'tv') ? 2 : 1;
    if (this.rb) {
      const nl = vodniHladina(h, this.rb, this.vodaMin === null ? undefined : this.vodaMin);
      if (this.vodaL === null) { this.vodaL = nl; this.vodaMin = nl; }
      else if (nl < this.vodaMin - 1e-3) { this.vodaMin = nl; this.vodaRate = Math.max(0.5, this.vodaL - nl) / 1.0; }
    }
    // vyhlazená výška (3 vzorky) pro vykreslení, žádné jednosloupcové hroty
    let hb = new Float32Array(N);
    for (let i = 0; i < N; i++) hb[i] = (h[Math.max(0, i - 1)] + h[i] * 2 + h[Math.min(N - 1, i + 1)]) * 0.25;
    this.hb = hb;
    const body = () => { g.beginPath(); g.moveTo(0, H); for (let i = 0; i < N; i += step) g.lineTo(i * DX * S, H - hb[i] * S); g.lineTo(W, H - hb[N - 1] * S); g.lineTo(W, H); g.closePath(); };
    // vržený stín terénu na pozadí
    g.save(); g.translate(0.30 * S, 0.45 * S); body(); g.fillStyle = 'rgba(34,48,90,0.16)'; g.fill(); g.restore();
    const noc = this.pal.nebe === 'noc', snih = noc ? this.pal.sC : SNIH, stin = noc ? this.pal.sC : this.pal.sA;
    body(); g.fillStyle = snih; g.fill();
    g.save(); body(); g.clip();
    if (noc) { // horní pláty sněhu světlé (první 4 u pod povrchem), níž odstíny
      const hbT = hb; hb = this.hbPodStromem(hbT);   // úr. 10: pod stromem se vrstvy řídí závějí u paty (žádná deska), ne patry
      // hluboká spodní hrana pláště je z velmi vyhlazené výšky (úzké hroty nedělají obdélníkové schody), dvakrát průměr 28 u
      const pa = new Float64Array(N + 1), RB = Math.round(14 / DX); let bs = new Float32Array(N);
      for (let pass = 0; pass < 2; pass++) {
        const src = pass ? bs : hb; for (let i = 0; i < N; i++) pa[i + 1] = pa[i] + src[i];
        const o = new Float32Array(N); for (let i = 0; i < N; i++) { const a = Math.max(0, i - RB), b = Math.min(N - 1, i + RB); o[i] = (pa[b + 1] - pa[a]) / (b - a + 1); } bs = o;
      }
      for (const q of [[26, this.pal.sB], [4, this.pal.sA]]) {
        const dn = (i) => q[0] > 10 ? Math.min(hb[i] - 3, bs[i] - 6) : hb[i] - q[0];
        g.beginPath(); for (let i = 0; i < N; i += 2) g.lineTo(i * DX * S, H - hb[i] * S); g.lineTo((N - 1) * DX * S, H - hb[N - 1] * S); for (let i = N - 1; i >= 0; i -= 2) g.lineTo(i * DX * S, H - dn(i) * S); g.lineTo(0, H - dn(0) * S); g.closePath(); g.fillStyle = q[1]; g.fill();
      }
      this.nocHloubka(g, hb, bs, step);
      hb = hbT;
    }
    // klouzavý průměr 12 u
    const pre = new Float64Array(N + 1); for (let i = 0; i < N; i++) pre[i + 1] = pre[i] + hb[i];
    const R = Math.round(6 / DX), hs = new Float32Array(N);
    for (let i = 0; i < N; i++) { const a = Math.max(0, i - R), b = Math.min(N - 1, i + R); hs[i] = (pre[b + 1] - pre[a]) / (b - a + 1); }
    // A: jen měkký pás stínu 6 u pod povrchem, výška nejvýš 35 % hory (žádný tmavý vnitřní tvar)
    g.beginPath();
    for (let i = 0; i < N; i += 3) { const t = Math.min(hb[i], hs[i] + 3) - 6; g.lineTo(i * DX * S, H - t * S); if (i === 0) { g.lineTo(0, H - t * S); } }
    for (let i = N - 1; i >= 0; i -= 3) { const t = Math.min(hb[i], hs[i] + 3) - 6; g.lineTo(i * DX * S, H - (t - Math.max(0, t) * 0.35 - 1.5) * S); }
    g.closePath(); if (!noc) { g.globalAlpha = 0.55; g.fillStyle = stin; g.fill(); g.globalAlpha = 1; }
    // B: kapky stínu na svazích odvrácených od slunce (slunce vlevo)
    let nb = 0;
    for (let x = 14; x < 148 && nb < 0; x += 6) {
      const i = Math.round(x / DX), sl = (hb[Math.min(N - 1, i + 6)] - hb[Math.max(0, i - 6)]) / (12 * DX);
      if (sl > -0.12 || hb[i] < 22) continue;
      const w = 20 + ((x * 7) % 20), ht = 3.2 + ((x * 3) % 3), cy = H - (hb[i] - 11 - ((x * 5) % 6)) * S, cx = x * S, ww = w * S, hh = ht * S;
      g.beginPath(); g.moveTo(cx - ww / 2, cy); g.bezierCurveTo(cx - ww * 0.1, cy - hh * 0.9, cx + ww * 0.35, cy - hh * 0.8, cx + ww / 2, cy); g.bezierCurveTo(cx + ww * 0.35, cy + hh * 0.8, cx - ww * 0.1, cy + hh * 0.9, cx - ww / 2, cy);
      g.fillStyle = this.pal.sB; g.fill(); nb++; x += 14;
    }
    // C: spodních 10 u
    this.drift(g, W, H, H - 3.2 * S, 0.9 * S, 0.9, snih);
    // led: pás světle modrého ledu těsně pod povrchem se třemi bílými šmouhami
    for (const r of this.led) {
      if (this.jeRybnik(r)) continue;
      const i0 = Math.max(0, Math.floor(r[0] / DX)), i1 = Math.min(N - 1, Math.ceil(r[1] / DX));
      g.beginPath(); for (let i = i0; i <= i1; i += step) { const X = i * DX * S, Y = H - hb[i] * S; if (i === i0) g.moveTo(X, Y); else g.lineTo(X, Y); }
      for (let i = i1; i >= i0; i -= step) g.lineTo(i * DX * S, H - (hb[i] - 2.4) * S);
      g.closePath(); g.fillStyle = '#a8e0f5'; g.fill();
      g.save(); g.clip();
      g.fillStyle = '#6dbfe6'; g.fillRect(r[0] * S, H - (Math.min(hb[i0], hb[i1]) - 1.9) * S, (r[1] - r[0]) * S, 2.5 * S); // tmavší spodní pruh
      g.beginPath(); for (let i = i0; i <= i1; i += step) { const X = i * DX * S, Y = H - (hb[i] - 0.5) * S; if (i === i0) g.moveTo(X, Y); else g.lineTo(X, Y); }
      g.strokeStyle = 'rgba(230,248,255,0.9)'; g.lineWidth = 0.5 * S; g.stroke(); // světlý lesk hladiny
      g.restore();
      g.strokeStyle = '#ffffff'; g.lineWidth = 0.2 * S; g.lineCap = 'round';
      for (let k = 0; k < 6; k++) { const x0 = r[0] + (r[1] - r[0]) * (0.08 + 0.15 * k) + (k % 2) * 1.2, y = heightAt(h, x0) - 0.9 - (k % 3) * 0.35, L = k % 2 ? 3 : 5.5; g.beginPath(); g.moveTo(x0 * S, H - y * S); g.lineTo((x0 + L) * S, H - (y - 0.12) * S); g.stroke(); }
      g.strokeStyle = INK; g.lineWidth = Math.max(1, 0.12 * S); g.beginPath();
      for (let i = i0; i <= i1; i += step) { const X = i * DX * S, Y = H - (hb[i] - 2.4) * S; if (i === i0) g.moveTo(X, Y); else g.lineTo(X, Y); }
      g.stroke();
    }
    g.restore();
    const strom = this.objekty.find((o) => o.typ === 'strom');
    if (strom && this.pevny) this.kresliStrom(g, strom, hb, step);
    else if (this.uroven !== 4) {
      // pevné jádro (kmen stromku, skála, kámen chalupy, dno rybníka): barva materiálu, obrys 0,22 u
      const pv = this.pevny;
      if (pv && this.pal.mat) {
        g.fillStyle = this.uroven === 7 ? '#ffffff' : this.pal.mat; g.strokeStyle = INK; g.lineWidth = Math.max(1.4, (this.uroven === 7 ? 0.30 : 0.22) * S);
        let i = 0;
        while (i < N) {
          if (pv[i] <= 3.6) { i++; continue; }
          let j = i; while (j < N && pv[j] > 3.6) j++;
          g.beginPath(); g.moveTo(i * DX * S, H + 2);
          for (let k = i; k < j; k += step) g.lineTo(k * DX * S, H - pv[k] * S);
          g.lineTo((j - 1) * DX * S, H - pv[j - 1] * S); g.lineTo((j - 1) * DX * S, H + 2); g.closePath(); g.fill();
          if (this.uroven === 6) this.skalaDetail(g, i, j, pv, step);
          g.beginPath(); for (let k = i; k < j; k += step) { const X = k * DX * S, Y = H - pv[k] * S; if (k === i) g.moveTo(X, Y); else g.lineTo(X, Y); } g.stroke();
          i = j;
        }
      }
    }
    // obrys povrchu (úr. 10: ne tam, kde povrch zakrývají větve stromu)
    const yc = this.tree && strom ? this.tree.ycut : null;
    g.beginPath(); let pero = false;
    for (let i = 0; i < N; i += step) {
      const px = i * DX * S, py = H - hb[i] * S;
      if (yc && yc[i] >= 0 && (yc[i] >= 900 || hb[i] < yc[i] + 0.05)) { pero = false; continue; }
      if (pero) g.lineTo(px, py); else { g.moveTo(px, py); pero = true; }
    }
    if (pero) g.lineTo(W, H - hb[N - 1] * S);
    g.lineWidth = Math.max(1.6, S * 0.3); g.strokeStyle = INK; g.stroke();
    if (this.rb) this.vodaKresli(g, step);
    for (const r of this.led) if (this.jeRybnik(r)) this.rybnikDetail(g, r, hb, step);
    // kulisy stojící na sněhu (klesnou nebo zmizí s ním); stromy se kreslí zvlášť, ať se mohou vlnit ve větru
    const stare = this.padS || {}, pads = [];
    this.dekor.forEach((d, i) => {
      if (d.typ === 'smrk1' || d.typ === 'smrk2') { pads.push({ id: 'd' + i, typ: d.typ, x: d.x, v: d.v }); return; }
      // rekvizity (chalupa, stromek) sedí na nejnižším terénu pod šířkou; po kráteru se nekreslí (ani nevisí)
      let lo = heightAt(h, d.x - d.pol), hi = lo; for (let k = -d.pol; k <= d.pol + 0.01; k += 0.5) { const q = heightAt(h, d.x + k); if (q < lo) lo = q; if (q > hi) hi = q; }
      if (!(hi - lo > 1.2 || lo < d.y0 - 2.2 || lo > d.y0 + 3)) this.drawProp(g, d.typ, d.x, lo - 0.25, d.v);
    });
    this.objekty.forEach((o, i) => {
      if (o.typ === 'smrk') pads.push({ id: 'o' + i, typ: 'smrk1', x: o.x, v: o.vyska });
      else if (o.typ === 'chalupa') this.drawProp(g, 'chalupa', o.x, o.y - 0.1, 15.5);
    });
    // stromy padají a sedí dynamicky (viz padStep); stav se drží mezi přestavbami terénu
    this.padS = {};
    for (const q of pads) { const k = padSed(h, q.x, q.v); this.padS[q.id] = stare[q.id] || { y: k, vy: 0, gone: false }; }
    this.pads = pads;
    this.terDirty = false;
  }

  // úroveň 10: obří jedle. Statická kresba (cache: větve, koruna, ozdoby, žárovky) + dynamický sníh na patrech (mezi max(pevny, ycut)
  // a h: poduška na konci patra, kapky přes okraj větve), závěj u paty a dárky z atlasu darky.png. Obrys terénu se pod větvemi nekreslí.
  kresliStrom(g, strom, hb, step) {
    const S = this.S, H = this.H, pv = this.pevny;
    if (!this.treeCv || this.treeVer !== this.spr.ver) {
      const cil = (this.cileU || []).filter((c) => c.typ === 'banka').map((c) => [c.x, c.y]);
      this.tree = postavStrom(S, this.W, H, Object.assign({}, strom, { cileXY: cil }), this.h0 || this.h, pv, this.pal); this.treeCv = this.tree.cv; this.treeVer = this.spr.ver;
    }
    const T = this.tree, yc = T.ycut, sn = T.snih, ink = INK;
    g.drawImage(this.treeCv, 0, 0);
    // sníh na patrech: souvislé úseky, vršek po h, spodek po větvi s kapkami (sníh přes hranu větve)
    const lo = (k) => Math.max(pv[k], yc[k]);
    const kap = (k) => (yc[k] >= pv[k] - 0.05 ? 0.28 + 0.5 * Math.pow(Math.max(0, Math.sin(k * DX * 2.3)), 3) + 0.18 * Math.max(0, Math.sin(k * DX * 0.9 + 1)) : 0.1);
    const ok = (k) => yc[k] >= 0 && yc[k] < 900 && hb[k] > lo(k) + 0.05;
    let i = 0;
    while (i < N) {
      if (!ok(i)) { i++; continue; }
      let j = i; while (j < N && ok(j)) j++;
      if (j - i >= 2) {
        const dole = (k) => lo(k) - kap(k) * Math.min(1, (hb[k] - lo(k)) / 0.6);
        g.beginPath(); g.moveTo(i * DX * S, H - lo(i) * S);
        for (let k = i; k < j; k++) g.lineTo(k * DX * S, H - hb[k] * S);
        g.lineTo((j - 1) * DX * S, H - lo(j - 1) * S);
        for (let k = j - 1; k >= i; k--) g.lineTo(k * DX * S, H - dole(k) * S);
        g.closePath(); g.fillStyle = sn; g.fill();
        // spodní stínová vrstva sněhu (druhý list papíru) a tenká linka na styku s větví
        g.save(); g.clip();
        g.beginPath(); for (let k = i; k < j; k++) { const t = Math.min(0.85, 0.3 * (hb[k] - lo(k))); g.lineTo(k * DX * S, H - (dole(k) + t + 0.25) * S); }
        for (let k = j - 1; k >= i; k--) g.lineTo(k * DX * S, H - (dole(k) - 0.5) * S);
        g.closePath(); g.fillStyle = T.snihS; g.fill(); g.restore();
        g.beginPath(); for (let k = i; k < j; k++) { const X = k * DX * S, Y = H - dole(k) * S; if (k === i) g.moveTo(X, Y); else g.lineTo(X, Y); }
        g.lineWidth = Math.max(1, 0.12 * S); g.strokeStyle = ink; g.stroke();
      }
      i = j;
    }
    // závěj u paty: vizuální zem pod stromem (sníh napojený po stranách na skutečný terén), na ní dárky z atlasu
    const p = T.geo.p, a = p.xo[0] - 1.2, b = 160 - p.xo[0] + 1.2, ya = heightAt(this.h, a), yb = heightAt(this.h, b);
    const ty = (x) => { const z = zavej(T.geo, x), e = x < 80 ? ya : yb, u = Math.max(0, Math.min(1, x < 80 ? (x - a) / 2.6 : (b - x) / 2.6)); return e + (z - e) * u * u * (3 - 2 * u); };
    g.beginPath(); g.moveTo(a * S, H - (p.G0 - 2.5) * S);
    for (let x = a; x <= b + 1e-6; x += 0.4) g.lineTo(x * S, H - ty(x) * S);
    g.lineTo(b * S, H - (p.G0 - 2.5) * S); g.closePath(); g.fillStyle = sn; g.fill();
    if (this.pal.nebe === 'noc') { // stejný noční závoj jako terén pod povrchem, ať závěj plynule navazuje na zem
      g.save(); g.clip(); const gd = g.createLinearGradient(0, H * 0.28, 0, H); gd.addColorStop(0, 'rgba(120,140,225,0)'); gd.addColorStop(0.55, 'rgba(84,104,200,0.32)'); gd.addColorStop(1, 'rgba(46,60,150,0.62)');
      g.fillStyle = gd; g.fillRect(a * S, H - (p.G0 + 3) * S, (b - a) * S, 6 * S); g.restore();
    }
    g.beginPath(); for (let x = a; x <= b + 1e-6; x += 0.4) { if (x === a) g.moveTo(x * S, H - ty(x) * S); else g.lineTo(x * S, H - ty(x) * S); }
    g.lineWidth = Math.max(1.6, S * 0.3); g.strokeStyle = ink; g.stroke();
    const D = [[-20.5, 4.2, 3], [-14.2, 5.4, 6], [-7.0, 6.6, 0], [0.4, 4.4, 2], [6.8, 5.6, 4], [13.4, 4.6, 1], [19.6, 5.2, 5]];   // [dx, výška, políčko atlasu]
    for (const d of D) { const x = 80 + d[0]; this.drawProp(g, 'darek', x, ty(x) - 0.55, d[1], d[2]); }
    g.fillStyle = sn; g.strokeStyle = ink; g.lineWidth = Math.max(1, 0.12 * S);
    for (const d of D) { const x = 80 + d[0] + 0.3, y = ty(x) - 0.2; g.beginPath(); g.ellipse(x * S, H - y * S, d[1] * 0.4 * S, 0.45 * S, 0, Math.PI, 0); g.fill(); g.stroke(); }
  }
  // úr. 10: výška pro vrstvy sněhu pod stromem = závěj u paty (pod větvemi není deska ani stínové pruhy pater)
  hbPodStromem(hb) {
    const st = this.objekty.find((o) => o.typ === 'strom');
    if (!st || !st.patra) return hb;
    const geo = { p: st.patra }, a = st.patra.xo[0] - 1.2, b = 160 - st.patra.xo[0] + 1.2, o = new Float32Array(hb);
    for (let i = Math.max(0, Math.floor(a / DX)); i <= Math.min(N - 1, Math.ceil(b / DX)); i++) {
      const x = i * DX, z = zavej(geo, x); if (z === null) continue;
      const u = Math.max(0, Math.min(1, x < 80 ? (x - a) / 2.6 : (b - x) / 2.6));
      o[i] = Math.min(hb[i], hb[i] + (z - 0.2 - hb[i]) * u * u * (3 - 2 * u));
    }
    return o;
  }
  // svatozáře žárovek na stromku: levná vrstva, jemné nezávislé mrkání (každá žárovka vlastní fáze, perioda ~1,8 s)
  svetlaZare(g) {
    const T = this.tree; if (!T || !T.lights.length || this.q === 'nizka' || this.q === 'tv') return;
    if (!this.svetSpr) this.svetSpr = spriteSvetel(this.S);
    const S = this.S, H = this.H, sp = this.svetSpr, L = T.lights, t = this.t;
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < L.length; i++) {
      const q = L[i], a = 0.5 + 0.5 * Math.sin((t * 0.55 + q.ph) * 6.2832), im = sp[q.c];
      g.globalAlpha = 0.25 + 0.75 * a * a;
      g.drawImage(im, Math.round(q.x * S - im.width / 2), Math.round(H - q.y * S - im.height / 2));
    }
    g.restore();
  }

  jeRybnik(r) { return !!(this.rb && r[0] === this.rb.x0 && r[1] === this.rb.x1); }
  // je bod (x,y) pod hladinou rybníka (v kotlině)?
  vodaV(x, y) {
    if (!this.rb || this.vodaL === null || y > this.vodaL) return false;
    const e = vodniRozsah(this.h, this.rb, this.vodaL);
    return !!(e && x >= e.xa && x <= e.xb && y > dnoVody(this.h, this.rb, x) - 0.5);
  }

  // voda: jedna vodorovná hladina L, polygon od břehu k břehu až na dno; led = rovná deska 0,8 u při hladině
  vodaKresli(g, step) {
    const S = this.S, H = this.H, h = this.h, rb = this.rb, L = this.vodaL, ink = Math.max(1.2, 0.16 * S);
    g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
    const e = vodniRozsah(h, rb, L);
    if (e && e.xb - e.xa > 0.2) {
      const dn = (x) => Math.min(L, dnoVody(h, rb, x)), ys = (y) => H - y * S;
      const xs = []; for (let x = e.xa; x < e.xb; x += 0.4) xs.push(x); xs.push(e.xb);
      g.beginPath(); g.moveTo(e.xa * S, ys(L)); g.lineTo(e.xb * S, ys(L));
      for (let k = xs.length - 1; k >= 0; k--) g.lineTo(xs[k] * S, ys(dn(xs[k])));
      g.closePath();
      const gr = g.createLinearGradient(0, ys(L), 0, ys(L - RYB_H)); gr.addColorStop(0, '#6cc2ee'); gr.addColorStop(1, '#2f7fd6');
      g.fillStyle = gr; g.fill();
      g.strokeStyle = INK; g.lineWidth = Math.max(1, 0.12 * S); g.beginPath();
      for (let k = 0; k < xs.length; k++) { const X = xs[k] * S, Y = ys(dn(xs[k])); if (k) g.lineTo(X, Y); else g.moveTo(X, Y); } g.stroke();
      g.beginPath(); g.moveTo(e.xa * S, ys(L)); g.lineTo(e.xb * S, ys(L)); g.strokeStyle = INK; g.lineWidth = ink; g.stroke();
      g.strokeStyle = 'rgba(235,250,255,0.9)'; g.lineWidth = 0.18 * S; g.setLineDash([1.6 * S, 1.1 * S]); g.lineDashOffset = -this.t * 1.2 * S;
      g.beginPath(); g.moveTo((e.xa + 0.5) * S, ys(L - 0.45)); g.lineTo((e.xb - 0.5) * S, ys(L - 0.45)); g.stroke(); g.setLineDash([]);
    }
    const th = (x) => Math.max(0, Math.min(0.8, rb.y - dnoVody(h, rb, x))), ys2 = (y) => H - y * S;
    const i00 = Math.max(0, Math.ceil(rb.x0 / DX)), iE = Math.min(N - 1, Math.floor(rb.x1 / DX));
    let i = i00;
    while (i <= iE) {
      if (h[i] < rb.y - 0.05) { i++; continue; }
      let j = i; while (j + 1 <= iE && h[j + 1] >= rb.y - 0.05) j++;
      const xa = i === i00 ? rb.x0 : i * DX, xb = j === iE ? rb.x1 : j * DX;
      const px = []; for (let x = xa; x < xb; x += 0.5) px.push(x); px.push(xb);
      g.beginPath(); g.moveTo(xa * S, ys2(rb.y));
      for (const x of px) g.lineTo(x * S, ys2(rb.y));
      for (let k = px.length - 1; k >= 0; k--) g.lineTo(px[k] * S, ys2(rb.y - th(px[k])));
      g.closePath(); g.fillStyle = '#c6ecfb'; g.fill();
      g.save(); g.clip();
      g.strokeStyle = '#ffffff'; g.lineWidth = 0.28 * S; g.beginPath(); g.moveTo(xa * S, ys2(rb.y - 0.17)); g.lineTo(xb * S, ys2(rb.y - 0.17)); g.stroke();
      g.strokeStyle = 'rgba(90,160,215,0.85)'; g.lineWidth = Math.max(1, 0.09 * S);
      const w = xb - xa;
      for (let k = 0; k < Math.floor(w / 6); k++) { const cx = xa + w * (0.13 + 0.8 * ((k * 0.618) % 1)); g.beginPath(); g.moveTo(cx * S, ys2(rb.y - 0.15)); g.lineTo((cx + 0.5) * S, ys2(rb.y - 0.4)); g.lineTo((cx + 0.2) * S, ys2(rb.y - 0.6)); g.lineTo((cx + 0.9) * S, ys2(rb.y - 0.8)); g.stroke(); }
      g.restore();
      g.strokeStyle = INK; g.lineWidth = ink; g.beginPath(); g.moveTo(xa * S, ys2(rb.y)); g.lineTo(xb * S, ys2(rb.y)); g.stroke();
      g.lineWidth = Math.max(1, 0.12 * S); g.beginPath();
      for (let k = 0; k < px.length; k++) { const X = px[k] * S, Y = ys2(rb.y - th(px[k])); if (k) g.lineTo(X, Y); else g.moveTo(X, Y); } g.stroke();
      for (const [xe, d] of [[xa, -1], [xb, 1]]) { if (Math.abs(xe - rb.x0) < 0.01 || Math.abs(xe - rb.x1) < 0.01) continue; g.beginPath(); g.moveTo(xe * S, ys2(rb.y)); g.lineTo((xe + d * 0.15) * S, ys2(rb.y - 0.4)); g.lineTo(xe * S, ys2(rb.y - 0.8)); g.stroke(); }
      i = j + 1;
    }
    g.restore();
  }

  // rybník: rákos se sněhem na obou březích
  rybnikDetail(g, r, hb, step) {
    const S = this.S, H = this.H, h = this.h, y = (x) => heightAt(h, x);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const tuft = (x, hgt, lean) => {
      const y0 = y(x) - 0.2;
      g.lineWidth = Math.max(2, 0.34 * S); g.strokeStyle = INK;
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo((x + i * 0.22) * S, H - y0 * S); g.quadraticCurveTo((x + i * 0.4 + lean * 0.3) * S, H - (y0 + hgt * 0.6) * S, (x + i * 0.7 + lean) * S, H - (y0 + hgt * (1 - Math.abs(i) * 0.12)) * S); g.stroke(); }
      g.lineWidth = Math.max(1, 0.16 * S); g.strokeStyle = '#c9a85c';
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo((x + i * 0.22) * S, H - y0 * S); g.quadraticCurveTo((x + i * 0.4 + lean * 0.3) * S, H - (y0 + hgt * 0.6) * S, (x + i * 0.7 + lean) * S, H - (y0 + hgt * (1 - Math.abs(i) * 0.12)) * S); g.stroke(); }
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x * S, H - (y0 + 0.1) * S, 0.8 * S, Math.PI, 0); g.fill(); g.lineWidth = Math.max(1, 0.1 * S); g.strokeStyle = INK; g.stroke();
    };
    tuft(r[0] - 1.6, 3.6, -0.6); tuft(r[0] - 3.2, 2.8, -0.3); tuft(r[1] + 1.6, 3.4, 0.6); tuft(r[1] + 3.4, 2.6, 0.3);
  }

  // vánice – zadní vrstva: ztmavená obloha, tmavé mraky zakrývající slunce (cache, jedna kresba na úroveň a rozlišení)
  kresliBourku(g, W, H, S) {
    const k = this.stormK, noc = this.pal.nebe === 'noc';
    if (!this.stormCv) {
      const c = mkCanvas(W, H), q = c.getContext('2d'), r = ((this.uroven | 0) * 7919 + 13) >>> 0;
      let a = r; const rn = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
      const gr = q.createLinearGradient(0, 0, 0, H);
      if (noc) { gr.addColorStop(0, 'rgba(6,10,36,0.5)'); gr.addColorStop(0.7, 'rgba(20,30,70,0.32)'); gr.addColorStop(1, 'rgba(40,55,100,0.2)'); }
      else { gr.addColorStop(0, 'rgba(48,66,112,0.78)'); gr.addColorStop(0.55, 'rgba(98,116,160,0.62)'); gr.addColorStop(1, 'rgba(150,166,200,0.45)'); }
      q.fillStyle = gr; q.fillRect(0, 0, W, H);
      // pás těžkých mraků přes horní třetinu (a přes místo slunce)
      const lump = (x, y, rr, col) => { q.beginPath(); q.arc(x * S, y * S, rr * S, 0, 7); q.fillStyle = col; q.fill(); };
      const cols = noc ? ['rgba(24,32,70,0.85)', 'rgba(38,48,96,0.8)'] : ['rgba(88,104,146,0.92)', 'rgba(116,132,170,0.9)'];
      const sx = this.pal.sx || 22, sy = this.pal.sy || 14;
      for (let row = 0; row < 2; row++) for (let x = -6; x < 168; x += 5 + rn() * 5) {
        const rr = 6 + rn() * 5, yy = (row ? 12 : 5) + rn() * 6; lump(x, yy, rr, cols[row]);
      }
      if (!noc) for (let i = 0; i < 6; i++) lump(sx + (rn() - 0.5) * 16, sy + (rn() - 0.5) * 6, 5 + rn() * 4, cols[i & 1]); // slunce zmizí za mraky
      this.stormCv = c;
    }
    g.globalAlpha = k; g.drawImage(this.stormCv, 0, 0); g.globalAlpha = 1;
  }
  // vánice – přední vrstva (po světě): hnané sněhové čárky a jemná vinětace
  kresliBourkuPredni(g, W, H, S, f) {
    const k = this.stormK, wv = f && f.wind ? f.wind : 0, sg = wv >= 0 ? 1 : -1, sp = 22 + Math.abs(wv) * 34, dy = 10 + Math.abs(wv) * 4;
    const n = Math.round(this.stormFl.length * ((this.q === 'nizka' || this.q === 'tv') ? 0.5 : 1)), L = 0.09, ex = sg * sp * L, ey = dy * L;
    g.save(); g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = Math.max(1.3, 0.14 * S); g.globalAlpha = Math.min(1, k * 1.1);
    g.beginPath();
    for (let i = 0; i < n; i++) { const q = this.stormFl[i], X = q.x * S, Y = H - q.y * S, l = q.v * 1.2; if (this.h && q.y < heightAt(this.h, q.x) + 1) continue; g.moveTo(X, Y); g.lineTo(X - ex * S * l * 3, Y + ey * S * l * 3); }
    g.stroke(); g.restore();
    if (!this.vigCv) {
      const c = mkCanvas(W, H), q = c.getContext('2d'), gr = q.createRadialGradient(W / 2, H * 0.52, H * 0.42, W / 2, H * 0.52, H * 1.0);
      gr.addColorStop(0, 'rgba(10,18,48,0)'); gr.addColorStop(1, 'rgba(10,18,48,0.42)'); q.fillStyle = gr; q.fillRect(0, 0, W, H); this.vigCv = c;
    }
    g.globalAlpha = k; g.drawImage(this.vigCv, 0, 0); g.globalAlpha = 1;
  }

  // měkká vlnitá závěj (jen mírný stín, žádná vodorovná hrana)
  drift(g, w, bottom, y0, amp, ph, col, x0) {
    x0 = x0 || 0;
    g.beginPath(); g.moveTo(x0, bottom);
    for (let x = 0; x <= w; x += 24) g.lineTo(x0 + x, y0 + Math.sin(x / this.S * 0.09 + ph) * amp + Math.sin(x / this.S * 0.23 + ph * 2) * amp * 0.4);
    g.lineTo(x0 + w, bottom); g.closePath(); g.fillStyle = col; g.fill();
  }

  // zasypané zvíře: hrudky sněhu kolem a cedulka s červeným křížkem zapíchnutá ve sněhu
  zasypanaZnak(g, e) {
    const S = this.S, H = this.H, x = e.x, y = heightAt(this.h, x), ln = Math.max(1.2, 0.14 * S);
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.fillStyle = '#ffffff'; g.strokeStyle = INK; g.lineWidth = ln;
    for (const l of [[-2.9, 0.1, 1.0], [2.4, 0.0, 0.8], [-1.2, 0.5, 0.7], [1.0, 0.7, 0.6]]) { g.beginPath(); g.arc((x + l[0]) * S, H - (y + l[1]) * S, l[2] * S, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); }
    const sx = x + 4.1, sy = heightAt(this.h, sx) - 0.2;
    const ci = this.spr.want('ui_cedulka');
    if (ci && ci.naturalWidth) {
      const hh = 6.2, ww = hh * 384 / 512, X0 = (sx - ww / 2) * S, Y0 = H - (sy + hh - 0.5) * S;
      g.drawImage(ci, X0, Y0, ww * S, hh * S);
      const kx = X0 + (42 + 299 / 2) / 384 * ww * S, ky = Y0 + (71 + 163 / 2) / 512 * hh * S, r = Math.min(299 / 384 * ww, 163 / 512 * hh) * S * 0.3;
      g.strokeStyle = '#e0352b'; g.lineWidth = Math.max(2, 0.42 * S); g.lineCap = 'round';
      g.beginPath(); g.moveTo(kx - r, ky - r); g.lineTo(kx + r, ky + r); g.moveTo(kx + r, ky - r); g.lineTo(kx - r, ky + r); g.stroke();
      return;
    }
    g.strokeStyle = INK; g.lineWidth = 0.55 * S; g.beginPath(); g.moveTo(sx * S, H - sy * S); g.lineTo(sx * S, H - (sy + 3.4) * S); g.stroke();
    g.strokeStyle = '#b9793f'; g.lineWidth = 0.3 * S; g.beginPath(); g.moveTo(sx * S, H - sy * S); g.lineTo(sx * S, H - (sy + 3.4) * S); g.stroke();
    g.fillStyle = '#ffffff'; g.strokeStyle = INK; g.lineWidth = ln; g.beginPath(); g.rect((sx - 1.0) * S, H - (sy + 3.9) * S, 2 * S, 1.6 * S); g.fill(); g.stroke();
    g.strokeStyle = '#e0352b'; g.lineWidth = 0.34 * S; g.beginPath(); g.moveTo((sx - 0.55) * S, H - (sy + 3.65) * S); g.lineTo((sx + 0.55) * S, H - (sy + 2.55) * S); g.moveTo((sx + 0.55) * S, H - (sy + 3.65) * S); g.lineTo((sx - 0.55) * S, H - (sy + 2.55) * S); g.stroke();
  }

  // skála: světlejší ploché fasety a trhliny tuší (clip na aktuální cestu sloupu)
  skalaDetail(g, i, j, pv, step) {
    const S = this.S, H = this.H, x0 = i * DX, x1 = (j - 1) * DX, w = x1 - x0;
    g.save(); g.clip();
    { const tp = Math.max(pv[Math.round((x0 + w / 2) / DX)], 12), gr = g.createLinearGradient(0, H - tp * S, 0, H - (tp - 20) * S);
      gr.addColorStop(0, 'rgba(190,208,236,0.30)'); gr.addColorStop(1, 'rgba(190,208,236,0)'); g.fillStyle = gr; }
    for (let k = 0; k < 3; k++) { const bx = x0 + w * (0.12 + 0.3 * k); g.beginPath(); g.moveTo(bx * S, 0); g.lineTo((bx + w * 0.16) * S, 0); g.lineTo((bx - w * 0.06) * S, H); g.lineTo((bx - w * 0.22) * S, H); g.closePath(); g.fill(); }
    { const tp = Math.max(pv[Math.round((x0 + w / 2) / DX)], 12), gr = g.createLinearGradient(0, H - tp * S, 0, H - (tp - 24) * S); gr.addColorStop(0, 'rgba(34,48,90,0.12)'); gr.addColorStop(1, 'rgba(34,48,90,0)'); g.fillStyle = gr; }
    g.beginPath(); g.moveTo(x1 * S, 0); g.lineTo((x1 - w * 0.22) * S, 0); g.lineTo((x1 - w * 0.34) * S, H); g.lineTo(x1 * S, H); g.closePath(); g.fill();
    // jemné malované vrstvy (sedimentové pásy): světlé a tmavší vodorovné pásy se šikmým sklonem, bez tuše
    const top = Math.max(pv[Math.round((x0 + w / 2) / DX)], 12);
    for (let k = 0; k < 3; k++) {
      const y = top - 5 - k * 5, tl = (k % 2 ? 0.8 : -0.8);
      g.fillStyle = k % 2 ? 'rgba(34,48,90,0.07)' : 'rgba(210,224,248,0.18)';
      g.beginPath(); g.moveTo(x0 * S - S, H - (y + tl) * S); g.lineTo(x1 * S + S, H - (y - tl) * S); g.lineTo(x1 * S + S, H - (y - tl - 1.8) * S); g.lineTo(x0 * S - S, H - (y + tl - 1.8) * S); g.closePath(); g.fill();
    }
    g.restore();
  }

  darekIdx(id) { return (((this.uroven || 1) * 5 + (id | 0) * 3) % 8 + 8) % 8; }
  drawProp(g, name, x, y, hh, vi) {
    const p = vi !== undefined && name === 'darek' ? this.spr.darek(vi) : this.spr.prop(name); if (!p || !p.img) return;
    const im = p.img, iw = im.width || im.naturalWidth, ih = im.height || im.naturalHeight, S = this.S;
    const dh = (hh / p.vis) * S, dw = dh * iw / ih;
    g.drawImage(this.mensi(im, dw, dh), Math.round(x * S - dw / 2), Math.round(this.H - y * S - dh + p.base * dh), Math.round(dw), Math.round(dh));
  }

  // ---- bloky (stěny) ----
  blokTile(typ, dmg, cap) {
    const key = typ + dmg + (cap ? 'c' : ''); if (this.blokT[key]) return this.blokT[key];
    const S = this.S, pad = Math.ceil(0.9 * S), px = Math.round(BS * S) + 2 * pad, c = mkCanvas(px, px), g = c.getContext('2d');
    const u = S * (BS / 3), rr = 0.5 * u, x0 = pad, y0 = pad, sz = 3 * u, tvrdy = typ === 'led';
    const base = tvrdy ? '#5fb0ee' : '#bfe6fb', edge = tvrdy ? '#2f86dc' : '#7fc4ee', facet = tvrdy ? '#8fd0f8' : '#e6f6ff';
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.save(); g.translate(0.18 * u, 0.28 * u); rrect(g, x0, y0, sz, sz, rr); g.fillStyle = '#9cc3ee'; g.fill(); g.restore();
    rrect(g, x0, y0, sz, sz, rr); g.fillStyle = base; g.fill();
    g.save(); rrect(g, x0, y0, sz, sz, rr); g.clip();
    const e = 0.55 * u; g.fillStyle = edge; g.fillRect(x0, y0 + sz - e, sz, e); g.fillRect(x0 + sz - e, y0, e, sz);
    g.fillStyle = facet; g.beginPath(); g.moveTo(x0 + 0.25 * u, y0 + 0.25 * u); g.lineTo(x0 + 2.0 * u, y0 + 0.25 * u); g.lineTo(x0 + 0.25 * u, y0 + 2.0 * u); g.closePath(); g.fill();
    if (tvrdy) { g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 0.22 * u; rrect(g, x0 + 0.12 * u, y0 + 0.12 * u, sz - 0.24 * u, sz - 0.24 * u, rr * 0.8); g.stroke(); }
    g.strokeStyle = '#ffffff'; g.lineWidth = 0.26 * u; g.beginPath();
    g.moveTo(x0 + 0.7 * u, y0 + 2.2 * u); g.lineTo(x0 + 2.2 * u, y0 + 0.7 * u); g.moveTo(x0 + 0.7 * u, y0 + 1.3 * u); g.lineTo(x0 + 1.3 * u, y0 + 0.7 * u); g.stroke();
    g.restore();
    g.fillStyle = '#ffffff'; g.beginPath(); // drobná jiskra
    g.moveTo(x0 + 2.3 * u, y0 + 1.7 * u); g.lineTo(x0 + 2.45 * u, y0 + 1.95 * u); g.lineTo(x0 + 2.7 * u, y0 + 2.1 * u); g.lineTo(x0 + 2.45 * u, y0 + 2.25 * u); g.lineTo(x0 + 2.3 * u, y0 + 2.5 * u); g.lineTo(x0 + 2.15 * u, y0 + 2.25 * u); g.lineTo(x0 + 1.9 * u, y0 + 2.1 * u); g.lineTo(x0 + 2.15 * u, y0 + 1.95 * u); g.closePath(); g.fill();
    rrect(g, x0, y0, sz, sz, rr); g.lineWidth = Math.max(1.3, 0.18 * u); g.strokeStyle = INK; g.stroke();
    if (dmg) { // prasklina a třísky
      g.beginPath(); g.moveTo(x0 + 1.7 * u, y0 + 0.1 * u); g.lineTo(x0 + 1.2 * u, y0 + 1.0 * u); g.lineTo(x0 + 1.9 * u, y0 + 1.5 * u); g.lineTo(x0 + 1.4 * u, y0 + 2.9 * u);
      g.moveTo(x0 + 1.2 * u, y0 + 1.0 * u); g.lineTo(x0 + 0.4 * u, y0 + 1.4 * u); g.moveTo(x0 + 1.9 * u, y0 + 1.5 * u); g.lineTo(x0 + 2.7 * u, y0 + 1.8 * u);
      g.lineWidth = Math.max(1.6, 0.2 * u); g.strokeStyle = '#ffffff'; g.stroke(); g.lineWidth = Math.max(1, 0.08 * u); g.strokeStyle = INK; g.stroke();
    }
    if (cap) { // tenká sněhová čepička jen na horní kostce sloupce
      g.beginPath(); g.moveTo(x0 - 0.12 * u, y0 + 0.4 * u); g.quadraticCurveTo(x0 - 0.15 * u, y0 - 0.1 * u, x0 + 0.5 * u, y0 - 0.1 * u);
      g.quadraticCurveTo(x0 + 0.9 * u, y0 - 0.45 * u, x0 + 1.4 * u, y0 - 0.1 * u); g.quadraticCurveTo(x0 + 2.0 * u, y0 - 0.4 * u, x0 + 2.5 * u, y0 - 0.1 * u);
      g.quadraticCurveTo(x0 + 3.1 * u, y0 - 0.1 * u, x0 + 3.12 * u, y0 + 0.4 * u); g.closePath(); g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 0.14 * u; g.strokeStyle = INK; g.stroke();
    }
    return (this.blokT[key] = { c, pad });
  }
  rozbitBlok(x, y, typ) {
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 2 + (Math.random() - 0.5) * 2.8, sp = 8 + Math.random() * 12;
      this.shardy.push({ x: x + (Math.random() - 0.5) * 2, y: y + (Math.random() - 0.5) * 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 16, sz: 0.6 + Math.random() * 0.6, life: 0.6, typ });
    }
    this.poof(x, y, 6, 0.4);
  }

  // ---- bonusové cíle ----
  star(g, x, y, R, r, n) { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, q = i % 2 ? r : R; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); }
  kresliCil(g, c, sc, bob) {
    const S = this.S, H = this.H, x = c.x * S, ln = Math.max(1.2, 0.18 * S);
    g.lineJoin = 'round'; g.lineCap = 'round';
    const PH = { darek: 5.3, snehulak: 11.6, krmelec: 7.5, stromek: 11.2 };
    if (PH[c.typ]) {
      if (c.typ === 'snehulak') { // sněhulák stojí na zemi se závějí
        g.save(); g.translate(x, H - c.y * S); g.scale(sc, sc); g.translate(-x, -(H - c.y * S));
        this.drawProp(g, c.typ, c.x, c.y - 0.3 + bob, PH[c.typ]); this.mohyla(g, c.x, c.y, 3.1);
        g.restore(); return;
      }
      // bonusové předměty se vznášejí 1,2 u nad terénem, jemně se houpou, září a vrhají slabý stín na zem
      this.hov = this.hov || {}; const hs = this.hov[c.id] || (this.hov[c.id] = { y: c.y + 1.2, tl: this.t }), cil = c.y + 1.2;
      const dtl = Math.min(0.1, Math.max(0, this.t - hs.tl)); hs.tl = this.t;
      if (cil >= hs.y) hs.y = cil; else hs.y = Math.max(cil, hs.y - (1.5 + (hs.y - cil) * 2.5) * dtl);
      const hb = Math.sin((this.t + c.id * 0.7) * 6.2832 / 2.6) * 0.25, by = hs.y + hb, ph = PH[c.typ], hi = Math.max(0, hs.y - c.y);
      const sh = 0.12 * Math.max(0.3, 1 - (hi - 1.2) * 0.08) * (1 - hb * 0.3);
      g.save(); g.translate(x, H - c.y * S); g.scale(sc, sc);
      g.beginPath(); g.ellipse(0, 0.1 * S, 2.3 * S * Math.max(0.5, 1 - (hi - 1.2) * 0.06), 0.45 * S, 0, 0, 6.2832); g.fillStyle = 'rgba(34,48,90,' + sh + ')'; g.fill(); g.restore();
      const gy = H - (by + ph * 0.45) * S, gr = ph * 0.7 * S, ga = 0.25 + 0.2 * (0.5 + 0.5 * Math.sin(this.t * 2.4 + c.id));
      g.save(); g.translate(x, gy); g.scale(sc, sc);
      const rg = g.createRadialGradient(0, 0, gr * 0.1, 0, 0, gr * 1.5); rg.addColorStop(0, 'rgba(255,215,106,' + (ga + 0.1) + ')'); rg.addColorStop(0.5, 'rgba(255,215,106,' + ga * 0.55 + ')'); rg.addColorStop(1, 'rgba(255,215,106,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(0, 0, gr * 1.5, 0, 6.2832); g.fill(); g.restore();
      g.save(); g.translate(x, H - by * S); g.scale(sc, sc); g.translate(-x, -(H - by * S));
      this.drawProp(g, c.typ, c.x, by, ph, c.typ === 'darek' ? this.darekIdx(c.id) : undefined); g.restore();
      return;
    }
    const cy = H - c.y * S - bob * S;
    if (c.typ === 'zvonek') { // zlatá záře jako u dárku a krmelce
      const ga = 0.25 + 0.2 * (0.5 + 0.5 * Math.sin(this.t * 2.4 + c.id)), gr = 3.2 * S;
      g.save(); g.translate(x, cy - 0.5 * S); g.scale(sc, sc);
      const rg = g.createRadialGradient(0, 0, gr * 0.1, 0, 0, gr * 1.5); rg.addColorStop(0, 'rgba(255,215,106,' + (ga + 0.1) + ')'); rg.addColorStop(0.5, 'rgba(255,215,106,' + ga * 0.55 + ')'); rg.addColorStop(1, 'rgba(255,215,106,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(0, 0, gr * 1.5, 0, 6.2832); g.fill(); g.restore();
    }
    g.save(); g.translate(x, cy); g.scale(sc, sc);
    if (c.typ === 'zvonek') {
      const sw = Math.sin(this.t * 2.2 + c.id) * 0.21;
      g.lineWidth = ln; g.strokeStyle = INK; g.beginPath(); g.moveTo(0, -3.4 * S); g.lineTo(0, -1.5 * S); g.stroke();
      g.save(); g.translate(0, -1.5 * S); g.rotate(sw);
      g.beginPath(); g.moveTo(-0.55 * S, 0); g.quadraticCurveTo(-0.6 * S, 1.3 * S, -1.6 * S, 2.7 * S); g.lineTo(1.6 * S, 2.7 * S); g.quadraticCurveTo(0.6 * S, 1.3 * S, 0.55 * S, 0); g.closePath();
      g.fillStyle = '#ffc93c'; g.fill(); g.lineWidth = ln; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.arc(0, 2.9 * S, 0.4 * S, 0, 6.2832); g.fillStyle = '#7a4a26'; g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-0.9 * S, 2.2 * S); g.lineTo(0.9 * S, 2.2 * S); g.lineWidth = ln * 0.7; g.stroke();
      g.beginPath(); g.moveTo(0, 0.1 * S); g.lineTo(-0.9 * S, -0.5 * S); g.lineTo(-0.9 * S, 0.5 * S); g.closePath(); g.moveTo(0, 0.1 * S); g.lineTo(0.9 * S, -0.5 * S); g.lineTo(0.9 * S, 0.5 * S); g.closePath();
      g.fillStyle = '#e0352b'; g.fill(); g.lineWidth = ln * 0.8; g.stroke();
      g.restore();
    } else if (c.typ === 'banka') {
      const col = ['#e0352b', '#1f4fc4', '#ffc93c', '#ff5fa2', '#8a3fd6'][c.id % 5], R = 2.0 * S;
      g.lineWidth = ln * 0.7; g.strokeStyle = INK; g.beginPath(); g.moveTo(0, -3.9 * S); g.lineTo(0, -R * 0.95); g.stroke();
      g.beginPath(); g.arc(0, 0, R, 0, 6.2832); g.fillStyle = col; g.fill();
      g.save(); g.beginPath(); g.arc(0, 0, R, 0, 6.2832); g.clip();
      g.fillStyle = 'rgba(34,48,90,0.22)'; g.beginPath(); g.arc(0, 0, R * 3, 0, 6.2832); g.arc(-R * 0.3, -R * 0.35, R * 1.15, 0, 6.2832, true); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 0.28 * S; g.beginPath(); g.moveTo(-R, R * 0.08); g.quadraticCurveTo(0, R * 0.5, R, R * 0.08); g.stroke();
      g.restore();
      g.beginPath(); g.arc(0, 0, R, 0, 6.2832); g.lineWidth = ln; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.ellipse(-R * 0.42, -R * 0.42, R * 0.2, R * 0.32, -0.7, 0, 6.2832); g.fillStyle = 'rgba(255,255,255,0.9)'; g.fill();
      g.fillStyle = '#ffc93c'; g.beginPath(); g.moveTo(-0.6 * S, -R * 0.88); g.lineTo(0.6 * S, -R * 0.88); g.lineTo(0.7 * S, -R * 1.3); g.lineTo(-0.7 * S, -R * 1.3); g.closePath(); g.fill(); g.lineWidth = ln * 0.7; g.stroke();
      g.beginPath(); g.arc(0, -R * 1.38, 0.28 * S, 0, 6.2832); g.stroke();
    } else if (c.typ === 'hvezda') {
      const tw = 0.5 + 0.5 * Math.sin(this.t * 2.4);
      if (!this.zareCv) { const r = Math.round(9 * S), cv = mkCanvas(r * 2, r * 2), q = cv.getContext('2d'), gr = q.createRadialGradient(r, r, S, r, r, r); gr.addColorStop(0, 'rgba(255,226,120,0.75)'); gr.addColorStop(0.35, 'rgba(255,214,90,0.28)'); gr.addColorStop(1, 'rgba(255,214,90,0)'); q.fillStyle = gr; q.fillRect(0, 0, r * 2, r * 2); this.zareCv = cv; }
      const zc = this.zareCv; g.globalAlpha = 0.75 + 0.25 * tw; g.drawImage(zc, -zc.width / 2, -zc.height / 2); g.globalAlpha = 1;
      g.save(); g.rotate(this.t * 0.12); g.fillStyle = 'rgba(255,236,150,' + (0.28 + 0.12 * tw) + ')';
      for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(-0.5 * S, -3 * S); g.lineTo(0, -(8.6 + (i % 2) * 2.2) * S); g.lineTo(0.5 * S, -3 * S); g.closePath(); g.fill(); }
      g.restore();
      g.rotate(Math.sin(this.t * 1.5) * 0.1);
      this.star(g, 0, 0, 3.6 * S, 1.6 * S, 5); g.fillStyle = '#ffc93c'; g.fill();
      g.save(); this.star(g, 0, 0, 3.6 * S, 1.6 * S, 5); g.clip(); g.fillStyle = '#ffe27a';
      g.beginPath(); g.moveTo(0, -4 * S); g.lineTo(0, 0); g.lineTo(-4 * S, 1 * S); g.lineTo(-4 * S, -4 * S); g.closePath(); g.fill();
      g.fillStyle = '#e8a91c'; g.beginPath(); g.moveTo(0, 0); g.lineTo(4 * S, 1 * S); g.lineTo(4 * S, 4 * S); g.lineTo(0, 4 * S); g.closePath(); g.fill(); g.restore();
      this.star(g, 0, 0, 3.6 * S, 1.6 * S, 5); g.lineWidth = ln * 1.2; g.strokeStyle = INK; g.stroke();
      g.beginPath(); for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 - Math.PI / 2; g.moveTo(0, 0); g.lineTo(Math.cos(a) * 3.1 * S, Math.sin(a) * 3.1 * S); } g.lineWidth = ln * 0.45; g.stroke();
    }
    g.restore();
  }
  // malá bílá závěj před patou kulisy: věc stojí ve sněhu, ne na talíři
  mohyla(g, x, y, w) {
    const S = this.S, H = this.H, X = x * S, Y = H - (y - 0.1) * S;
    g.beginPath(); g.moveTo(X - w * S, Y + 0.1 * S); g.bezierCurveTo(X - w * 0.55 * S, Y - 0.9 * S, X + w * 0.55 * S, Y - 0.9 * S, X + w * S, Y + 0.1 * S); g.closePath();
    g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = Math.max(1.2, 0.18 * S); g.lineJoin = 'round'; g.strokeStyle = INK; g.stroke();
  }
  trefa(x, y, y0, typ) {
    let id = 1; if (typ === 'darek') { const ci = this.cileU.findIndex((q) => q.typ === 'darek' && Math.abs(q.x - x) < 0.8); if (ci >= 0) id = ci + 1; }
    this.pops.push({ x, y, y0, typ, t: 0, id }); this.poof(x, y, 8, 0.6);
    if (typ === 'snehulak') this.zbytkySnehulaka(x, y0);
  }
  // po zničeném sněhulákovi zůstane cylindr, mrkvový nos, uhlíky, větvičky a hromádka sněhu (do konce úrovně)
  zbytkySnehulaka(x, y0) {
    const R = this.ruiny, r = Math.random, T0 = 2 * Math.sqrt(2 * 38 * 4) / 38;
    R.push({ typ: 'hromada', x, y: y0, rest: 1, off: 0, w: 2.9 + r() * 0.4 });
    const tilt = (r() < 0.5 ? -1 : 1) * (0.35 + r() * 0.3);
    R.push({ typ: 'cylindr', x, y: y0 + 4.2, vx: (r() - 0.5) * 3, vy: Math.sqrt(2 * 38 * 4), rot: 0, spin: (6.2832 + tilt) / T0, tilt, rest: 0, off: -0.2 });
    R.push({ typ: 'nos', x: x + (r() - 0.5) * 4, y: y0 + 4, vx: (r() - 0.5) * 9, vy: 8 + r() * 7, rot: 0, spin: (r() - 0.5) * 10, tilt: (r() - 0.5) * 1.2, rest: 0, off: 0.1 });
    for (let k = 0; k < 3; k++) R.push({ typ: 'uhlik', x: x + (r() - 0.5) * 2, y: y0 + 3, vx: (r() - 0.5) * 12, vy: 6 + r() * 8, rot: 0, spin: 0, tilt: 0, rest: 0, off: 0.05 });
    for (let k = 0; k < 2; k++) R.push({ typ: 'vetvicka', x: x + (r() - 0.5) * 2, y: y0 + 4, vx: (k ? 1 : -1) * (4 + r() * 6), vy: 7 + r() * 6, rot: 0, spin: (r() - 0.5) * 12, tilt: (r() - 0.5) * 1.6, rest: 0, off: 0.05 });
  }
  ruinyUpdate(dt) {
    const h = this.h;
    for (const q of this.ruiny) {
      const gy = heightAt(h, q.x);
      if (q.typ === 'hromada') { q.y = gy; continue; }
      if (!q.rest) {
        q.vy -= 38 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.spin * dt;
        const g2 = heightAt(h, q.x) + q.off;
        if (q.y <= g2 && q.vy < 0) { q.rest = 1; q.y = g2; q.rot = q.tilt; q.vx = 0; q.vy = 0; if (q.typ === 'cylindr') this.poof(q.x, q.y + 0.5, 3, 0.3); }
      } else if (q.y > gy + q.off + 0.2) { q.rest = 0; q.vx = 0; q.vy = 0; q.spin = 0; }
      else q.y = gy + q.off;
    }
  }
  ruinyKresli(g) {
    const S = this.S, H = this.H, lw = Math.max(1, 0.12 * S);
    g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = lw;
    for (const q of this.ruiny) {
      g.save(); g.translate(q.x * S, H - q.y * S);
      if (q.typ === 'hromada') {
        g.beginPath(); g.moveTo(-q.w * S, 0.25 * S); g.bezierCurveTo(-q.w * 0.6 * S, -1.5 * S, q.w * 0.6 * S, -1.5 * S, q.w * S, 0.25 * S); g.closePath(); g.fillStyle = '#ffffff'; g.fill(); g.stroke();
      } else {
        g.rotate(-(q.rot || 0));
        if (q.typ === 'cylindr') {
          g.fillStyle = '#25283a';
          g.beginPath(); g.rect(-1.0 * S, -2.3 * S, 2.0 * S, 2.3 * S); g.fill(); g.stroke();
          g.fillStyle = '#d5422f'; g.fillRect(-1.0 * S, -0.9 * S, 2.0 * S, 0.5 * S); g.strokeRect(-1.0 * S, -0.9 * S, 2.0 * S, 0.5 * S);
          g.fillStyle = '#25283a'; g.beginPath(); g.ellipse(0, 0, 1.6 * S, 0.3 * S, 0, 0, 6.2832); g.fill(); g.stroke();
        } else if (q.typ === 'nos') {
          g.fillStyle = '#f0802a'; g.beginPath(); g.moveTo(-0.35 * S, -0.3 * S); g.lineTo(1.1 * S, 0); g.lineTo(-0.35 * S, 0.3 * S); g.closePath(); g.fill(); g.stroke();
        } else if (q.typ === 'uhlik') {
          g.fillStyle = '#25283a'; g.beginPath(); g.arc(0, -0.15 * S, 0.3 * S, 0, 6.2832); g.fill(); g.stroke();
        } else {
          g.strokeStyle = INK; g.lineWidth = 0.32 * S; g.beginPath(); g.moveTo(-1.1 * S, 0); g.lineTo(1.1 * S, 0); g.moveTo(0.3 * S, 0); g.lineTo(0.9 * S, -0.6 * S); g.stroke();
          g.strokeStyle = '#8b5a2b'; g.lineWidth = 0.16 * S; g.beginPath(); g.moveTo(-1.1 * S, 0); g.lineTo(1.1 * S, 0); g.moveTo(0.3 * S, 0); g.lineTo(0.9 * S, -0.6 * S); g.stroke();
        }
      }
      g.restore();
    }
  }

  // ---- efekty ----
  puffs(r) {
    const out = [], n = 5 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) { const a = Math.PI * (0.1 + 0.8 * (i + Math.random() * 0.6) / n); out.push({ dx: Math.cos(a) * r * 0.7, dy: Math.sin(a) * r * 0.55, r: Math.max(0.5, r * (0.25 + Math.random() * 0.2)) }); }
    return out;
  }
  burst(x, y, r, mound, bomba) {
    if (bomba) { this.shake = 0.25; this.shakeA = 0.6 * this.S; this.flash = 0.06; this.bursts.push({ x, y, r: r * 0.6, age: 0.1, puffs: this.puffs(r * 0.5) }); this.poof(x, y + 1, 10, 1.2); }
    this.bursts.push({ x, y, r: mound ? r * 0.8 : r, age: 0, puffs: this.puffs(mound ? r * 0.8 : r), dbl: !!bomba });
    const n = 10 + ((Math.random() * 5) | 0), k = Math.pow(r / 5, 0.5);
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 + (Math.random() - 0.5) * 2.4, sp = (10 + Math.random() * 18) * (0.7 + k * 0.4) * (mound ? 0.55 : 1);
      this.parts.push({ x: x + (Math.random() - 0.5) * r * 0.5, y: y + 0.3, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 0.2 + Math.random() * 0.3, life: 0.7, life0: 0.7, g: 42 });
    }
    if (!mound && this.h) {
      let ym = 1e9; for (let xx = x - r * 0.5; xx <= x + r * 0.5; xx += 0.5) ym = Math.min(ym, heightAt(this.h, xx));
      const lumps = [], nl = 5 + ((Math.random() * 3) | 0);
      for (let i = 0; i < nl; i++) lumps.push({ dx: (i % 2 ? 1 : -1) * r * (0.95 + Math.random() * 0.35) + (Math.random() - 0.5) * 0.6, r: 0.5 + Math.random() * 0.4 });
      this.hatch.push({ x, r, t: 0, cy: ym + r * 0.95, lumps });
    }
    this.zoom = Math.max(this.zoom, r > 8 ? 0.028 : 0.012);
  }
  poof(x, y, n, s) {
    this.bursts.push({ x, y: y - 1, r: 1 + s * 3, age: 0.1, puffs: this.puffs(1 + s * 3) });
    for (let i = 0; i < n; i++) this.parts.push({ x: x + (Math.random() - 0.5) * 2, y: y + Math.random() * 2, vx: (Math.random() - 0.5) * 14, vy: 4 + Math.random() * 9, r: (0.2 + Math.random() * 0.3) * (0.6 + s), life: 0.5 + Math.random() * 0.4, life0: 0.9, g: 8 });
  }
  flyHat(x, y, barva, hex, dir) {
    const sp = 9 + Math.random() * 7;
    this.hats.push({ x, y, vx: dir * sp * 0.8 + (Math.random() - 0.5) * 2, vy: 18 + Math.random() * 8, rot: 0, spin: (dir || 1) * 10.5, t: 0, rest: 0, st: 0, barva, hex });
  }
  stopa(c, dt) {
    if (c.tx === undefined) { c.tx = c.x; c.ty = c.y; }
    if (Math.hypot(c.x - c.tx, c.y - c.ty) < 1.6) return;
    c.tx = c.x; c.ty = c.y;
    const sp = Math.hypot(c.vx, c.vy) || 30;
    this.trail.push({ x: c.x, y: c.y, life: Math.max(0.3, Math.min(0.9, 22 / sp)) });
    if (this.trail.length > 90) this.trail.shift();
  }
  // efekty za vánočními šiškami (volá hra.js každý snímek pro každou šišku)
  efektSisky(c, dt) {
    if (c.typ === 'j' && c.stav === 'let') { for (let k = 0; k < 2; k++) this.jisk.push({ x: c.x + (Math.random() - 0.5) * 0.5, y: c.y + 1.2 + (Math.random() - 0.5) * 0.5, vx: (Math.random() - 0.5) * 9, vy: -2 + Math.random() * 7, life: 0.35 + Math.random() * 0.35, g: 20, col: Math.random() < 0.5 ? '#ffd24a' : '#ffffff', r: 0.16 + Math.random() * 0.14 }); }
    else if (c.typ === 'f' && c.stav === 'let') { c.efT = (c.efT || 0) - dt; if (c.efT <= 0) { c.efT = 0.05; this.jisk.push({ x: c.x + (Math.random() - 0.5) * 1.2, y: c.y + (Math.random() - 0.5) * 1.2, vx: (Math.random() - 0.5) * 5, vy: (Math.random() - 0.5) * 5 - 1, life: 0.45 + Math.random() * 0.3, g: 2, col: Math.random() < 0.5 ? '#fff6b0' : '#cfeaff', r: 0.16 + Math.random() * 0.16 }); } }
    else if (c.typ === 'l' && c.stav === 'let') { c.efT = (c.efT || 0) - dt; if (c.efT <= 0) { c.efT = 0.06; this.jisk.push({ x: c.x, y: c.y, vx: (Math.random() - 0.5) * 3, vy: 1 + Math.random() * 3, life: 0.4, g: -4, col: Math.random() < 0.35 ? '#ff8a2a' : '#555560', r: 0.14 + Math.random() * 0.14 }); } }
    else if (c.typ === 'i' && c.stav === 'let' && Math.random() < 0.5) this.jisk.push({ x: c.x + (Math.random() - 0.5), y: c.y, vx: (Math.random() - 0.5) * 3, vy: -1, life: 0.5, g: 4, col: '#bfeaff', r: 0.2 });
    else if (c.typ === 'u' && c.stav === 'koule') {
      c.efT = (c.efT || 0) - dt;
      if (c.efT <= 0) { c.efT = 0.05; const dir = c.dir || 1; this.parts.push({ x: c.x - dir * c.r * 0.6, y: c.y + c.r * (0.3 + Math.random() * 1.2), vx: -dir * (4 + Math.random() * 8), vy: 3 + Math.random() * 9, r: 0.2 + Math.random() * 0.25 * Math.min(2, c.r / 2), life: 0.6, life0: 0.6, g: 30 }); }
    } else if (c.typ === 'c' && c.stav === 'klouze') {
      c.efT = (c.efT || 0) - dt;
      if (c.efT <= 0) { c.efT = 0.07; this.parts.push({ x: c.x, y: c.y + 0.5, vx: -(c.dir || 1) * (3 + Math.random() * 5), vy: 4 + Math.random() * 7, r: 0.18 + Math.random() * 0.2, life: 0.5, life0: 0.5, g: 30 }); }
    }
  }
  // doplňkové efekty výbuchu podle druhu střely (volá hra.js po burst): bílé cáknutí `e`, saze `l`
  efektVybuch(e) {
    if (e.typ === 'e') {
      for (let k = 0; k < 8; k++) { const a = Math.PI / 2 + (Math.random() - 0.5) * 2.6, sp = 5 + Math.random() * 8; this.jisk.push({ x: e.x + (Math.random() - 0.5) * 1.5, y: e.y + 0.5, vx: Math.cos(a) * sp * 1.1, vy: Math.sin(a) * sp, life: 0.5, g: 30, col: '#ffffff', r: 0.22 + Math.random() * 0.2, ink: 1 }); }
    } else if (e.typ === 'l' && this.h && !(this.vodaV && this.vodaV(e.x, e.y + 0.3))) {
      const y = heightAt(this.h, e.x);
      if (Math.abs(e.y - y) < 4) this.saze.push({ x: e.x, y, t0: this.t, w: 3.2 });
      for (let k = 0; k < 6; k++) this.jisk.push({ x: e.x + (Math.random() - 0.5) * 2, y: e.y + 0.5, vx: (Math.random() - 0.5) * 9, vy: 2 + Math.random() * 6, life: 0.6, g: 14, col: k % 3 ? '#3a3a44' : '#ff8a2a', r: 0.2 + Math.random() * 0.15 });
    }
  }
  sazeKresli(g) {
    const S = this.S, H = this.H;
    for (let i = this.saze.length - 1; i >= 0; i--) {
      const q = this.saze[i], age = this.t - q.t0;
      if (age > 24 || Math.abs(heightAt(this.h, q.x) - q.y) > 0.5) { this.saze.splice(i, 1); continue; }
      const a = 0.55 * Math.min(1, age / 0.25) * (age < 14 ? 1 : Math.max(0, 1 - (age - 14) / 10));
      g.save(); g.beginPath(); g.moveTo((q.x - q.w * 1.6) * S, H);
      for (let xx = q.x - q.w * 1.6; xx <= q.x + q.w * 1.6 + 0.01; xx += 0.8) g.lineTo(xx * S, H - heightAt(this.h, xx) * S);
      g.lineTo((q.x + q.w * 1.6) * S, H); g.closePath(); g.clip();
      g.translate(q.x * S, H - (q.y - 0.05) * S); g.scale(1, 0.3);
      const rg = g.createRadialGradient(0, 0, 0, 0, 0, q.w * S); rg.addColorStop(0, 'rgba(30,30,40,' + a + ')'); rg.addColorStop(0.6, 'rgba(30,30,40,' + a * 0.7 + ')'); rg.addColorStop(1, 'rgba(30,30,40,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(0, 0, q.w * S, 0, 6.2832); g.fill(); g.restore();
    }
  }
  // zlaté prasátko: události z hra.js
  prasatkoStart() { this.pstart = this.t; this.pskok = null; }
  prasatkoSkok(x0, x1) { this.pskok = { x0, x1, t0: this.t, dur: 0.7 }; }
  prasatkoTrefa(x, y) { this.ppop = { x, y, t0: this.t }; this.pskok = null; }
  // a = atlas {img, meta{fw,fh}} se 3 políčky (stojí, skok, zásah); kreslí se patou na (x, y) o výšce vis u
  prasatkoPolicko(g, a, i, x, y, vis, alpha) {
    const m = a.meta, b = this.bboxPolicka(a, 'pr' + i, i, 0), S = this.S, sc = vis * S / (b[3] - b[1]);
    g.save(); g.translate(x * S, this.H - y * S); if (alpha !== undefined) g.globalAlpha = alpha;
    g.drawImage(a.img, i * m.fw + b[0], b[1], b[2] - b[0], b[3] - b[1], -(b[2] - b[0]) * sc / 2, -(b[3] - b[1]) * sc, (b[2] - b[0]) * sc, (b[3] - b[1]) * sc);
    g.restore();
  }
  prasatkoKresli(g, P) {
    const S = this.S, H = this.H, a = this.spr.prasatko(), t = this.t;
    let x = P.x, up = 0, cell = 0, sc = 1;
    const age = t - this.pstart;
    if (age >= 0 && age < 0.55) { const u = age / 0.55; sc = u < 0.7 ? u / 0.7 * 1.15 : 1.15 - 0.15 * (u - 0.7) / 0.3; cell = 1; }
    const J = this.pskok;
    if (J) { const u = (t - J.t0) / J.dur; if (u >= 1) this.pskok = null; else { x = J.x0 + (J.x1 - J.x0) * (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u)); up = Math.sin(Math.PI * u) * 6; cell = 1; } }
    const hb = Math.sin(t * 6.2832 / 2.2) * 0.25, y0 = heightAt(this.h, x), by = y0 + 1.2 + hb + up;
    // záře jako u ostatních bonusových cílů + slabý stín na zemi
    const hi = Math.max(0, by - y0), sh = 0.12 * Math.max(0.3, 1 - (hi - 1.2) * 0.08);
    g.save(); g.translate(x * S, H - y0 * S); g.beginPath(); g.ellipse(0, 0.1 * S, 1.9 * S * Math.max(0.45, 1 - (hi - 1.2) * 0.07), 0.4 * S, 0, 0, 6.2832); g.fillStyle = 'rgba(34,48,90,' + sh + ')'; g.fill(); g.restore();
    const gy = H - (by + 4.0) * S, gr = 6.2 * S * sc, ga = 0.45 + 0.2 * (0.5 + 0.5 * Math.sin(t * 2.4));
    const rg = g.createRadialGradient(x * S, gy, gr * 0.1, x * S, gy, gr * 1.5); rg.addColorStop(0, 'rgba(255,215,106,' + (ga + 0.12) + ')'); rg.addColorStop(0.5, 'rgba(255,215,106,' + ga * 0.55 + ')'); rg.addColorStop(1, 'rgba(255,215,106,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(x * S, gy, gr * 1.5, 0, 6.2832); g.fill();
    g.save(); g.translate(x * S, H - by * S); g.scale(sc, sc); g.translate(-x * S, -(H - by * S));
    this.prasatkoPolicko(g, a, cell, x, by, 8.2, 1); g.restore();
    // třpytky kolem
    for (let k = 0; k < 8; k++) { const ph = (t * 1.1 + k * 0.37) % 1; if (ph > 0.55) continue; const q = Math.sin(ph / 0.55 * Math.PI) * 0.95 * S, cx = (x + (k - 3.5) * 1.5 + Math.sin(k * 7.1) * 0.8) * S, cy = H - (by + 1.0 + (k * 1.9) % 6.4) * S; g.beginPath(); g.moveTo(cx - q, cy); g.lineTo(cx, cy - q * 0.25); g.lineTo(cx + q, cy); g.lineTo(cx, cy + q * 0.25); g.moveTo(cx, cy - q); g.lineTo(cx + q * 0.25, cy); g.lineTo(cx, cy + q); g.lineTo(cx - q * 0.25, cy); g.fillStyle = '#fff3b0'; g.fill(); }
  }
  prasatkoTrefaKresli(g) {
    const Q = this.ppop; if (!Q) return;
    const S = this.S, H = this.H, age = this.t - Q.t0; if (age > 0.9) { this.ppop = null; return; }
    const a = this.spr.prasatko(), u = age / 0.9, up = u * 4 - u * u * 3;
    this.prasatkoPolicko(g, a, 2, Q.x, Q.y + 1.2 + up, 8.2 * (1 - u * 0.5), 1 - u);
    g.save(); g.globalAlpha = 1 - u; g.strokeStyle = '#ffc93c'; g.lineWidth = 0.22 * S; g.lineCap = 'round'; g.beginPath();
    for (let i = 0; i < 10; i++) { const an = i * Math.PI / 5 + 0.2, r0 = (1.8 + 1.4 * u) * S, r1 = (2.6 + 3 * u) * S; g.moveTo(Q.x * S + Math.cos(an) * r0, H - (Q.y + 2.8) * S - Math.sin(an) * r0); g.lineTo(Q.x * S + Math.cos(an) * r1, H - (Q.y + 2.8) * S - Math.sin(an) * r1); }
    g.stroke(); g.restore();
  }
  kradezCepice(x0, y0, x1, y1, barva, hex) { this.kr.push({ x0, y0, x1, y1, t: 0, barva, hex }); }
  tycinka(e) { this.tyc.push({ x: e.x, y: e.y, vx: e.vx * 0.3, vy: e.vy * 0.3, rot: 0, spin: (Math.random() < 0.5 ? -1 : 1) * 7, life: 1.2 }); }
  reset() { this.jez = null; this.ruiny = []; this.shardy = []; this.jisk = []; this.tyc = []; this.kr = []; this.parts = []; this.hats = []; this.bursts = []; this.trail = []; this.hatch = []; this.saze = []; this.ppop = null; this.pskok = null; this.pstart = -9; this.zoom = 0; }

  // pády stromů: patu usazuje nejnižší výška pod kmenem ±1,5 u, ponor 0,3 u; zmizelá zem = pád ze scény s obláčkem
  padStep(dt) {
    if (!this.pads || !this.h) return;
    for (const q of this.pads) {
      const s = this.padS[q.id]; if (!s || s.gone) continue;
      const tg = padSed(this.h, q.x, q.v), bezZeme = tg < 1.2;
      if (!bezZeme && s.vy === 0 && tg >= s.y - 1e-3) { s.y = tg; continue; }
      if (!bezZeme && tg > s.y) { s.y = tg; s.vy = 0; continue; }
      s.vy += 130 * dt; const y0 = s.y; s.y -= s.vy * dt;
      if (bezZeme) { if (s.y < -22) { s.gone = true; this.bursts.push({ x: q.x, y: 1, r: 4, age: 0.1, puffs: this.puffs(4) }); } continue; }
      if (s.y <= tg) { const d = y0 - tg; s.y = tg; s.vy = 0; if (d > 0.5) this.bursts.push({ x: q.x, y: tg, r: Math.min(5, 1.5 + d * 0.4), age: 0.1, puffs: this.puffs(2.5) }); }
    }
  }

  update(dt, wind) {
    this.t += dt; this.padStep(dt);
    // vánice: plynulý náběh/doběh 0..1; hnané sněhové čárky podle větru (jen při vánici)
    this.stormK += (this.stormTo - this.stormK) * Math.min(1, dt * 0.9); if (Math.abs(this.stormTo - this.stormK) < 0.004) this.stormK = this.stormTo;
    if (this.stormK > 0.02) {
      if (!this.stormFl.length) for (let i = 0; i < 80; i++) this.stormFl.push({ x: Math.random() * 180 - 10, y: Math.random() * 100, v: 0.75 + Math.random() * 0.5 });
      const wv = (wind || 0), sg = wv >= 0 ? 1 : -1, sp = 22 + Math.abs(wv) * 34;
      for (const f of this.stormFl) { f.x += sg * sp * f.v * dt; f.y -= (10 + Math.abs(wv) * 4) * f.v * dt; if (f.y < -4 || f.x > 172 || f.x < -12) { f.y = 96 + Math.random() * 6; f.x = sg > 0 ? -10 + Math.random() * 60 : 150 + Math.random() * 30; if (Math.random() < 0.4) f.x = Math.random() * 170 - 5; } }
    }
    if (this.rb && this.vodaL !== null && this.vodaL > this.vodaMin + 1e-4) { this.vodaL = Math.max(this.vodaMin, this.vodaL - this.vodaRate * dt); this.terDirty = true; }
    this.cloudX += (0.3 + (wind || 0) * 0.3) * this.S * dt;
    const h = this.h;
    for (let i = this.parts.length - 1; i >= 0; i--) { const p = this.parts[i]; p.life -= dt; if (p.life <= 0) { this.parts.splice(i, 1); continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    for (let i = this.jisk.length - 1; i >= 0; i--) { const p = this.jisk[i]; p.life -= dt; if (p.life <= 0) { this.jisk.splice(i, 1); continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    for (let i = this.kr.length - 1; i >= 0; i--) { this.kr[i].t += dt; if (this.kr[i].t > 0.8) this.kr.splice(i, 1); }
    for (let i = this.tyc.length - 1; i >= 0; i--) { const p = this.tyc[i]; p.life -= dt; if (p.life <= 0) { this.tyc.splice(i, 1); continue; } p.vy -= 40 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt; }
    for (let i = this.shardy.length - 1; i >= 0; i--) { const q = this.shardy[i]; q.life -= dt; if (q.life <= 0) { this.shardy.splice(i, 1); continue; } q.vy -= 40 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.spin * dt; }
    for (let i = this.bursts.length - 1; i >= 0; i--) { this.bursts[i].age += dt; if (this.bursts[i].age > 0.7) this.bursts.splice(i, 1); }
    for (let i = this.trail.length - 1; i >= 0; i--) { this.trail[i].life -= dt; if (this.trail[i].life <= 0) this.trail.splice(i, 1); }
    for (let i = this.hatch.length - 1; i >= 0; i--) { this.hatch[i].t += dt; if (this.hatch[i].t > 6) this.hatch.splice(i, 1); }
    for (const f of this.hats) {
      if (!f.rest) {
        f.vy -= 38 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.spin * dt; f.t = (f.t || 0) + dt;
        if (f.x < 4) { f.x = 4; f.vx = Math.abs(f.vx) * 0.4; } else if (f.x > 156) { f.x = 156; f.vx = -Math.abs(f.vx) * 0.4; }
        const gy = heightAt(h, f.x);
        if (f.y < gy + 0.5 && f.vy < 0) { f.rest = 1; f.y = gy + 0.3; f.rot = (Math.random() - 0.5) * 0.9; this.poof(f.x, gy + 0.5, 3, 0.3); }
      } else {
        // ztracená čepice se na svahu skutálí dolů
        const sl = slopeAt(h, f.x);
        if (Math.abs(sl) > 0.4) { f.x -= Math.sign(sl) * Math.min(9, 7 * Math.abs(sl)) * dt; f.x = Math.max(2, Math.min(158, f.x)); f.rot += -Math.sign(sl) * 5 * dt; }
        f.y = heightAt(h, f.x) + 0.3;
        if (f.x < 6.5 || f.x > 153.5) f.fade = (f.fade || 0) + dt;   // u okraje obrazovky ležet nemá: zmizí
      }
    }
    for (let i = this.hats.length - 1; i >= 0; i--) if (this.hats[i].fade > 1.2) this.hats.splice(i, 1);
    for (let i = this.pops.length - 1; i >= 0; i--) { this.pops[i].t += dt; if (this.pops[i].t > 0.4) this.pops.splice(i, 1); }
    if (this.shake > 0) this.shake -= dt; if (this.flash > 0) this.flash -= dt;
    this.ruinyUpdate(dt); this.jezisekUpdate(dt);
    this.zoom *= Math.exp(-dt * 5);
    const w = (wind || 0) * 9;
    for (const f of this.flakes) {
      const L = f.c;
      f.x += (w * (0.5 + L * 0.35) + Math.sin(this.t * (0.7 + L * 0.2) * f.v + f.s) * (0.8 + L * 1.1)) * dt; f.y -= (2 + L * 2.6) * f.v * dt;
      if (f.y < -3) { f.y = 94; f.x = Math.random() * 170 - 5; }
      if (f.x > 168) f.x = -6; else if (f.x < -8) f.x = 166;
    }
  }

  // ---- Ježíšek: andílek přiletí obloukem, vznáší se nad zvířátkem, upustí dárek, zamává a odletí ----
  jezisekStart(o) {
    const doba = o.doba || 3.7, tx = o.x, feet = o.y, kk = this.k || 1, strop = (632 - 112) / (8 * kk) - 13.5, // nejvyšší výška těla: celý Ježíšek (24 u) je pod horním HUD a uvnitř obrazovky
      hy = Math.max(feet + 11, Math.min(feet + 20, strop, 70)), left = tx < 80, side = left ? 1 : -1;
    // přilétá z druhé strany obrazovky širokým obloukem k příjemci (ne podél okraje), dárek dopadne vedle zvířátka na zem
    const sx = left ? Math.min(150, tx + 62) : Math.max(10, tx - 62);
    this.jez = { t: 0, doba, rychl: o.rychl || 1, tx, feet, hx: tx - side * 1.5, hy, sx, sy: Math.min(84, hy + 22), dir: 1, side, box: null, popped: false, o, x: sx, y: Math.min(84, hy + 22), fr: 0 };
  }
  jezisekUpdate(dt) {
    const J = this.jez; if (!J) return;
    const d = dt * J.rychl * (3.7 / J.doba); J.t += d; const D0 = 3.7; // časová osa animace je 3,7 s, skutečná délka = doba
    const t = J.t, ez = (u) => 1 - Math.pow(1 - u, 3);
    if (t < 1.1) { const u = ez(Math.min(1, t / 1.1)); J.x = J.sx + (J.hx - J.sx) * u; J.y = J.sy + (J.hy - J.sy) * u + Math.sin(Math.PI * u) * 12; J.dir = J.hx > J.sx ? 1 : -1; J.fr = Math.floor(t * 10) % 4; }
    else if (t < 3.0) { J.x = J.hx + Math.sin(t * 3) * 0.5; J.y = J.hy + Math.sin(t * 4.2) * 0.45; J.fr = t < 1.5 ? 4 : t < 2.3 ? 5 : 6; }
    else { const u = Math.min(1, (t - 3.0) / (D0 - 3.0)); J.x = J.hx - J.side * 75 * u * u; J.y = J.hy + 12 * u * u; J.fr = 7; J.dir = -J.side; }
    // zlatá stopa jisker
    if (t < D0) for (let k = 0; k < 2; k++) this.jisk.push({ x: J.x - J.dir * 1 + (Math.random() - 0.5) * 2, y: J.y - 2 + (Math.random() - 0.5) * 3, vx: (Math.random() - 0.5) * 3, vy: -1 - Math.random() * 3, life: 0.5 + Math.random() * 0.4, g: 3, col: Math.random() < 0.5 ? '#ffd24a' : '#fff3b0', r: 0.2 + Math.random() * 0.15 });
    // dárek spadne na zvířátko, odskočí a prskne
    if (t >= 1.6 && !J.box && !J.popped) J.box = { x: J.hx + J.dir * 1.5, y: J.hy - 4, vy: 0, odskok: 0, t: 0, gx: J.tx + J.side * 3.6 };
    const B = J.box;
    if (B) {
      B.t += d; B.vy -= 60 * d; B.y += B.vy * d; B.x += (B.gx - B.x) * Math.min(1, d * 6);
      const top = heightAt(this.h, B.gx) + 0.1;
      if (B.y <= top && B.vy < 0) { if (B.odskok < 1) { B.odskok++; B.y = top; B.vy = 11; } else { B.y = top; } }
      if (B.odskok >= 1 && B.y <= top + 0.01 && B.vy <= 0 && !J.popped) {
        J.popped = true; J.box = null;
        this.pops.push({ x: B.x, y: top + 1, y0: top, typ: 'darek', t: 0 }); this.poof(B.x, top, 10, 0.7);
        for (let k = 0; k < 18; k++) { const a = Math.random() * 6.2832, v = 6 + Math.random() * 12; this.jisk.push({ x: B.x, y: top + 1, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 3, life: 0.7, g: 14, col: k % 2 ? '#ffd24a' : '#ffffff', r: 0.28 }); }
        if (J.o.onPop) J.o.onPop();
      }
    }
    if (t >= D0) { const f = J.o.onDone; this.jez = null; if (f) f(); }
  }
  jezisekKresli(g) {
    const J = this.jez; if (!J) return;
    const S = this.S, H = this.H, a = this.spr.jezisek(), m = a.meta, dh = 24 * S, sc = dh / m.fh, col = J.fr % 4, row = (J.fr / 4) | 0;
    g.save(); g.translate(J.x * S, H - J.y * S);
    if (J.dir < 0 && J.fr !== 6) g.scale(-1, 1);
    g.rotate(J.fr === 7 ? -0.35 : J.fr < 4 ? 0.08 : 0);
    g.drawImage(a.img, col * m.fw, row * m.fh, m.fw, m.fh, -m.kotva[0] * m.fw * sc, -m.kotva[1] * m.fh * sc, m.fw * sc, m.fh * sc);
    g.restore();
    if (J.box) {
      const d = this.spr.darek(this.darekIdx(J.vi !== undefined ? J.vi : 7));
      if (d && d.img) { const iw = d.img.width || d.img.naturalWidth, ih = d.img.height || d.img.naturalHeight, dw = 4.4 * S, dh2 = dw * ih / iw; g.save(); g.translate(J.box.x * S, H - J.box.y * S); g.rotate(Math.sin(J.box.t * 9) * 0.25); g.drawImage(this.mensi(d.img, dw, dh2), -dw / 2, -dh2 * (1 - d.base), dw, dh2); g.restore(); }
    }
  }

  // ---- kreslení postavy ----
  // viditelný obdélník kresleného políčka atlasu (bez průhledných okrajů), cache po obrázku a políčku
  bboxPolicka(a, fi, col, row) {
    const im = a.img, m = a.meta, key = '_bb' + fi;
    if (im[key]) return im[key];
    // předpočítané okraje ze spr.json (test/_bbox_atlasy.py) – bez getImageData, které na TV při nové póze (dopad) cuklo o ~0,25 s
    const bbJ = this.spr && this.spr.json && this.spr.json.bb;
    if (bbJ && typeof fi === 'number') {
      const sm = /\/([a-z]+_[0-7])\.png/.exec(im.src || ''), arr = sm && bbJ[sm[1]];
      if (arr && arr[fi] && arr[fi][2] <= m.fw && arr[fi][3] <= m.fh) { im[key] = arr[fi]; return arr[fi]; }
    }
    let r = [0, 0, m.fw, m.fh];
    try {
      // malé plátno (≤ 4096 px plochy): zůstane v běžné paměti, getImageData nečeká na grafiku (na TV to brzdilo každou novou pózu)
      const k = Math.max(1, Math.ceil(Math.sqrt(m.fw * m.fh / 4096))), w = Math.ceil(m.fw / k), h = Math.ceil(m.fh / k);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.drawImage(im, col * m.fw, row * m.fh, m.fw, m.fh, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (d[(yy * w + xx) * 4 + 3] > 24) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
      if (x1 >= x0) r = [Math.max(0, x0 * k), Math.max(0, y0 * k), Math.min(m.fw, (x1 + 1) * k), Math.min(m.fh, (y1 + 1) * k)];
    } catch (err) { /* zakalený canvas = celé políčko */ }
    im[key] = r; return r;
  }
  // skutečný obdélník nakreslené postavy v návrhovém prostoru 1280×720 (po zvednutí, zmenšení, skoku, otočení)
  zapisRect(e, a, fi, col, row, sck, px, py) {
    const m = a.meta, b = this.bboxPolicka(a, fi, col, row), S = this.S, kk = this.k;
    const ax = m.kotva[0] * m.fw, ay = m.kotva[1] * m.fh, mir = e.mir ? -1 : 1;
    const cs = Math.cos(e.rot || 0), sn = Math.sin(e.rot || 0), yo = (e.yoff || 0) * S;
    const k2 = 1280 / this.W, ox = (this.W / 2) * (1 - kk), oy = this.H - this.liftU * S - this.H * kk;
    let X0 = 1e9, Y0 = 1e9, X1 = -1e9, Y1 = -1e9;
    for (let i = 0; i < 4; i++) {
      const lx = ((i & 1 ? b[2] : b[0]) - ax) * sck * mir, ly = ((i & 2 ? b[3] : b[1]) - ay) * sck + yo;
      const wx = px + lx * cs - ly * sn, wy = py + lx * sn + ly * cs;
      const dx = (ox + kk * wx) * k2, dy = (oy + kk * wy) * k2;
      if (dx < X0) X0 = dx; if (dx > X1) X1 = dx; if (dy < Y0) Y0 = dy; if (dy > Y1) Y1 = dy;
    }
    this.zrNew[e.pid] = [X0, Y0, X1, Y1];
  }

  // stín zvířátka: úzký pás kopírující sníh; kreslí se samostatně PŘED čepicemi na sněhu, aby je nepřekryl
  stinPostavy(g, e) {
    const S = this.S, r = 3.1, n = 10;
    g.fillStyle = '#b9d4f2'; g.beginPath();
    for (let i = 0; i <= n; i++) { const x = e.x - r + (2 * r * i) / n, y = heightAt(this.h, x) - 0.12; if (i) g.lineTo(x * S, this.H - y * S); else g.moveTo(x * S, this.H - y * S); }
    for (let i = n; i >= 0; i--) { const u = (2 * i) / n - 1, x = e.x + u * r, y = heightAt(this.h, x) - 0.12 - 1.0 * Math.sqrt(Math.max(0, 1 - u * u)); g.lineTo(x * S, this.H - y * S); }
    g.closePath(); g.fill();
  }
  // Jeden snímek postavy předem zmenšený na velikost na obrazovce. Kreslit přímo z celého listu
  // (1280×2520 px na zvíře a barvu) je na televizi (Tizen, Chromium 63) extrémně pomalé:
  // 8 listů se nevejde do paměti grafiky a každé drawImage je znovu nahrává (10 fps → 60 fps).
  snimekPostavy(img, sx, sy, sw, sh, dw, dh) {
    let c = this._snc;
    if (!c || c.size > 900) { c = this._snc = new Map(); this._sncN = 0; }
    let per = c.get(img); if (!per) { per = {}; c.set(img, per); }
    const bw = Math.max(1, Math.ceil(dw / 2) * 2), bh = Math.max(1, Math.ceil(dh * bw / dw));
    const k = sx + ',' + sy + ',' + bw;
    let cv = per[k];
    // první snímek dané velikosti: ostatní políčka listu zařadit do fronty, která se dodělává po kouscích
    // (dřív se list dělal celý najednou – na TV to při startu kola zablokovalo obraz na ~0,7 s)
    if (!cv && arguments.length > 7 && !per['w' + bw]) {
      per['w' + bw] = 1;
      const m = arguments[7], rows = Math.floor((img.naturalHeight || img.height) / sh), q0 = this._sncQ || (this._sncQ = []);
      for (let r = 0; r < rows; r++) for (let q = 0; q < m.cols; q++) if (q * sw !== sx || r * sh !== sy) q0.push([img, q * sw, r * sh, sw, sh, dw, dh]);
    }
    if (!cv) {
      if (++this._sncN > 1500) { this._snc = null; return img; }
      cv = document.createElement('canvas'); cv.width = bw; cv.height = bh;
      const x = cv.getContext('2d'); x.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in x) x.imageSmoothingQuality = 'high';
      // zmenšení ve dvou krocích, ať jsou hrany hladké i bez imageSmoothingQuality
      if (sw > bw * 2.5) {
        const t = document.createElement('canvas'); t.width = bw * 2; t.height = bh * 2;
        const tx = t.getContext('2d'); tx.imageSmoothingEnabled = true; tx.drawImage(img, sx, sy, sw, sh, 0, 0, t.width, t.height);
        x.drawImage(t, 0, 0, bw, bh);
      } else x.drawImage(img, sx, sy, sw, sh, 0, 0, bw, bh);
      per[k] = cv;
    }
    return cv;
  }
  // Celý atlas postavy zmenšený na velikost na obrazovce do jednoho listu (Petr 24. 12.: cukání na TV).
  // Na Tizenu velká pozadí vytlačují atlas z paměti dekódovaných obrázků, takže zmenšování po jednotlivých políčkách
  // dekódovalo celé PNG pokaždé znovu (~65 ms). List se udělá jedním tahem (jedno dekódování) a kreslí se z něj výřezy.
  // Velikost se zaokrouhlí; list o ±30 % jiné velikosti se použije znovu (drobné zvětšení při zásahu apod.).
  snimekList(img, m, dw, dh) {
    const nw = img.naturalWidth || img.width, nh = img.naturalHeight || img.height;
    if (!nw || !nh || !m.cols) return null;
    let c = this._slc; if (!c) c = this._slc = new Map();
    let per = c.get(img); if (!per) { per = []; c.set(img, per); }
    for (const L of per) if (dw > L.bw * 0.77 && dw < L.bw * 1.3) return L;
    if (per.length >= 3) return per[per.length - 1];
    const cols = m.cols, rows = Math.floor(nh / m.fh);
    const bw = Math.max(2, Math.ceil(dw / 2) * 2), bh = Math.max(2, Math.ceil(m.fh * bw / m.fw));
    const cv = document.createElement('canvas'); cv.width = cols * bw; cv.height = rows * bh;
    const x = cv.getContext('2d'); x.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in x) x.imageSmoothingQuality = 'high';
    if (m.fw > bw * 2.5) { // ve dvou krocích kvůli hladkým hranám
      const t = document.createElement('canvas'); t.width = cols * bw * 2; t.height = rows * bh * 2;
      const tx = t.getContext('2d'); tx.imageSmoothingEnabled = true; tx.drawImage(img, 0, 0, cols * m.fw, rows * m.fh, 0, 0, t.width, t.height);
      x.drawImage(t, 0, 0, cv.width, cv.height);
    } else x.drawImage(img, 0, 0, cols * m.fw, rows * m.fh, 0, 0, cv.width, cv.height);
    const L = { cv, bw, bh }; per.push(L); return L;
  }
  // Celý obrázek (strom, rekvizita, dárek) předem zmenšený na velikost na obrazovce – na TV je kreslení
  // z velkého zdroje se zmenšením v každém snímku hlavní brzda. Malé zdroje se kreslí rovnou.
  mensi(im, dw, dh) {
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
    if (!iw || !ih || iw * ih < 90000 || iw < dw * 1.6 || (im.complete === false)) return im;
    let c = this._mnc; if (!c || c.size > 400) { c = this._mnc = new Map(); }
    let per = c.get(im); if (!per) { per = {}; c.set(im, per); }
    const bw = Math.max(2, Math.ceil(dw / 4) * 4), k = bw;
    let cv = per[k];
    if (!cv) {
      const bh = Math.max(2, Math.ceil(bw * ih / iw));
      cv = document.createElement('canvas'); cv.width = bw; cv.height = bh;
      const x = cv.getContext('2d'); x.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in x) x.imageSmoothingQuality = 'high';
      if (iw > bw * 2.5) {
        const t = document.createElement('canvas'); t.width = bw * 2; t.height = bh * 2;
        const tx = t.getContext('2d'); tx.imageSmoothingEnabled = true; tx.drawImage(im, 0, 0, t.width, t.height);
        x.drawImage(t, 0, 0, bw, bh);
      } else x.drawImage(im, 0, 0, bw, bh);
      per[k] = cv;
    }
    return cv;
  }
  postava(e) {
    const g = this.g, S = this.S;
    const a = this.spr.postava(e.zv, e.barva, e.hex), m = a.meta;
    const anim = m.anim[e.an] || m.anim.klid || [0];
    const fi = anim[Math.min(anim.length - 1, Math.max(0, e.f | 0))] || 0;
    const sc = (VYSKA_POSTAVY / (m.vyska * m.fh)) * S;
    const col = fi % m.cols, row = (fi / m.cols) | 0;
    const px = Math.round(e.x * S), py = Math.round(this.H - (e.y + (e.hop || 0) - (e.sink || 0)) * S);
    // stín: úzký pás, který kopíruje povrch sněhu (nepřečuhuje přes hranu)
    if (this.h && !e.bezStinu && !this.stinyHotove) this.stinPostavy(g, e);
    if (false) {
      const r = 3.1, n = 10;
      g.fillStyle = '#b9d4f2'; g.beginPath();
      for (let i = 0; i <= n; i++) { const x = e.x - r + (2 * r * i) / n, y = heightAt(this.h, x) - 0.12; if (i) g.lineTo(x * S, this.H - y * S); else g.moveTo(x * S, this.H - y * S); }
      for (let i = n; i >= 0; i--) { const u = (2 * i) / n - 1, x = e.x + u * r, y = heightAt(this.h, x) - 0.12 - 1.0 * Math.sqrt(Math.max(0, 1 - u * u)); g.lineTo(x * S, this.H - y * S); }
      g.closePath(); g.fill();
    }
    const mrtvy = !!e.dead, ksc = (mrtvy ? 0.85 : 1) * (e.sc || 1);
    g.save();
    g.translate(px, py);
    g.rotate(e.rot || 0);
    if (e.yoff) g.translate(0, e.yoff * S);
    if (e.an === 'klid' || e.an === 'mir') g.scale(1, 1 + 0.012 * Math.sin(this.t * 6.2832 / 2.4 + (e.seed || e.x)));
    if (e.mir) g.scale(-1, 1);
    if (e.fk) g.scale(e.fk, 1);
    if (e.sq) g.scale(1, e.sq);
    const dw = m.fw * sc * ksc, dh = m.fh * sc * ksc;
    const L = a.real && a.img.complete !== false ? this.snimekList(a.img, m, m.fw * sc, m.fh * sc) : null;
    if (L) g.drawImage(L.cv, col * L.bw, row * L.bh, L.bw, L.bh, -m.kotva[0] * dw, -m.kotva[1] * dh, dw, dh);
    else if (a.real && a.img.complete !== false) g.drawImage((ksc === 1 ? this.snimekPostavy(a.img, col * m.fw, row * m.fh, m.fw, m.fh, dw, dh, m) : this.snimekPostavy(a.img, col * m.fw, row * m.fh, m.fw, m.fh, dw, dh)), -m.kotva[0] * dw, -m.kotva[1] * dh, dw, dh);
    else g.drawImage(a.img, col * m.fw, row * m.fh, m.fw, m.fh, -m.kotva[0] * dw, -m.kotva[1] * dh, dw, dh);
    g.restore();
    if (a.real) this.zapisRect(e, a, fi, col, row, sc * ksc, px, py);
    if (e.zmrz) this.ledBlok(g, px, py);
    if (mrtvy) this.zasypanaZnak(g, e);
    if (e.mound) { // sněhová kupka přes spodek zasypaného
      const bx = e.x * S, by = this.H - e.y * S;
      g.beginPath(); g.moveTo(bx - 3.9 * S, by + 0.4 * S); g.bezierCurveTo(bx - 3.2 * S, by - 2.9 * S, bx + 3.2 * S, by - 2.9 * S, bx + 3.9 * S, by + 0.4 * S); g.closePath();
      g.fillStyle = SNIH; g.fill(); g.lineWidth = Math.max(1.4, S * 0.18); g.strokeStyle = INK; g.stroke();
    }
  }

  // zmrzlé zvíře: průsvitný modrý ledový kvádr s jiskřičkami mrazu
  ledBlok(g, px, py) {
    const S = this.S, w = 7.6 * S, h = 10.6 * S, x = px - w / 2, y = py - h + 0.5 * S, t = this.t;
    g.save(); g.lineJoin = 'round';
    rrect(g, x, y, w, h, 1.1 * S); g.fillStyle = 'rgba(143,208,248,0.55)'; g.fill();
    g.save(); rrect(g, x, y, w, h, 1.1 * S); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.moveTo(x + 0.7 * S, y + 0.5 * S); g.lineTo(x + 3.2 * S, y + 0.5 * S); g.lineTo(x + 0.7 * S, y + 4.8 * S); g.closePath(); g.fill();
    g.fillStyle = 'rgba(47,134,220,0.28)'; g.fillRect(x, y + h - 1.5 * S, w, 1.5 * S); g.fillRect(x + w - 1.3 * S, y, 1.3 * S, h);
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 0.22 * S; g.beginPath(); g.moveTo(x + 1.2 * S, y + 7.5 * S); g.lineTo(x + 3.4 * S, y + 5.2 * S); g.moveTo(x + 1.2 * S, y + 5.9 * S); g.lineTo(x + 2.3 * S, y + 4.8 * S); g.stroke();
    g.restore();
    rrect(g, x, y, w, h, 1.1 * S); g.lineWidth = Math.max(1.6, 0.2 * S); g.strokeStyle = INK; g.stroke();
    g.fillStyle = '#ffffff';
    for (let k = 0; k < 3; k++) { const ph = (t * 1.3 + k * 0.37) % 1; if (ph > 0.5) continue; const q = Math.sin(ph / 0.5 * Math.PI) * 0.8 * S, cx = x + (1.6 + k * 2.2) * S, cy = y + (2 + (k * 3.7) % 6) * S; g.beginPath(); g.moveTo(cx - q, cy); g.lineTo(cx, cy - q * 0.25); g.lineTo(cx + q, cy); g.lineTo(cx, cy + q * 0.25); g.moveTo(cx, cy - q); g.lineTo(cx + q * 0.25, cy); g.lineTo(cx, cy + q); g.lineTo(cx - q * 0.25, cy); g.fill(); }
    g.restore();
  }

  // sněhová koule: bílá, modrý srpek stínu, otáčející se tečky; nese-li zvíře, je uvnitř a točí se s ní
  kouleKresli(g, c, f) {
    const S = this.S, H = this.H, R = c.r * S, hop = c.skok > 0 ? Math.sin(Math.min(1, c.skok / 0.45) * Math.PI) * 1.4 : 0;
    const cx = c.x * S, cy = H - (c.y + c.r * 0.92 + hop) * S, TAU = 6.2832;
    g.save(); g.translate(cx, cy);
    g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fillStyle = '#ffffff'; g.fill();
    g.save(); g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
    g.beginPath(); g.arc(0, 0, R * 1.05, 0, TAU); g.arc(-R * 0.25, -R * 0.3, R * 0.98, 0, TAU, true); g.fillStyle = '#a4c6ee'; g.fill();
    g.fillStyle = '#9ec0e6'; g.rotate(c.ang || 0);
    for (let k = 0; k < 6; k++) { const a = k * 1.05, q = R * (0.35 + 0.18 * (k % 3)); g.beginPath(); g.arc(Math.cos(a) * q, Math.sin(a) * q, R * (0.07 + 0.03 * (k % 2)), 0, TAU); g.fill(); }
    g.restore();
    g.beginPath(); g.arc(0, 0, R, 0, TAU); g.lineWidth = Math.max(1.6, 0.22 * S); g.lineJoin = 'round'; g.strokeStyle = INK; g.stroke();
    g.restore();
    if (c.nese && f && f.ents) {
      const pe = f.ents.find((q) => q.pid === c.nese);
      if (pe) this.postava(Object.assign({}, pe, { x: c.x, y: c.y + c.r * 0.92 + hop, rot: c.ang || 0, sc: Math.min(0.9, (2 * c.r + 1.2) / 9), yoff: 3.4, bezStinu: true, skryt: false, an: 'radost', f: 0 }));
    }
  }

  novaSiska(g, c, f) {
    const S = this.S, H = this.H;
    if (c.typ === 'u' && c.stav === 'koule') { this.kouleKresli(g, c, f); return; }
    if (c.stav === 'jiskri') {
      g.fillStyle = '#ffd24a'; g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(1, 0.1 * S); g.lineCap = 'round';
      for (const q of c.iskry) {
        if (!q.zije || q.d > 0) continue;
        g.beginPath(); g.moveTo(q.x * S, H - q.y * S); g.lineTo(q.x * S, H - (q.y + 1.6) * S); g.stroke();
        g.beginPath(); g.arc(q.x * S, H - q.y * S, 0.42 * S, 0, 6.2832); g.fill();
      }
      return;
    }
    if (c.typ === 'e') { // sněhová koule: bílá, modrošedý stín, inkoustový obrys
      const x = c.x * S, y = H - c.y * S, r = 1.1 * S, TAU = 6.2832;
      g.save(); g.translate(x, y); g.rotate(c.t * 5);
      g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = '#ffffff'; g.fill();
      g.save(); g.beginPath(); g.arc(0, 0, r, 0, TAU); g.clip();
      g.beginPath(); g.arc(0, 0, r * 1.1, 0, TAU); g.arc(-r * 0.3, -r * 0.35, r * 0.95, 0, TAU, true); g.fillStyle = '#c3daf4'; g.fill();
      g.fillStyle = '#9ec0e6'; g.beginPath(); g.arc(r * 0.35, r * 0.2, r * 0.12, 0, TAU); g.arc(-r * 0.1, r * 0.5, r * 0.09, 0, TAU); g.fill();
      g.restore();
      g.beginPath(); g.arc(0, 0, r, 0, TAU); g.lineWidth = Math.max(1.5, S * 0.18); g.strokeStyle = INK; g.stroke(); g.restore(); return;
    }
    if (c.typ === 'f') { // kouzelná vločka: šestiramenná hvězda se září, točí se a jiskří
      const x = c.x * S, y = H - c.y * S, R = 1.9 * S, tw = 0.5 + 0.5 * Math.sin(this.t * 14);
      if (!this.vlockaGl) { const q = Math.round(R * 2.6), cv = mkCanvas(q * 2, q * 2), a = cv.getContext('2d'), gr = a.createRadialGradient(q, q, R * 0.2, q, q, q); gr.addColorStop(0, 'rgba(255,250,200,0.8)'); gr.addColorStop(0.4, 'rgba(190,230,255,0.35)'); gr.addColorStop(1, 'rgba(190,230,255,0)'); a.fillStyle = gr; a.fillRect(0, 0, q * 2, q * 2); this.vlockaGl = cv; }
      const gl = this.vlockaGl; g.globalAlpha = 0.7 + 0.3 * tw; g.drawImage(gl, x - gl.width / 2, y - gl.height / 2); g.globalAlpha = 1;
      g.save(); g.translate(x, y); g.rotate(c.spin || 0); g.lineJoin = 'round';
      g.beginPath(); for (let k = 0; k < 12; k++) { const rr = k % 2 ? R * 0.42 : R, a = -Math.PI / 2 + k * Math.PI / 6; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.closePath();
      g.fillStyle = '#e3f4ff'; g.fill(); g.lineWidth = Math.max(1.5, S * 0.16); g.strokeStyle = INK; g.stroke();
      g.beginPath(); for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + k * Math.PI / 3; g.moveTo(0, 0); g.lineTo(Math.cos(a) * R * 0.82, Math.sin(a) * R * 0.82); } g.lineWidth = Math.max(1, S * 0.08); g.strokeStyle = '#8fbfe8'; g.stroke();
      g.beginPath(); g.arc(0, 0, R * 0.2, 0, 6.2832); g.fillStyle = '#fffbe0'; g.fill(); g.lineWidth = Math.max(1, S * 0.08); g.strokeStyle = INK; g.stroke();
      g.restore();
      const q = (0.5 + 0.5 * tw) * 0.9 * S; g.beginPath(); g.moveTo(x + R * 0.9 - q, y - R * 0.9); g.lineTo(x + R * 0.9, y - R * 0.9 - q * 0.3); g.lineTo(x + R * 0.9 + q, y - R * 0.9); g.lineTo(x + R * 0.9, y - R * 0.9 + q * 0.3); g.moveTo(x + R * 0.9, y - R * 0.9 - q); g.lineTo(x + R * 0.9 + q * 0.3, y - R * 0.9); g.lineTo(x + R * 0.9, y - R * 0.9 + q); g.lineTo(x + R * 0.9 - q * 0.3, y - R * 0.9); g.fillStyle = '#fff6b0'; g.fill();
      return;
    }
    if (c.typ === 'l') { // uhlík: tmavá fasetovaná hrouda, žhavý bod, kouř
      const x = c.x * S, y = H - c.y * S, R = 1.25 * S; g.save(); g.translate(x, y); g.rotate(c.t * 6); g.lineJoin = 'round';
      const P = [[-1, 0.2], [-0.6, -0.85], [0.2, -1], [1, -0.4], [0.85, 0.7], [-0.2, 1]];
      g.beginPath(); P.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0] * R, p[1] * R)); g.closePath();
      g.fillStyle = '#3a3a44'; g.fill();
      g.save(); g.clip();
      g.fillStyle = '#5b5b68'; g.beginPath(); g.moveTo(-R, R * 0.2); g.lineTo(-R * 0.6, -R * 0.85); g.lineTo(R * 0.2, -R); g.lineTo(0, -R * 0.1); g.closePath(); g.fill();
      g.fillStyle = '#25252d'; g.beginPath(); g.moveTo(0, -R * 0.1); g.lineTo(R, -R * 0.4); g.lineTo(R * 0.85, R * 0.7); g.lineTo(-R * 0.2, R); g.closePath(); g.fill();
      g.restore();
      g.beginPath(); P.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0] * R, p[1] * R)); g.closePath(); g.lineWidth = Math.max(1.5, S * 0.16); g.strokeStyle = INK; g.stroke();
      const em = 0.6 + 0.4 * Math.sin(this.t * 18 + c.x);
      g.beginPath(); g.arc(R * 0.3, R * 0.3, R * (0.16 + 0.05 * em), 0, 6.2832); g.fillStyle = em > 0.8 ? '#ffd24a' : '#ff8a2a'; g.fill(); g.restore(); return;
    }
    if (c.typ === 'u') { // koule ještě letí: malá hrouda
      g.save(); g.translate(c.x * S, H - c.y * S); g.beginPath(); g.arc(0, 0, 1.1 * S, 0, 6.2832); g.fillStyle = '#fff'; g.fill(); g.lineWidth = Math.max(1.4, 0.2 * S); g.strokeStyle = INK; g.stroke(); g.restore(); return;
    }
    const at = this.spr.sisky3(), m = at.meta, L = DELKA_SISKY[c.typ] || 4, dh = (L / 0.8) * S, dw = dh * m.fw / m.fh;
    let idx = 0, rot = Math.PI / 2 - c.ang, oy = 0, flip = false;
    if (c.typ === 'n') { idx = 0; rot = Math.sin(c.t * 9) * 0.5; }
    else if (c.typ === 'g') { idx = 1 + (Math.floor(c.t * 9) % 2); if (c.stav === 'kraci') { rot = 0; oy = -dh * 0.46; flip = c.dir < 0; } else rot = c.t * 6; }
    else if (c.typ === 'c') { idx = 3 + (Math.floor(c.t * 10) % 2); if (c.stav === 'klouze') { rot = c.dir * Math.PI / 2 + c.ang; oy = -dh * 0.2; } }
    else if (c.typ === 'h') { idx = 5; rot = c.t * 13; }
    else if (c.typ === 'j') idx = 6;
    else if (c.typ === 'i') idx = 7;
    g.save(); g.translate(Math.round(c.x * S), Math.round(H - c.y * S + oy)); g.rotate(rot); if (flip) g.scale(-1, 1);
    g.drawImage(at.img, idx * m.fw, 0, m.fw, m.fh, -dw / 2, -dh * 0.5, dw, dh);
    g.restore();
  }

  tecky(list, r, color, alpha) {
    const g = this.g, S = this.S;
    g.globalAlpha = alpha; g.fillStyle = color; g.beginPath();
    for (let i = 0; i < list.length; i++) { const p = list[i]; const rr = r * (p.k || 1) * S; g.moveTo(p.x * S + rr, this.H - p.y * S); g.arc(p.x * S, this.H - p.y * S, rr, 0, 6.2832); }
    g.fill(); g.globalAlpha = 1;
  }

  drahaTecky(a0, p0, x0, y0, wind) {
    const out = [], v = (18 + p0 * 60), ax = wind * 8;
    for (let i = 0; i < 10; i++) {
      const t = (i + 1) * 0.035;
      out.push({ x: x0 + Math.cos(a0) * v * t + 0.5 * ax * t * t, y: y0 + Math.sin(a0) * v * t - 15 * t * t, k: 1 - i * 0.04 });
    }
    return out;
  }

  // ---- jeden snímek ----
  draw(f) {
    // fronta předzmenšených políček postav: nejvýš ~6 ms za snímek
    if (this._sncQ && this._sncQ.length) { const t0 = performance.now(); while (this._sncQ.length && performance.now() - t0 < 6) this.snimekPostavy.apply(this, this._sncQ.shift()); }
    const t0 = performance.now();
    const g = this.g, S = this.S, W = this.W, H = this.H;
    if (this.bgDirty || this.sprVer !== this.spr.ver) { this.buildBg(); this.terDirty = true; this.spriteSwap = true; }
    if (this.terDirty && this.h) this.buildTerrain();
    const z = 1 + this.zoom;
    g.save();
    if (this.shake > 0) { const a = this.shakeA * Math.min(1, this.shake / 0.25); g.translate((Math.random() - 0.5) * 2 * a, (Math.random() - 0.5) * 2 * a); }
    if (z > 1.0004) { g.translate(W / 2, H * 0.6); g.scale(z, z); g.translate(-W / 2, -H * 0.6); }
    g.drawImage(this.bg, 0, 0);
    if (this.cloudCv) { const w = this.cloudCv.width, x = Math.round((this.cloudX % w) - w); g.drawImage(this.cloudCv, x, 0); g.drawImage(this.cloudCv, x + w, 0); }
    if (this.stormK > 0.01) this.kresliBourku(g, W, H, S);
    // od tohoto místa je svět zvednutý a zmenšený (spodní pruh pořadí je mimo hřiště)
    const kk = this.k, lift = this.liftU * S;
    g.save(); g.translate((W / 2) * (1 - kk), H - lift - H * kk); g.scale(kk, kk);
    // saně na obloze
    if (f.sleigh) {
      const sl = this.spr.jednoduchy('sane');
      if (sl && sl.img) {
        const iw = sl.img.width || sl.img.naturalWidth, ih = sl.img.height || sl.img.naturalHeight, dw = 18 * S, dh = dw * ih / iw;
        g.save(); g.translate(f.sleigh.x * S, H - f.sleigh.y * S); g.rotate(Math.sin(this.t * 6) * 0.04); if (f.sleigh.dir < 0) g.scale(-1, 1);
        g.drawImage(this.mensi(sl.img, dw, dh), -dw / 2, -dh * (1 - sl.base) , dw, dh); g.restore();
      }
    }
    if (f.konec && this.uroven === 10) { // finále: tabulka zakrývá strom, jeho useknuté boky po stranách se vyhladí do mlhy
      if (!this.terK || this.terKv !== this.terBuild || this.terK.width !== this.W) {
        const c = mkCanvas(this.W, this.H), q = c.getContext('2d'); q.drawImage(this.ter, 0, 0);
        q.globalCompositeOperation = 'destination-out';
        const gr = q.createLinearGradient(0, this.H - 34 * this.S, 0, this.H - 15 * this.S); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        q.fillStyle = gr; q.fillRect(0, 0, this.W, this.H);
        this.terK = c; this.terKv = this.terBuild;
      }
      g.drawImage(this.terK, 0, 0);
    } else g.drawImage(this.ter, 0, 0);
    if (this.pads && this.pads.length) { // stromy se jemně kývají ve větru kolem paty
      const wv = Math.abs(f.wind || 0), dir = f.wind >= 0 ? 1 : -1;
      for (const q of this.pads) {
        const st = this.padS[q.id]; if (!st || st.gone) continue;
        const py = st.y, rot = Math.sin(this.t * (0.9 + wv * 0.8) + q.x * 0.7) * (0.006 + 0.012 * wv) + dir * wv * 0.012;
        g.save(); g.translate(q.x * S, H - py * S); g.rotate(rot); g.translate(-q.x * S, -(H - py * S));
        this.drawProp(g, q.typ, q.x, py, q.v); g.restore();
      }
    }
    if (kk < 0.999) { // okraje terénu: roztáhnout krajní sloupec, ať hřiště sahá k rámečku
      const ex = (W / 2) * (1 - kk) / kk + 4;
      g.drawImage(this.ter, 0, 0, 2, H, -ex, 0, ex, H); g.drawImage(this.ter, W - 2, 0, 2, H, W, 0, ex, H);
    }
    const noc = this.pal.nebe === 'noc', snihD = noc ? 'rgb(92,108,188)' : '#ffffff';
    // pod světem (pod pruhem pořadí) se roztáhne spodní řádek terénu: sníh i skála sahají až k okraji obrazovky
    const ext = lift / kk + 6, exx = (W / 2) * (1 - kk) / kk + 4;
    g.fillStyle = snihD; g.fillRect(-W, H - 1, 3 * W, ext);
    g.drawImage(this.ter, 0, H - 2, W, 2, 0, H - 1, W, ext);
    g.drawImage(this.ter, 0, H - 2, 2, 2, -exx, H - 1, exx, ext); g.drawImage(this.ter, W - 2, H - 2, 2, 2, W, H - 1, exx, ext);
    this.drift(g, 3 * W, H + ext, H + lift * 0.8 / kk, 1.1 * S, 0.55, snihD, -W);
    // čerstvé krátery: srpek stínu v jamce, bílé hrudky na okraji, krátce silnější obrys
    if (this.hatch.length) {
      g.lineJoin = 'round';
      for (const hs of this.hatch) {
        const t = hs.t, r = hs.r;
        if (t < 6) { // srpek #c3daf4 po spodním levém oblouku (jen pod aktuálním povrchem, aby nezůstal viset nad zasypaným kráterem)
          g.save(); g.beginPath(); g.moveTo((hs.x - r * 1.5) * S, H);
          for (let xx = hs.x - r * 1.5; xx <= hs.x + r * 1.5; xx += 1) g.lineTo(xx * S, H - heightAt(this.h, xx) * S);
          g.lineTo((hs.x + r * 1.5) * S, H); g.closePath(); g.clip();
          g.globalAlpha = Math.min(1, (6 - t) / 2); g.beginPath();
          for (let k = 0; k <= 8; k++) { const th = Math.PI + 0.17 + 1.4 * (k / 8), X = hs.x + Math.cos(th) * r, Y = hs.cy + Math.sin(th) * r; if (k) g.lineTo(X * S, H - Y * S); else g.moveTo(X * S, H - Y * S); }
          for (let k = 8; k >= 0; k--) { const th = Math.PI + 0.17 + 1.4 * (k / 8), rr = r + 0.9 * Math.sin(Math.PI * k / 8) + 0.01, X = hs.x + Math.cos(th) * rr, Y = hs.cy + Math.sin(th) * rr; g.lineTo(X * S, H - Y * S); }
          g.closePath(); g.fillStyle = '#c3daf4'; g.fill(); g.restore();
        }
        if (t < 3.2) {
          g.globalAlpha = t < 2.5 ? 1 : (3.2 - t) / 0.7; g.fillStyle = '#ffffff'; g.strokeStyle = INK; g.lineWidth = Math.max(1, S * 0.14);
          for (const l of hs.lumps) { const x = hs.x + l.dx, y = heightAt(this.h, x) + l.r * 0.2; g.beginPath(); g.arc(x * S, H - y * S, l.r * S, 0, 6.2832); g.fill(); g.stroke(); }
        }
        if (t < 0.4) {
          g.globalAlpha = 1 - t / 0.4; g.strokeStyle = INK; g.lineWidth = 0.45 * S; g.beginPath();
          for (let k = 0; k <= 12; k++) { const x = hs.x - r * 1.1 + r * 2.2 * k / 12, y = heightAt(this.h, x); if (k) g.lineTo(x * S, H - y * S); else g.moveTo(x * S, H - y * S); }
          g.stroke();
        }
      }
      g.globalAlpha = 1;
    }
    if (this.saze.length && this.h) this.sazeKresli(g);
    // třpytky na sněhu
    g.fillStyle = '#7fb0ea';
    for (let i = 0; i < 12; i++) {
      const ph = (this.t * 0.7 + i * 0.37) % 1.5; if (ph > 0.45) continue;
      const x = 8 + i * 12.7 + (i % 3) * 2, y = heightAt(this.h, x) - 1.3 - (i % 4) * 0.7, k = Math.sin(ph / 0.45 * Math.PI) * 0.55 * S, cx = x * S, cy = H - y * S;
      g.beginPath(); g.moveTo(cx - k, cy); g.lineTo(cx, cy - k * 0.22); g.lineTo(cx + k, cy); g.lineTo(cx, cy + k * 0.22); g.moveTo(cx, cy - k); g.lineTo(cx + k * 0.22, cy); g.lineTo(cx, cy + k); g.lineTo(cx - k * 0.22, cy); g.fill();
    }
    // bloky
    if (f.bloky && f.bloky.length) {
      const taken = {};
      for (const b of f.bloky) if (!b.mrtvy) taken[Math.round(b.x * 2) + '|' + Math.round(b.y / BS)] = 1;
      for (const b of f.bloky) {
        if (b.mrtvy) continue;
        const cap = !taken[Math.round(b.x * 2) + '|' + (Math.round(b.y / BS) + 1)];
        const t = this.blokTile(b.typ, b.hp < b.hp0 ? 1 : 0, cap), jx = (((b.id * 37) % 7) - 3) * 0.01 * BS;
        g.drawImage(t.c, Math.round((b.x - BS / 2 + jx) * S - t.pad), Math.round(H - (b.y + BS) * S - t.pad));
      }
    }
    // světýlka na stromku: svatozáře nad žárovkami z cache, každá mrká po svém
    if (this.tree) this.svetlaZare(g);
    // bonusové cíle
    if (f.cile) {
      for (const c of f.cile) {
        if (f.konec && f.ents.some((e) => Math.abs(e.x - c.x) < 7)) continue;   // v závěrečné scéně se zvíře a cíl nepřekrývají
        const bob = Math.sin((this.t + c.id) * Math.PI) * 0.15;
        this.kresliCil(g, c, 1, bob);
        const ph = (this.t + c.id * 0.4) % 1.5;
        if (ph < 0.35) { const k = Math.sin(ph / 0.35 * Math.PI) * 0.8 * S, cx = (c.x + 1.8) * S, cyy = H - (c.y + c.dy + 3.2 + (c.vzduch ? 1 : 2)) * S; g.beginPath(); g.moveTo(cx - k, cyy); g.lineTo(cx, cyy - k * 0.25); g.lineTo(cx + k, cyy); g.lineTo(cx, cyy + k * 0.25); g.moveTo(cx, cyy - k); g.lineTo(cx + k * 0.25, cyy); g.lineTo(cx, cyy + k); g.lineTo(cx - k * 0.25, cyy); g.fillStyle = '#ffc93c'; g.fill(); }
      }
    }
    if (f.prasatko && this.h) this.prasatkoKresli(g, f.prasatko);
    this.prasatkoTrefaKresli(g);
    for (const p of this.pops) {
      const k = p.t / 0.3;
      if (k < 1) this.kresliCil(g, { typ: p.typ, x: p.x, y: p.y0, id: p.id || 1 }, 1.25 * (1 - k), 0);
      g.strokeStyle = '#ffc93c'; g.lineWidth = 0.2 * S; g.lineCap = 'round'; g.globalAlpha = Math.max(0, 1 - p.t / 0.4); g.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + 0.2, r0 = (2 + 1 * Math.min(1, k)) * S, r1 = (2.6 + 2 * Math.min(1, k)) * S; g.moveTo(p.x * S + Math.cos(a) * r0, H - p.y * S - Math.sin(a) * r0); g.lineTo(p.x * S + Math.cos(a) * r1, H - p.y * S - Math.sin(a) * r1); }
      g.stroke(); g.globalAlpha = 1;
    }
    // dárek na zemi (bez sněhového talíře: jen jemný stín na zemi)
    if (f.gift) {
      const d = this.spr.darek(this.darekIdx(9));
      if (d && d.img) {
        const iw = d.img.width || d.img.naturalWidth, ih = d.img.height || d.img.naturalHeight, dw = 5.3 * S, dh = dw * ih / iw;
        if (!f.gift.pada) { g.beginPath(); g.ellipse(f.gift.x * S, H - f.gift.y * S + 0.1 * S, 2.4 * S, 0.45 * S, 0, 0, 6.2832); g.fillStyle = 'rgba(34,48,90,0.14)'; g.fill(); }
        g.save(); g.translate(f.gift.x * S, H - (f.gift.y - (f.gift.pada ? 0 : 0.15)) * S); if (f.gift.pada) g.rotate(Math.sin(this.t * 11) * 0.3); g.drawImage(this.mensi(d.img, dw, dh), -dw / 2, -dh * (1 - d.base), dw, dh); g.restore();
      }
    }
    // stíny zvířátek pod čepicemi (jinak by stín překryl čepici ležící vedle)
    this.stinyHotove = false;
    if (this.h) { for (const e of f.ents) if (!e.skryt && !e.bezStinu) this.stinPostavy(g, e); this.stinyHotove = true; }
    // čepice na sněhu / v letu
    for (const ht of this.hats) {
      const c = this.spr.cepice(ht.barva, ht.hex), im = c.img, iw = im.width || im.naturalWidth, ih = im.height || im.naturalHeight, dw = c.w * S, dh = dw * ih / iw;
      if (!ht.rest && ht.t < 0.9) { g.strokeStyle = INK; g.lineWidth = Math.max(1, 0.1 * S); g.beginPath(); const m = Math.hypot(ht.vx, ht.vy) || 1; for (let k = -1; k <= 1; k++) { const sx = ht.x * S - ht.vx / m * 1.2 * S + (-ht.vy / m) * k * 0.7 * S, sy = H - ht.y * S + ht.vy / m * 1.2 * S + (-ht.vx / m) * k * 0.7 * S; g.moveTo(sx, sy); g.lineTo(sx - ht.vx / m * 1.6 * S, sy + ht.vy / m * 1.6 * S); } g.stroke(); }
      g.save(); if (ht.fade) g.globalAlpha = Math.max(0, 1 - ht.fade / 1.2); g.translate(ht.x * S, H - ht.y * S); g.rotate(-ht.rot); g.drawImage(this.mensi(im, dw, dh), -dw / 2, -dh * 0.85, dw, dh); g.restore();
    }
    // ukradená čepice letí obloukem ke střelci
    for (const q of this.kr) {
      const k = q.t / 0.8, c = this.spr.cepice(q.barva, q.hex), im = c.img, iw = im.width || im.naturalWidth, ih = im.height || im.naturalHeight, dw = c.w * S, dh = dw * ih / iw;
      const x = q.x0 + (q.x1 - q.x0) * k, y = q.y0 + (q.y1 - q.y0) * k + Math.sin(k * Math.PI) * 9;
      g.save(); g.translate(x * S, H - y * S); g.rotate(-k * 12); g.drawImage(this.mensi(im, dw, dh), -dw / 2, -dh * 0.85, dw, dh); g.restore();
    }
    this.ruinyKresli(g);
    // postavy
    this.zrNew = {}; for (const e of f.ents) if (!e.skryt) this.postava(e); this.zr = this.zrNew;
    this.stinyHotove = false;
    // šipka nad tím, kdo je na tahu
    if (f.arrow) {
      const x = f.arrow.x * S, y = H - (f.arrow.y + Math.abs(Math.sin(this.t * 5)) * 1.3) * S, s = S;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 1.5 * s, y - 2.2 * s); g.lineTo(x - 0.55 * s, y - 2.2 * s); g.lineTo(x - 0.55 * s, y - 3.8 * s); g.lineTo(x + 0.55 * s, y - 3.8 * s); g.lineTo(x + 0.55 * s, y - 2.2 * s); g.lineTo(x + 1.5 * s, y - 2.2 * s); g.closePath();
      g.fillStyle = '#f2b632'; g.fill(); g.lineJoin = 'round'; g.lineWidth = Math.max(1.5, s * 0.18); g.strokeStyle = INK; g.stroke();
    }
    this.jezisekKresli(g);
    // zaměřovač a duch minulého výstřelu
    if (f.ghost) { const gt = this.drahaTecky(f.ghost.a, f.ghost.p, f.ghost.x0, f.ghost.y0, f.wind); this.tecky(gt, 0.3, INK, 0.6); this.tecky(gt, 0.22, '#ffffff', 0.9); }
    if (f.aim) this.tecky(this.drahaTecky(f.aim.a, f.aim.p, f.aim.x0, f.aim.y0, f.wind), 0.4, INK, 0.85);
    // stopa za šiškou
    if (this.trail.length) this.tecky(this.trail.map((q) => ({ x: q.x, y: q.y, k: Math.min(1, q.life * 1.6) })), 0.2, INK, 0.9);
    // šišky
    if (f.cones.length) {
      const sk = this.spr.sisky(), sk2 = this.spr.sisky2();
      for (const c of f.cones) {
        if ('ngchjiuefl'.indexOf(c.typ) >= 0) { this.novaSiska(g, c, f); continue; }
        const nov = 'xykp'.indexOf(c.typ), at = nov >= 0 ? sk2 : sk, m = at.meta;
        let idx = nov >= 0 ? nov : PORADI_SISEK.indexOf(c.typ === 'q' ? 'r' : c.typ); if (idx < 0) idx = 0;
        const L = DELKA_SISKY[c.typ] || 3.4, dh = (L / 0.8) * S, dw = dh * m.fw / m.fh, uc = dh / 4.4;
        const step = Math.floor(c.t * 12), armed = c.stav === 'zapalka';
        const rot = armed ? 0 : c.stav === 'kutalí' ? c.ang + 1.2 : Math.PI / 2 - c.ang + (c.typ === 'x' ? 0 : 0.28 * Math.sin(step * 1.9));
        g.save(); g.translate(Math.round(c.x * S), Math.round(H - c.y * S)); g.rotate(rot);
        if (c.typ === 'k' && c.dash > 0) { g.strokeStyle = INK; g.lineWidth = Math.max(1, 0.12 * S); g.beginPath(); for (let k = -1; k <= 1; k++) { g.moveTo(k * 0.7 * uc, dh * 0.2); g.lineTo(k * 0.7 * uc, dh * 0.2 + (2.2 + (k ? 0 : 0.8)) * uc); } g.stroke(); }
        if (c.typ === 'p' && c.dive) { g.strokeStyle = INK; g.lineWidth = Math.max(1, 0.12 * S); g.beginPath(); for (let k = -1; k <= 1; k += 2) { g.moveTo(k * 1.2 * uc, dh * 0.3); g.quadraticCurveTo(k * 1.8 * uc, dh * 0.3 + 1.3 * uc, k * 1.2 * uc, dh * 0.3 + 2.6 * uc); } g.stroke(); }
        g.drawImage(at.img, idx * m.fw, 0, m.fw, m.fh, -dw / 2, -dh * 0.5, dw, dh);
        if (c.typ === 'x') {
          if (armed) { g.beginPath(); g.arc(0, dh * 0.46 - 1.55 * uc, 1.5 * uc, 0, 6.2832); g.lineWidth = (0.14 + 0.12 * (0.5 + 0.5 * Math.sin(c.t * 25))) * S; g.strokeStyle = INK; g.stroke(); }
          if (Math.floor(this.t * 16) % 2 === 0 || armed) { g.beginPath(); g.arc(0.7 * uc, dh * 0.46 - 3.8 * uc, 0.38 * uc, 0, 6.2832); g.fillStyle = '#ffc93c'; g.fill(); g.lineWidth = Math.max(1, 0.08 * S); g.strokeStyle = INK; g.stroke(); }
        }
        g.restore();
      }
    }
    if (this.jisk.length) { for (const p of this.jisk) { g.globalAlpha = Math.min(1, p.life / 0.2); g.fillStyle = p.col; g.beginPath(); g.arc(p.x * S, H - p.y * S, p.r * S, 0, 6.2832); g.fill(); if (p.ink) { g.lineWidth = Math.max(1, 0.07 * S); g.strokeStyle = INK; g.stroke(); } } g.globalAlpha = 1; }
    if (this.tyc.length) { const at = this.spr.sisky3(), m = at.meta, dh = (4.4 / 0.8) * S, dw = dh * m.fw / m.fh; for (const p of this.tyc) { g.save(); g.globalAlpha = Math.min(1, p.life / 0.3); g.translate(p.x * S, H - p.y * S); g.rotate(p.rot); g.drawImage(at.img, 6 * m.fw, 0, m.fw, m.fh, -dw / 2, -dh * 0.5, dw, dh); g.restore(); } g.globalAlpha = 1; }
    // výbuchy (sněhové obláčky)
    if (this.bursts.length) {
      const ck = this.spr.cak(), m = ck.meta;
      for (const b of this.bursts) {
        const fi = Math.min(m.n - 1, Math.floor(b.age * 11)), wd = (b.r * 2.4 + 3) / 0.62 * S, kY = m.kotvaY || 0.62;
        g.globalAlpha = b.age > 0.45 ? Math.max(0, 1 - (b.age - 0.45) / 0.25) : 1;
        g.drawImage(ck.img, fi * m.fw, 0, m.fw, m.fh, b.x * S - wd / 2, H - b.y * S - wd * kY, wd, wd);
        if (b.age < 0.45 && b.puffs) {
          const kk = 1 + 0.6 * Math.min(1, b.age / 0.45); g.globalAlpha = 1 - b.age / 0.45; g.fillStyle = '#ffffff'; g.strokeStyle = INK; g.lineWidth = Math.max(1, 0.14 * S);
          for (const q of b.puffs) { g.beginPath(); g.arc((b.x + q.dx * kk) * S, H - (b.y + q.dy * kk) * S, q.r * kk * S, 0, 6.2832); g.fill(); g.stroke(); }
          if (b.dbl) { g.beginPath(); g.arc(b.x * S, H - b.y * S, b.r * (0.6 + b.age * 3) * S, 0, 6.2832); g.lineWidth = 0.2 * S; g.stroke(); }
        }
      }
      g.globalAlpha = 1;
    }
    // střepy bloků
    if (this.shardy.length) {
      g.lineWidth = Math.max(1, S * 0.1); g.strokeStyle = INK; g.lineJoin = 'round';
      for (const q of this.shardy) {
        const k = q.sz * S; g.save(); g.translate(q.x * S, H - q.y * S); g.rotate(q.rot); g.globalAlpha = Math.min(1, q.life / 0.25);
        g.beginPath(); g.moveTo(-k * 0.6, k * 0.4); g.lineTo(k * 0.7, k * 0.2); g.lineTo(0, -k * 0.7); g.closePath(); g.fillStyle = q.typ === 'led' ? '#5fb0ee' : '#bfe6fb'; g.fill(); g.stroke(); g.restore();
      }
      g.globalAlpha = 1;
    }
    // sněhové kuličky
    if (this.parts.length) {
      g.beginPath(); g.fillStyle = '#fbfaf5';
      for (const p of this.parts) { const r = p.r * S * Math.min(1, p.life / 0.3); g.moveTo(p.x * S + r, H - p.y * S); g.arc(p.x * S, H - p.y * S, r, 0, 6.2832); }
      g.fill(); g.lineWidth = Math.max(1, S * 0.06); g.strokeStyle = INK; g.stroke();
    }
    g.restore();
    // sněžení: předrenderované hvězdičky (bílé na obloze, bledě modré nad sněhem; v noci vždy bílé)
    const AL = [0.85, 1, 0.95], tv = Math.floor(this.t * 2.5), kk2 = this.k, noc2 = this.pal.nebe === 'noc';
    const ox = (W / 2) * (1 - kk2), oy = H - this.liftU * S - H * kk2;
    for (let c = 0; c < 3; c++) {
      const im = this.flakeImg[c];
      for (const fl of this.flakes) {
        if (fl.c !== c) continue;
        const sx = fl.x * S, sy = H - fl.y * S;
        let blue = 0;
        if (!noc2 && this.h) { const wx = (sx - ox) / kk2 / S; if (wx > 0 && wx < 160 && sy > oy + (H - heightAt(this.h, wx) * S) * kk2) blue = 1; }
        g.globalAlpha = blue ? 0.6 : AL[c];
        const cv = im[blue][fl.d][(tv + ((fl.s * 5) | 0)) % 3];
        g.drawImage(cv, Math.round(sx - cv.width / 2), Math.round(sy - cv.height / 2));
      }
    }
    g.globalAlpha = 1;
    g.restore();
    if (this.stormK > 0.01) this.kresliBourkuPredni(g, W, H, S, f);
    if (this.flash > 0) { g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(0, 0, W, H); }
    // (papírový rámeček zrušen: obraz je na celou obrazovku)
    const dt = performance.now() - t0;
    this.msSum += dt; this.msN++;
    if (this.msN >= 60) { this.msAvg = this.msSum / this.msN; this.msSum = 0; this.msN = 0; }
  }
}
