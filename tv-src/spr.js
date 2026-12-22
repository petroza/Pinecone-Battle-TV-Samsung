// Načítání spritů (public/spr/…) s kreslenými záložními obrázky. Hra vždy běží i bez jediného souboru.
import { fbVeverka, fbCepice, fbSisky, fbSisky2, fbSisky3, fbCak, fbDarek, fbSane, fbSanky, fbProp, fbJezisek, fbPrasatko, DEF_ANIM } from './kresba.js';

export const ZVIRATA = ['veverka', 'liska', 'zajic', 'jezek', 'medved', 'sova', 'jelen', 'jezevec', 'vlk', 'divocak'];
export const ZVIRATA_JMENO = ['Veverka', 'Liška', 'Zajíc', 'Ježek', 'Medvěd', 'Sova', 'Jelen', 'Jezevec', 'Vlk', 'Divočák'];
const PROPS = ['chalupa', 'stromek', 'snehulak', 'smrk1', 'smrk2', 'strom_holy', 'krmelec'];

// oříznutí průhledných okrajů canvasu (dárky z atlasu): {img, vis: 1, base: 0}
function orez(c) {
  let r = [0, 0, c.width, c.height];
  try {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 >= x0) r = [x0, y0, x1 + 1, y1 + 1];
  } catch (e) { /* celé */ }
  const o = document.createElement('canvas'); o.width = r[2] - r[0]; o.height = r[3] - r[1];
  o.getContext('2d').drawImage(c, r[0], r[1], o.width, o.height, 0, 0, o.width, o.height);
  return { img: o, vis: 1, base: 0 };
}

export class Spr {
  constructor(opt) {
    opt = opt || {};
    this.dir = (opt.dir || '/spr').replace(/\/$/, '');
    this.off = !!opt.off;
    this.json = null;
    this.real = {};
    this.tried = {};
    this.fb = {};
    this.ver = 0;      // zvyšuje se po každém načteném obrázku (kulisy se pak překreslí)
    this.ppu = 12;
    this.zvirata = ZVIRATA.map((id, i) => ({ id, jmeno: ZVIRATA_JMENO[i] }));
    if (!this.off) this.nactiJson();
  }

  nactiJson() {
    try {
      const x = new XMLHttpRequest();
      x.open('GET', this.dir + '/spr.json?v=' + Date.now(), true);
      x.onload = () => {
        if (x.status !== 200) { this.zalozniAdresar(); return; }
        try {
          this.json = JSON.parse(x.responseText);
          if (this.json.zvirata && this.json.zvirata.length) this.zvirata = this.json.zvirata;
          this.ver++;
        } catch (e) { /* neplatný json = záložní kresba */ }
      };
      x.onerror = () => { this.zalozniAdresar(); };
      x.send();
    } catch (e) { /* nic */ }
  }

  // složka ze ?sprdir neexistuje: vrátit se na /spr, aby se vždy ukázala skutečná kresba
  zalozniAdresar() {
    if (this.dir === '/spr' || this.pokusDir) return;
    this.pokusDir = true; this.dir = '/spr'; this.real = {}; this.tried = {}; this.fb = {}; this.json = null;
    this.nactiJson(); this.ver++;
  }

  setPpu(p) { p = Math.max(8, Math.min(26, Math.round(p))); if (p !== this.ppu) { this.ppu = p; this.fb = {}; } }

  want(name, file) {
    if (this.off || this.tried[name]) return this.real[name] || null;
    this.tried[name] = 1;
    const im = new Image();
    im.onload = () => { if (im.naturalWidth > 0) { this.real[name] = im; this.ver++; } };
    im.onerror = () => { /* chybí = záložní kresba */ };
    im.src = this.dir + '/' + (file || name + '.png');
    return null;
  }
  cache(key, fn) { return this.fb[key] || (this.fb[key] = fn()); }

  metaPostava() {
    const j = this.json && (this.json.postava || this.json.veverka);
    if (!j) return null;
    const an = Object.assign({}, DEF_ANIM, j.anim || {});
    if (j.anim && !j.anim.beh) an.beh = an.radost; // chybějící běh = poskakování
    return Object.assign({ fw: 320, fh: 360, cols: 4, kotva: [0.5, 0.95], vyska: 0.8 }, j, { anim: an });
  }

  // {img, meta} atlas postavy; zv = index zvířátka, b = barva 0–7
  postava(zv, b, hex) {
    zv = (zv | 0) % 10; if (zv < 0) zv = 0;
    const name = ZVIRATA[zv] + '_' + b;
    const im = this.want(name);
    const m = this.metaPostava();
    if (im && m) return { img: im, meta: m, real: true };
    if (zv && m) { const v = this.want('veverka_' + b); if (v) return { img: v, meta: m, real: true }; } // zvířátko ještě nemá obrázky
    return this.cache('p' + zv + '_' + b + '_' + hex, () => fbVeverka(hex, this.ppu, zv));
  }
  cepice(b, hex) {
    const im = this.want('cepice_' + b);
    if (im) return { img: im, w: 3.4, real: true };
    const f = this.cache('c' + b + hex, () => fbCepice(hex, this.ppu));
    return { img: f.img, w: 3.4 };
  }
  sisky() {
    const im = this.want('sisky'), j = this.json && this.json.sisky;
    if (im && j) return { img: im, meta: Object.assign({ fw: 128, fh: 160, poradi: 'sbozrm' }, j), real: true };
    return this.cache('sisky', () => fbSisky(this.ppu));
  }
  sisky2() { return this.cache('sisky2', () => fbSisky2(this.ppu)); }
  sisky3() { return this.cache('sisky3', () => fbSisky3(this.ppu)); }
  cak() {
    const im = this.want('cak'), j = this.json && this.json.cak;
    if (im && j) return { img: im, meta: { fw: j.fw, fh: j.fh, n: j.n || 4, kotvaY: j.kotvaY !== undefined ? j.kotvaY : 0.75 }, real: true };
    return this.cache('cak', () => fbCak(this.ppu));
  }
  // jednoduché obrázky: {img, vis, base} (vis = podíl výšky s obsahem, base = podíl od spodku po zem)
  jednoduchy(name) {
    const im = this.want(name);
    if (im) return { img: im, vis: 1, base: 0, real: true };
    const f = this.cache('j' + name, () => {
      if (name === 'darek') return Object.assign(fbDarek(this.ppu), { vis: 0.96, base: 0.04 });
      if (name === 'sane') return Object.assign(fbSane(this.ppu), { vis: 0.9, base: 0.1 });
      if (name === 'sanky') return Object.assign(fbSanky(this.ppu), { vis: 0.92, base: 0.08 });
      const p = fbProp(name, this.ppu); if (!p) return null;
      const pad = p.meta.pad, H = p.meta.h;
      return Object.assign(p, { vis: (H - 2 * pad) / H, base: pad / H });
    });
    return f;
  }
  // Ježíšek: atlas 4×2 (let ×4, nabízí, pustí, mává, odlétá); bez public/spr/jezisek.png se kreslí záloha
  jezisek() {
    const im = this.want('jezisek');
    if (im) return { img: im, meta: { fw: im.naturalWidth / 4, fh: im.naturalHeight / 2, cols: 4, rows: 2, kotva: [0.5, 0.52], vyska: 0.62 }, real: true };
    return this.cache('jezisek', () => fbJezisek());
  }
  // zlaté prasátko: public/spr/prasatko.png = list 3 políček (stojí, skok, zásah); bez něj kreslená záloha
  prasatko() {
    const im = this.want('prasatko');
    if (im) { const j = this.json && this.json.prasatko; return { img: im, meta: { fw: (j && j.fw) || im.naturalWidth / 3, fh: (j && j.fh) || im.naturalHeight, n: 3 }, real: true }; }
    return this.cache('prasatko', () => fbPrasatko(this.ppu));
  }
  // dárky: public/spr/darky.png = atlas 4×2 různých krabic (i = 0–7); bez něj barevné varianty darek.png (posun odstínu)
  darek(i) {
    i = (((i | 0) % 8) + 8) % 8;
    const at = this.want('darky');
    if (at) {
      return this.cache('dk' + i, () => {
        const fw = at.naturalWidth / 4, fh = at.naturalHeight / 2, c = document.createElement('canvas'); c.width = Math.round(fw); c.height = Math.round(fh);
        const x = c.getContext('2d'); x.drawImage(at, (i % 4) * fw, ((i / 4) | 0) * fh, fw, fh, 0, 0, c.width, c.height);
        return Object.assign(orez(c), { real: true });
      });
    }
    const b = this.jednoduchy('darek');
    if (!b || !b.real || i === 0) return b;
    return this.cache('dv' + i, () => {
      const V = [null, [215, null], [140, null], [275, null], [190, 'stribro'], [330, null], [48, 2], [0, 3]][i];
      const im = b.img, c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
      const x = c.getContext('2d'); x.drawImage(im, 0, 0);
      try {
        const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
        for (let k = 0; k < p.length; k += 4) {
          if (p[k + 3] < 8) continue;
          const r = p[k] / 255, g = p[k + 1] / 255, bl = p[k + 2] / 255, mx = Math.max(r, g, bl), mn = Math.min(r, g, bl), l = (mx + mn) / 2, dl = mx - mn;
          if (dl < 0.12) continue;
          const s = dl / (1 - Math.abs(2 * l - 1)); let h = mx === r ? ((g - bl) / dl) % 6 : mx === g ? (bl - r) / dl + 2 : (r - g) / dl + 4; h = (h * 60 + 360) % 360;
          let nh = -1, ns = s, nl = l;
          if ((h < 22 || h > 338) && s > 0.3) { nh = V[0]; if (i === 7) { ns = s * 0.18; nl = Math.min(0.93, l + 0.32); } else if (i === 6) nl = Math.min(0.8, l + 0.1); }
          else if (h >= 28 && h <= 62 && s > 0.3 && V[1] !== null) {
            if (V[1] === 'stribro') { nh = 210; ns = s * 0.12; nl = Math.min(0.92, l + 0.18); } else nh = V[1] === 2 ? 355 : 358;
            if (V[1] === 2 || V[1] === 3) { ns = Math.min(1, s * 1.1); nl = l * 0.8; }
          }
          if (nh < 0) continue;
          const q = (1 - Math.abs(2 * nl - 1)) * ns, hh = nh / 60, xx = q * (1 - Math.abs(hh % 2 - 1)), m = nl - q / 2;
          let rr = 0, gg = 0, bb = 0;
          if (hh < 1) { rr = q; gg = xx; } else if (hh < 2) { rr = xx; gg = q; } else if (hh < 3) { gg = q; bb = xx; } else if (hh < 4) { gg = xx; bb = q; } else if (hh < 5) { rr = xx; bb = q; } else { rr = q; bb = xx; }
          p[k] = (rr + m) * 255; p[k + 1] = (gg + m) * 255; p[k + 2] = (bb + m) * 255;
        }
        x.putImageData(d, 0, 0);
      } catch (e) { return b; }
      return { img: c, vis: b.vis, base: b.base, real: true };
    });
  }
  prop(name) { return this.jednoduchy(name); }
  pozadi(nebe) {
    if (nebe === 'vecer') return this.want('pozadi_vecer', 'pozadi_vecer.jpg');
    if (nebe === 'noc') return this.want('pozadi_noc', 'pozadi_noc.jpg');
    return this.want('pozadi', 'pozadi.jpg');
  }
  nactiKulisy() { PROPS.forEach((p) => this.want(p)); this.want('pozadi', 'pozadi.jpg'); this.want('pozadi_vecer', 'pozadi_vecer.jpg'); this.want('pozadi_noc', 'pozadi_noc.jpg'); }
}
