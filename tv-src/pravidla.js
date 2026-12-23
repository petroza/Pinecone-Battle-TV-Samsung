// Šišková bitva – pravidla hry (čistá logika, řízená tick(dt)); bez three.js a bez DOM.
import {
  W, N, DX, STEP, MIN_Y, genTerrain, heightAt, slopeAt, relax, applyBurst, mound, stepCone, makeCone, splitScales,
  mulberry32, simulateShot, SPEC, BODY_CY, SLING_X, SLING_Y, tukMuze, tuknout,
} from './fyzika.js';
import { Bloky, genSteny, BS } from './bloky.js';
import { genUroven, UROVNE, relaxP, omezPevny } from './urovne.js';
import { usadCil, vyrovnaPolice, chraneneUseky, rozptylTer } from './dekor.js';

export const SPECIALNI = ['b', 'o', 'z', 'r', 'm', 'a', 'k', 'p'];
export const DAR_BEZNE = ['b', 'o', 'z', 'r', 'm', 'k', 'p', 'l'], DAR_VANOCNI = ['n', 'g', 'c', 'j', 'u', 'i', 'f'], DAR_VZACNE = ['x', 'h', 'a'];
export const MAX_KOL = 12, BOURKA_OD = 8;
// ladicí konstanty vyváženosti (měnitelné pro simulace; viz VYVAZENOST.md)
export const BAL = {
  dvojOd: 5,       // od tohoto kola sundá každý zásah 2 čepice (eskalace)
  smrtOd: 7,       // od tohoto kola zásah sundá všechny čepice (náhlá smrt)
  dosahOd: 3,      // od tohoto kola se rozšiřuje poloměr "minutí" kráterové střely (pozdní hra)
  dosahKrok: 1.0, dosahMax: 4.0, // bonus k poloměru zásahu: krok*(kolo-dosahOd+1) u, nejvýš dosahMax
  cep: { 2: 3, 3: 3, 4: 3, 5: 3, 6: 2, 7: 2, 8: 2 }, // startovní čepice podle počtu hráčů
  maxKol: MAX_KOL,
};
export const SISKA_JMENO = { s: 'smrková šiška', b: 'borová šiška', o: 'obří šiška', z: 'zmrzlá šiška', r: 'rozpadavá šiška', m: 'mokrá šiška', x: 'šišková bomba', a: 'žaludový rozptyl', k: 'kaštan', p: 'padavka', n: 'rolnička', g: 'perníček', c: 'kapr', h: 'cukrová hůl', j: 'prskavka', u: 'valící koule', i: 'mrznoucí rampouch', e: 'sněhová koule', f: 'kouzelná vločka', l: 'uhlík' };
// 4. pád ("přichází o ...") pro text o uhlíku
export const SISKA_4 = { b: 'borovou šišku', o: 'obří šišku', z: 'zmrzlou šišku', r: 'rozpadavou šišku', m: 'mokrou šišku', x: 'šiškovou bombu', a: 'žaludový rozptyl', k: 'kaštan', p: 'padavku', n: 'rolničku', g: 'perníček', c: 'kapra', h: 'cukrovou hůl', j: 'prskavku', u: 'valící kouli', i: 'mrznoucí rampouch', f: 'kouzelnou vločku', l: 'uhlík' };
export const NEKONECNE = 'se'; // střely, které nikdy nedojdou
const CIL = { // r = poloměr zásahu, dy = výška středu nad zemí, ak = 4. pád jména
  darek: { r: 2.2, dy: 1.8, ak: 'dárek' }, snehulak: { r: 3.8, dy: 4.6, ak: 'sněhuláka' }, krmelec: { r: 2.8, dy: 3, ak: 'krmelec' },
  stromek: { r: 3.2, dy: 4.2, ak: 'stromek' }, zvonek: { r: 2.2, dy: 0, ak: 'zvonek', vzduch: true }, banka: { r: 2.1, dy: 0, ak: 'ozdobu', vzduch: true }, hvezda: { r: 2.8, dy: 0, ak: 'hvězdu', vzduch: true },
};
export const TEXT_ROZHODL = { cepice: 'Rozhodlo víc čepic!', zasahy: 'Stejně čepic – rozhodlo víc zásahů!', schytane: 'Stejně zásahů – rozhodlo míň schytaných zásahů!', los: 'Naprosto vyrovnáno – rozhodl los!' };
export const JEZ_DOBA = 2.6; // s: přílet, dárek, mávnutí a odlet (časomíra tahu až potom)
export const JEZ_POOL = 'ngcjuixhaf';
export const NAZVY_BOTU = ['Anežka', 'Béďa', 'Cecílie', 'Dominik', 'Eliška', 'Filip', 'Gábina', 'Honza'];

// stěny z generátoru úrovní (bloky 3x3 u) -> sloupce bloků aktuální velikosti
function zdiZUrovne(u, uroven) {
  const out = [];
  // strop výšky zdí: úrovně 1-3 max 3 bloky, ostatní 4, pevnost (8) 6, propast (6) 5; úroveň 1 nejvýš 2 zdi
  const strop = uroven <= 3 ? 3 : uroven === 8 ? 6 : uroven === 6 ? 5 : 4;
  const zdi = (u.zdi || []).slice(0, uroven === 1 ? 2 : 99);
  for (const z of zdi) {
    const sirka = 3 * z.sloupce.length, cols = Math.max(1, Math.round(sirka / BS)), x0 = z.x + (sirka - BS * cols) / 2 + BS / 2;
    for (let c = 0; c < cols; c++) {
      const src = z.sloupce[Math.min(z.sloupce.length - 1, Math.floor(c * z.sloupce.length / cols))], rows = [];
      const n = Math.min(strop, Math.ceil(src.length * 3 / BS));
      for (let j = 0; j < n; j++) rows.push(src[Math.min(src.length - 1, Math.floor(j * BS / 3))] === 'l' ? 'led' : 'sneh');
      out.push({ x: x0 + c * BS, cols: 1, rows });
    }
  }
  return out;
}

// výška paty cíle: sněhulák sedí na nejnižším terénu pod šířkou (nevznáší se), bonusy mají patu v zemi pod středem (nad ní +lev)
function sedCil(h, typ, x) { return typ === 'snehulak' ? rozptylTer(h, x, 2.0).lo - 0.15 : heightAt(h, x); }

export class Hra {
  constructor(opt = {}) {
    this.opt = Object.assign({ tah: 40, znovu: false, rychle: false, seed: (Math.random() * 1e9) | 0 }, opt);
    this.rnd = mulberry32(this.opt.seed ^ 0x5eed);
    this.rndP = mulberry32(this.opt.seed ^ 0x9a5a71c); // vlastní proud náhody Zlatého prasátka
    this.trofeje = {};
    this.rndJ = mulberry32(this.opt.seed ^ 0x1e515e4); // vlastní proud náhody Ježíška (nemění průběh ostatní hry)
    this.f = this.opt.rychle ? 0.3 : 1; // zrychlení čekání
    this.lide = []; // [{pid,jmeno,barva,on}]
    this.vyhry = {}; this.celkemH = {}; this.uroven = Math.max(1, Math.min(10, this.opt.uroven | 0 || 1)); this.boti = this.opt.boti !== false; this.finale = false; this.sampion = null; this.kominKolo = -9;
    this.faze = 'lobby';
    this.reset();
    this.events = [];
    this.clock = 0;
    this.ver = 0; // zvyšuje se při každé změně relevantní pro stav
  }

  reset() {
    this.kolo = 0; this.poradi = []; this.idx = 0; this.naTahu = null; this.vitr = 0; this.vitez = null;
    this.v = {}; this.poradiHracu = [];
    this.kuzele = []; this.gift = null; this.sanky = null;
    this.jez = { n: 0, kolo: -1, posl: null, ceka: -1 };
    this.nastavUroven(genUroven(this.uroven, 8, this.rnd));
    this.pod = 'lobby'; this.timer = 0; this.tahCas = 0; this.acc = 0;
    this.lavina = false; this.lavinaT = 0; this.zakl = null; this.shotId = 0; this.shotHits = {};
    this.terDirty = true; this.terVer = 0;
    this.bloky = new Bloky(); this.cile = []; this.prasatko = null; this.prasatkoUz = false; this.extra = null; this.extraUz = false; this.znovuAkt = false; this.tukUz = false;
  }

  nastavUroven(u) {
    if (!u.led) u.led = [];
    this.u = u; this.h = u.h; this.pevny = u.pevny;
    this.h0 = Float32Array.from(this.h);
    this.h.pl = this.h0.pl = u.mista.map((m) => ({ x: m.x, y: m.y, w: 10 }));
    this.terDirty = true; this.terVer = (this.terVer || 0) + 1;
  }

  // pool dárků: běžné 60 %, vánoční 32 %, vzácné 8 %
  dar() {
    const r = this.rnd() * 100, L = r < 60 ? DAR_BEZNE : r < 92 ? DAR_VANOCNI : DAR_VZACNE;
    return L[(this.rnd() * L.length) | 0];
  }
  emit(e) { this.events.push(e); }
  vyber() { const e = this.events; this.events = []; return e; }
  zmena() { this.ver++; }

  alive() { return this.poradiHracu.map((p) => this.v[p]).filter((s) => s && s.zije); }

  // ---- lobby ----
  nastavLide(list) {
    this.lide = list.map((l) => ({ pid: l.pid, jmeno: l.jmeno, barva: l.barva, on: l.on !== false, zvire: l.zvire | 0, robot: !!l.robot }));
    for (const l of this.lide) {
      const s = this.v[l.pid];
      if (s) { s.on = l.on; if (l.on) s.offSince = 0; else if (!s.offSince) s.offSince = this.clock; }
    }
    this.zmena();
  }

  start() {
    if (this.lide.length < 1) return false;
    let lide = this.lide.slice(0, 8);
    if (lide.length === 1) { if (!this.boti) return false; lide = lide.concat(this.pridejBoty(lide)); } // hraje sám: přidám tři počítačové soupeře (když nejsou vypnutí)
    this.reset();
    this.opt.seed = (this.rnd() * 1e9) | 0;
    this.nastavUroven(genUroven(this.uroven, lide.length, this.rnd));
    const n = lide.length;
    const mista = this.u.mista.slice();
    for (let i = mista.length - 1; i > 0; i--) { const j = (this.rnd() * (i + 1)) | 0; const t = mista[i]; mista[i] = mista[j]; mista[j] = t; }
    lide.forEach((l, k) => {
      const pp = mista[k % mista.length];
      const x = pp.x;
      const other = ['o', 'z', 'r', 'k', 'p'][(this.rnd() * 5) | 0];
      const sis = { b: 1, o: 0, z: 0, r: 0, m: 1, x: 0, a: 0, k: 0, p: 0, n: 0, g: 0, c: 0, h: 0, j: 0, u: 0, i: 0, f: 0, l: 0 };
      sis[other]++;
      this.v[l.pid] = {
        pid: l.pid, jmeno: l.jmeno, barva: l.barva, zvire: l.zvire | 0, robot: !!l.robot, minule: null, x, y: heightAt(this.h, x), cepice: BAL.cep[lide.length] || 3, sisky: sis, sber: false,
        vyhry: this.vyhry[l.pid] || 0, trofeje: this.trofeje[l.pid] || 0, stat: { h: 0, c: 0, v: 0, b: 0 }, vpravo: pp.vpravo !== undefined ? pp.vpravo : x < W / 2, zije: true, on: l.on !== false, offSince: 0, mir: { a: 1, p: 0 }, mirT: -9, odesel: false,
      };
      this.poradiHracu.push(l.pid);
    });
    const steny = this.opt.steny !== undefined ? this.opt.steny : zdiZUrovne(this.u, this.uroven);
    // cíle se usadí (před stavbou zdí – police pod cílem mění terén; zdi stojí až na konečném tvaru) podle KONEČNÉHO terénu: sněhulák na rovinu, bonusy (vznos 1,2 u) nad poměrně rovnou zem; posun nejvýš ±4 u
    { const poz = [], chr = chraneneUseky(this.u);
      this.cile = (this.u.cile || []).map((c, i) => {
        const d = CIL[c.typ] || CIL.darek, vz = !!d.vzduch;
        let x = c.x;
        if (!vz) {
          const us = usadCil(this.h, { typ: c.typ, x: c.x, vzduch: vz }, this.u, [], poz, 4);
          x = us.x; poz.push(x);
          if (us.police && vyrovnaPolice(this.h, this.h0, this.pevny, x, c.typ === 'snehulak' ? 2.0 : c.typ === 'stromek' ? 2.2 : 1.5, chr)) { this.terDirty = true; this.terVer = (this.terVer || 0) + 1; }
          chr.push([x - 3, x + 3]); // další police už tuhle nezmění
        }
        return { id: i + 1, typ: c.typ, x, y: vz ? c.y : sedCil(this.h, c.typ, x), r: d.r, dy: d.dy, lev: vz || c.typ === 'snehulak' ? 0 : 1.2, vzduch: vz, zije: true };
      }); }
    this.bloky.postav(this.h, steny);
    this.faze = 'hra';
    this.pod = 'uvod'; this.timer = 2.2 * this.f;
    this.emit({ t: 'start' });
    this.zmena();
    return true;
  }

  nastavBoty(on) { if (this.boti === on) return; this.boti = on; this.emit({ t: 'boti', on }); this.zmena(); }

  pridejBoty(lide) {
    const out = [], used = {}, jm = {};
    lide.forEach((l) => { used[l.barva] = 1; jm[l.jmeno] = 1; });
    const ju = NAZVY_BOTU.filter((n) => !jm[n]);
    const zv = lide.map((l) => l.zvire | 0);
    for (let i = 0; i < 3; i++) {
      let b = 0; while (used[b] && b < 7) b++; used[b] = 1;
      let z = (this.rnd() * 10) | 0; for (let k = 0; k < 10 && zv.indexOf(z) >= 0; k++) z = (z + 1) % 10; zv.push(z);
      out.push({ pid: 'bot-' + (i + 1), jmeno: ju[(this.rnd() * ju.length) | 0 % ju.length] || ('Bot ' + (i + 1)), barva: b, on: true, zvire: z, robot: true });
      ju.splice(ju.indexOf(out[i].jmeno), 1);
    }
    return out;
  }

  znovu() { if (this.faze === 'konec') { if (this.finale) { this.uroven = 1; this.vyhry = {}; this.celkemH = {}; this.trofeje = {}; this.finale = false; this.sampion = null; this.doLobby(); return false; } this.uroven++; this.faze = 'lobby'; this.pod = 'lobby'; this.reset(); this.faze = 'lobby'; this.zmena(); this.emit({ t: 'lobby' }); return this.start(); } return false; }
  doLobby() { this.reset(); this.faze = 'lobby'; this.pod = 'lobby'; this.zmena(); this.emit({ t: 'lobby' }); }

  odejdi(pid) {
    this.lide = this.lide.filter((l) => l.pid !== pid);
    const s = this.v[pid];
    if (s && s.zije && this.faze === 'hra') {
      s.zije = false; s.odesel = true; s.cepice = 0;
      this.emit({ t: 'odesel', pid, x: s.x, y: s.y });
      if (this.alive().length <= 1) { this.kuzele = []; this.konecHry(); return; }
      if (this.naTahu === pid && this.pod === 'mir') this.konecTahu();
    }
    this.zmena();
  }

  // ---- vstupy z telefonů ----
  vstup(pid, z) {
    if (!z || !z.t) return;
    const s = this.v[pid];
    switch (z.t) {
      case 'start': if (this.faze === 'lobby') this.start(); break;
      case 'znovu': if (this.faze === 'konec') this.znovu(); break;
      case 'mir':
        if (s && s.zije && this.naTahu === pid && this.pod === 'mir') {
          s.mir.a = +z.a || 0; s.mir.p = Math.max(0, Math.min(1, +z.p || 0)); s.mirT = this.clock;
        }
        break;
      case 'pal': if (s && s.zije && this.naTahu === pid && this.pod === 'mir') this.vystrel(s, +z.a, +z.p, z.s); break;
      case 'sber':
        if (s && s.zije && s.sber && this.faze === 'hra') {
          s.sber = false;
          const t = this.dar();
          s.sisky[t]++;
          this.emit({ t: 'sber', pid, typ: t });
          this.zmena();
        }
        break;
      case 'tuk': if (s && s.zije && this.naTahu === pid && this.pod === 'let') this.tukni(pid); break;
      case 'uroven': if (this.faze === 'lobby') this.zmenUroven(+z.d || 0); break;
      case 'boti': if (this.faze === 'lobby') this.nastavBoty(!!z.on); break;
      case 'smajl': if (s && this.faze !== 'lobby') this.emit({ t: 'smajl', pid, e: Math.max(0, Math.min(5, z.e | 0)) }); break;
    }
  }

  // ťuknutí v letu: jednou za výstřel, působí na šišky střelce
  zmenUroven(d) {
    const n = UROVNE.length;
    this.uroven = ((this.uroven - 1 + (d > 0 ? 1 : -1) + n) % n) + 1;
    this.nastavUroven(genUroven(this.uroven, 8, this.rnd));
    this.emit({ t: 'uroven', uroven: this.uroven, jmeno: UROVNE[this.uroven - 1].jmeno });
    this.zmena();
  }

  tukni(pid) {
    if (this.tukUz) return false;
    const ctx = { h: this.h, vitr: this.vitr, veverky: [], bloky: this.bloky.list, objekty: this.u.objekty, led: this.u.led };
    let did = false;
    for (const c of this.kuzele) {
      if (c.pid !== pid || !tukMuze(c)) continue;
      did = true;
      for (const e of tuknout(c, ctx)) this.udalostSisky(e);
    }
    if (did) { this.tukUz = true; this.zmena(); }
    return did;
  }
  tukAkt() { return this.pod === 'let' && !this.tukUz && this.kuzele.some((c) => c.pid === this.naTahu && tukMuze(c)); }

  vystrel(s, a, p, typ) {
    if (!isFinite(a)) a = 1;
    p = Math.max(0.08, Math.min(1, isFinite(p) ? p : 0.5));
    typ = typ || 's';
    if (NEKONECNE.indexOf(typ) < 0) { if (!(s.sisky[typ] > 0)) typ = 's'; else s.sisky[typ]--; }
    s.mir.a = a; s.mir.p = p; s.minule = { a: +a.toFixed(3), p: +p.toFixed(3) };
    s.vpravo = Math.cos(a) >= 0;
    this.shotId++; this.shotHits = {};
    const x0 = s.x + Math.cos(a) * SLING_X, y0 = s.y + SLING_Y + Math.sin(a) * 0.5;
    this.tukUz = false; s.stat.v++;
    if (typ === 'a') { // šest žaludů vějířem
      this.kuzele = [];
      for (let k = 0; k < 6; k++) this.kuzele.push(makeCone(x0, y0, a + (k - 2.5) * 0.06, Math.min(1, p * (0.97 + 0.012 * k)), 'y', s.pid, this.shotId));
    } else this.kuzele = [makeCone(x0, y0, a, p, typ, s.pid, this.shotId)];
    this.pod = 'let'; this.acc = 0; this.timer = 0; this.letT = 0;
    this.emit({ t: 'pal', pid: s.pid, a, p, typ, x: x0, y: y0 });
    this.zmena();
  }

  // ---- průběh ----
  startKolo() {
    const zivi = this.alive();
    if (zivi.length <= 1) return this.konecHry();
    if (this.kolo >= BAL.maxKol) return this.konecHry(true);
    this.kolo++;
    if (this.kolo === BOURKA_OD) this.emit({ t: 'bourka' });
    if (this.kolo === BAL.smrtOd) this.emit({ t: 'eskalace', kolo: this.kolo, smrt: true, text: 'Poslední svíčka! Jediný zásah zhasne.' });
    else if (this.kolo === BAL.dvojOd) this.emit({ t: 'eskalace', kolo: this.kolo, text: 'Rozhodující kola! Každý zásah sundá dvě čepice.' });
    this.novyVitr();
    // pořadí se zamíchá jen v 1. kole a pak drží (dřív se míchalo každé kolo: kdo byl první a pak poslední, čekal skoro dvě kola)
    let ids;
    if (this.kolo === 1 || !this.poradi.length) {
      ids = zivi.map((s) => s.pid);
      for (let i = ids.length - 1; i > 0; i--) { const j = (this.rnd() * (i + 1)) | 0; const t = ids[i]; ids[i] = ids[j]; ids[j] = t; }
    } else {
      ids = this.poradi.filter((p) => this.v[p] && this.v[p].zije);
      for (const s of zivi) if (ids.indexOf(s.pid) < 0) ids.push(s.pid);
    }
    this.poradi = ids; this.idx = 0;
    for (const s of zivi) s.sber = true;
    this.emit({ t: 'kolo', kolo: this.kolo, vitr: this.vitr });
    this.prasatkoKolo();
    if (this.kolo >= 2) this.zacniDar();
    else this.dalsiTah();
    this.zmena();
  }

  // ---- Zlaté prasátko: vzácná trofej, nejvýš 1× za hru; vlastní proud náhody (rndP) ----
  // místo, které aspoň 2 hráči zasáhnou obloukem (hrubé prohledání úhlů a sil, bez větru)
  prasatkoDostrel(x) {
    const y = heightAt(this.h, x) + 1.2 + 1.8; let n = 0;
    for (const m of this.alive()) {
      if (Math.abs(m.x - x) < 12 || Math.abs(m.x - x) > 110) continue;
      let ok = false;
      for (let a = 0.5; a < 1.45 && !ok; a += 0.15) for (let p = 0.3; p <= 1.0001 && !ok; p += 0.1) {
        const an = m.x < x ? a : Math.PI - a;
        const r = simulateShot(this.h, m.x + Math.cos(an) * SLING_X, m.y + SLING_Y, an, p, 's', 0, 6, this.bloky.list, [], this.u.led, this.u.objekty);
        if (Math.hypot(r.x - x, r.y - y) < 4.5) ok = true;
      }
      if (ok && ++n >= 2) return true;
    }
    return false;
  }
  prasatkoMisto(od) {
    for (let k = 0; k < 80; k++) {
      const x = od === undefined ? 20 + this.rndP() * 120 : Math.max(15, Math.min(145, od + (this.rndP() < 0.5 ? -1 : 1) * (18 + this.rndP() * 22)));
      if (this.alive().some((q) => Math.abs(q.x - x) < 9)) continue;
      if (this.bloky.list.some((b) => !b.mrtvy && Math.abs(b.x - x) < 4)) continue;
      if (!this.prasatkoRovina(x)) continue;
      if ((k < 50 || !this.opt.prasatko) && this.prasatkoVrchol(x)) continue; // nikdy na vrcholku (jen ladění ?prasatko=1 smí nouzově)
      if (this.prasatkoDostrel(x)) return x;
    }
    return null;
  }
  // prasátko jen nad rovinkou (ne na strmém svahu), daleko od stromů, chalupy a jiných cílů
  // vrcholek: v okolí ±10 u nikde terén nestoupá o víc než 1,5 u nad místo
  prasatkoVrchol(x) {
    const y0 = heightAt(this.h, x);
    for (let d = -10; d <= 10; d += 1) { if (Math.abs(d) < 3) continue; if (heightAt(this.h, Math.max(0, Math.min(160, x + d))) > y0 + 1.5) return false; }
    return true;
  }
  prasatkoRovina(x) {
    let lo = 1e9, hi = -1e9;
    for (let d = -2.5; d <= 2.5; d += 0.5) { const y = heightAt(this.h, x + d); if (y < lo) lo = y; if (y > hi) hi = y; }
    if (hi - lo > 1.6) return false;
    if (this.cile.some((c) => c.zije && Math.abs(c.x - x) < 7)) return false;
    const ob = (this.u && this.u.objekty) || [];
    if (ob.some((o) => o && typeof o.x === 'number' && Math.abs(o.x - x) < 6)) return false;
    return true;
  }
  prasatkoKolo() {
    const P = this.prasatko;
    if (P && P.zije) {
      const stari = this.kolo - P.kolo0;
      if (stari >= 4) { P.zije = false; P.faze = 'pryc'; this.emit({ t: 'prasatkoPryc', x: P.x, y: P.y + 1.2 }); this.zmena(); }
      else if (stari >= 2 && stari % 2 === 0) {
        const x = this.prasatkoMisto(P.x);
        if (x !== null) { const x0 = P.x; P.x = x; P.y = heightAt(this.h, x); P.faze = 'skok'; this.emit({ t: 'prasatkoSkok', x0, x1: x, y: P.y + 1.2 }); this.zmena(); }
      } else P.faze = 'visi';
      return;
    }
    if (this.prasatkoUz) return;
    const ladeni = !!this.opt.prasatko;
    if (!ladeni && this.kolo < 3) return;
    if (!ladeni && this.rndP() >= 0.35) return;
    const x = this.prasatkoMisto();
    if (x === null) return;
    this.prasatkoUz = true;
    this.prasatko = { id: 'pras', typ: 'prasatko', x, y: heightAt(this.h, x), r: 2.2, dy: 1.8, lev: 1.2, vzduch: false, zije: true, faze: 'objev', kolo0: this.kolo };
    this.emit({ t: 'prasatkoJe', x, y: this.prasatko.y + 1.2, text: 'Objevilo se zlaté prasátko!' });
    this.zmena();
  }
  trefPrasatko(pid) {
    const P = this.prasatko, s = this.v[pid];
    if (!P || !P.zije || !s || !s.zije) return;
    P.zije = false; P.faze = 'trefeno'; s.stat.c++;
    let odm;
    if (s.cepice < 3) { s.cepice++; odm = 'čepice zpět'; } else { const t = 'xha'.charAt((this.rndP() * 3) | 0); s.sisky[t] = (s.sisky[t] || 0) + 1; odm = SISKA_JMENO[t]; }
    this.trofeje[pid] = (this.trofeje[pid] || 0) + 1; s.trofeje = this.trofeje[pid];
    let extra = false;
    if (this.opt.znovu && !this.extraUz) { extra = true; this.extra = pid; this.extraUz = true; this.extraDuvod = 'darek'; }
    this.emit({ t: 'prasatko', pid, x: P.x, y: P.y + 1.2 + P.dy, y0: P.y, odmena: odm, extra, trofeje: s.trofeje, text: 'Zlaté prasátko! ' + s.jmeno + ' získává trofej' });
    this.zmena();
  }

  novyVitr() {
    const mx = UROVNE[this.uroven - 1].vitr;
    this.vitr = (this.rnd() < 0.5 ? -1 : 1) * mx * (0.3 + 0.7 * this.rnd()) * (this.kolo === 1 ? 0.5 : 1) * (this.kolo >= BOURKA_OD ? Math.min(2.2, 1 + 0.3 * (this.kolo - BOURKA_OD + 1)) : 1);
  }

  zacniDar() {
    if (this.gift) { this.emit({ t: 'darpryc', x: this.gift.x, y: this.gift.y }); this.gift = null; }
    let gx = 25 + this.rnd() * 110;
    for (let k = 0; k < 8; k++) {
      let ok = true;
      for (const s of this.alive()) if (Math.abs(s.x - gx) < 9) ok = false;
      if (ok) break; gx = 25 + this.rnd() * 110;
    }
    const dir = this.rnd() < 0.5 ? 1 : -1;
    this.sanky = { dir, x: dir > 0 ? -15 : W + 15, y: 78, gx, shozen: false, t: 0 };
    this.darKolo = this.kolo;
    this.pod = 'dar'; this.timer = 6;
    this.emit({ t: 'sanky', dir });
  }

  dalsiTah() {
    this.extraUz = false; this.znovuAkt = false;
    while (this.idx < this.poradi.length) {
      const pid = this.poradi[this.idx++];
      const s = this.v[pid];
      if (s && s.zije && s.zmrzly) {
        if (s.zmrzSkip) { s.zmrzSkip = false; this.emit({ t: 'preskoceno', pid, duvod: 'zmrzly' }); this.zmena(); continue; }
        s.zmrzly = false; s.zmrzPosl = true; this.emit({ t: 'rozmrz', pid, x: s.x, y: s.y }); this.zmena();
      }
      if (s && s.zije) {
        if (this.uroven === 9 && this.kolo > 1) { this.novyVitr(); this.emit({ t: 'vitr', vitr: this.vitr }); }
        const dar = this.jezisek(pid, s);
        if (dar) {
          this.naTahu = pid; this.pod = 'jezisek'; this.timer = JEZ_DOBA; this.tahCas = this.opt.tah; if (s.on) s.offSince = 0; else if (!s.offSince) s.offSince = this.clock; s.mir.p = 0;
          this.emit({ t: 'jezisek', pid, sisku: dar, jmeno: s.jmeno, x: s.x, y: s.y, nazev: SISKA_JMENO[dar], text: 'Ježíšek přinesl dárek – ' + s.jmeno + ': ' + SISKA_JMENO[dar] + '!' });
          this.zmena();
          return;
        }
        this.naTahu = pid; this.pod = 'mir'; this.tahCas = this.opt.tah; this.timer = 0; if (s.on) s.offSince = 0; else if (!s.offSince) s.offSince = this.clock;
        s.mir.p = 0;
        this.emit({ t: 'tah', pid });
        this.zmena();
        return;
      }
    }
    this.naTahu = null;
    this.startKolo();
  }

  // Ježíšek: od 2. kola šance 18 % na začátku tahu, max 1× za kolo a 3× za hru, nikdy dvakrát po sobě stejnému hráči;
  // navštíví jen hráče s nejméně čepicemi (jinak čeká na další takový tah v kole); zmrzlé (přeskočené) hráče nikdy
  jezisek(pid, s) {
    const J = this.jez, ladeni = !!this.opt.jezisek;
    if (s.zmrzly) return null;
    if (this.darKolo === this.kolo && this.idx <= 1) return null; // na začátku kola nejede Ježíšek hned po dárkových saních
    if (!ladeni && (this.kolo < 2 || J.kolo === this.kolo || J.n >= 3 || J.posl === pid)) return null;
    if (!ladeni) {
      if (J.ceka !== this.kolo) { if (this.rndJ() >= 0.18) return null; J.ceka = this.kolo; }
      let min = 99; for (const q of this.alive()) min = Math.min(min, q.cepice);
      if (s.cepice > min) return null;
    }
    const t = JEZ_POOL.charAt((this.rndJ() * JEZ_POOL.length) | 0);
    s.sisky[t] = (s.sisky[t] || 0) + 1;
    J.n++; J.kolo = this.kolo; J.posl = pid; J.ceka = -1;
    return t;
  }

  konecTahu() { const q = this.naTahu && this.v[this.naTahu]; if (q) q.zmrzPosl = false; this.pod = 'pauza'; this.timer = 0.6 * this.f; this.naTahu = this.naTahu; this.zmena(); }

  konecHry(limit) {
    const zivi = this.alive();
    this.faze = 'konec'; this.pod = 'konec'; this.naTahu = null;
    this.vitez = zivi.length === 1 ? zivi[0].pid : null;
    this.rozhodl = null;
    if (limit && zivi.length > 1) { // po limitu kol rozhodne: víc čepic, pak víc zásahů, pak míň schytaných zásahů, nakonec los
      const kl = (q) => [q.cepice, q.stat.h, -(q.stat.d || 0)];
      const cmp = (a, b) => { const x = kl(a), y = kl(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i] - x[i]; return 0; };
      const best = zivi.slice().sort(cmp);
      const top = best.filter((q) => cmp(q, best[0]) === 0);
      const kl0 = kl(best[0]);
      let duvod = 'cepice';
      if (zivi.some((q) => q.cepice !== kl0[0])) duvod = 'cepice';
      const stejneC = zivi.filter((q) => q.cepice === kl0[0]);
      if (stejneC.length > 1) duvod = 'zasahy';
      if (stejneC.length > 1 && stejneC.filter((q) => q.stat.h === kl0[1]).length > 1) duvod = 'schytane';
      if (top.length > 1) { this.vitez = top[(this.rnd() * top.length) | 0].pid; duvod = 'los'; }
      else this.vitez = best[0].pid;
      this.rozhodl = duvod;
    }
    if (!zivi.length && !limit) { // všichni vypadli naráz (např. výbuch bomby): vyhrává ten, kdo naposledy sundal víc čepic, pak míň schytal, nakonec los
      const poslední = this.poradiHracu.map((id) => this.v[id]).filter((q) => q && !q.odesel);
      const tmax = Math.max.apply(null, poslední.map((q) => q.umrti || 0));
      const c = poslední.filter((q) => (q.umrti || 0) >= tmax - 1e-6);
      if (c.length) {
        const kl = (q) => [q.stat.h, -(q.stat.d || 0)];
        const cmp = (x, y) => { const a = kl(x), b = kl(y); return (b[0] - a[0]) || (b[1] - a[1]); };
        c.sort(cmp); const top = c.filter((q) => cmp(q, c[0]) === 0);
        this.rozhodl = top.length > 1 ? 'los' : (c.length > 1 ? 'zasahy' : null);
        this.vitez = (top.length > 1 ? top[(this.rnd() * top.length) | 0] : c[0]).pid;
      }
    }
    if (this.vitez) this.vyhry[this.vitez] = (this.vyhry[this.vitez] || 0) + 1;
    for (const id of this.poradiHracu) { const q = this.v[id]; if (q) { q.vyhry = this.vyhry[id] || 0; this.celkemH[id] = (this.celkemH[id] || 0) + q.stat.h; } }
    this.finale = this.uroven >= UROVNE.length; this.sampion = null;
    if (this.finale) { // celkový šampion: nejvíc výher, při shodě víc sundaných čepic
      let best = null;
      for (const id of this.poradiHracu) { const k = [this.vyhry[id] || 0, this.celkemH[id] || 0]; if (!best || k[0] > best.k[0] || (k[0] === best.k[0] && k[1] > best.k[1])) best = { id, k }; }
      this.sampion = best ? best.id : null;
    }
    this.timer = 0;
    this.emit({ t: 'konec', vitez: this.vitez, limit: !!limit, rozhodl: this.rozhodl, text: this.rozhodl ? TEXT_ROZHODL[this.rozhodl] : undefined });
    this.zmena();
  }

  // zmrzlé zvíře ztratí za kolo nejvýš jednu čepici
  zasah(s, kdo, odX, zdroj) {
    if (!s || !s.zije) return false;
    if (s.zmrzly) {
      if (s.zmrzHit === this.kolo) { this.emit({ t: 'ledOchrana', pid: s.pid, x: s.x, y: s.y }); return false; }
      s.zmrzHit = this.kolo;
    }
    if (kdo && kdo !== s.pid && this.v[kdo]) this.v[kdo].stat.h++;
    if (s.cepice === 1 && this.kolo < 3) { // poslední čepice se před 3. kolem neztrácí (zásah se počítá)
      this.emit({ t: 'hit', pid: s.pid, kdo, odX, cepice: s.cepice, zasyp: false, zdroj, chranen: true, prvni: !s.chranUkazano });
      s.chranUkazano = true; this.zmena();
      return true;
    }
    s.stat.d = (s.stat.d || 0) + 1;
    const dmg = Math.min(s.cepice, this.kolo >= BAL.smrtOd ? 9 : this.kolo >= BAL.dvojOd ? 2 : 1); // skutečně sundané čepice
    s.cepice -= dmg;
    const zasyp = s.cepice === 0;
    if (zasyp) { s.zije = false; s.umrti = this.clock; }
    this.emit({ t: 'hit', pid: s.pid, kdo, odX, cepice: s.cepice, zasyp, zdroj, dmg });
    this.zmena();
    return true;
  }

  // Uhlík: zasažený přijde i o jednu náhodnou speciální střelu ze zásoby
  uhli(s, e) {
    if (!s) return;
    const mam = Object.keys(s.sisky).filter((t) => NEKONECNE.indexOf(t) < 0 && s.sisky[t] > 0).sort();
    const t = mam.length ? mam[(this.rnd() * mam.length) | 0] : null;
    if (t) s.sisky[t]--;
    this.emit({ t: 'uhli', pid: s.pid, kdo: e.pid, zbran: t, nazev: t ? SISKA_JMENO[t] : null, x: s.x, y: s.y, text: s.jmeno + ': uhlí!' + (t ? ' Přichází o ' + SISKA_4[t] : '') });
    this.zmena();
  }

  zmrazit(s, kdo) {
    if (!s || !s.zije || s.zmrzly || s.zmrzPosl || s.pid === kdo) return false;
    s.zmrzly = true; s.zmrzSkip = true; s.zmrzHit = -1;
    this.emit({ t: 'zmrazen', pid: s.pid, kdo, x: s.x, y: s.y });
    this.zmena();
    return true;
  }

  kradez(e) {
    const s = this.v[e.pid], sh = this.v[e.kdo];
    if (!s || !s.zije || this.shotHits[e.pid]) return;
    this.shotHits[e.pid] = 1;
    const dar = !!(sh && sh.zije && sh.cepice < 3);
    const ok = this.zasah(s, e.kdo, sh && sh.x > s.x ? -1 : 1, 'hul');
    this.emit({ t: 'kradez', pid: e.pid, kdo: e.kdo, x: e.x, y: e.y, ok, dar });
    if (ok && dar) { sh.cepice++; this.zmena(); }
  }

  poVybuchu(e) {
    // nejdřív základ sněhu kvůli pozdějšímu zasypání
    if (!this.zakl) { this.zakl = {}; for (const s of this.alive()) this.zakl[s.pid] = s.y; }
    const r = applyBurst(this.h, e, this.h0); omezPevny(this.h, this.pevny);
    if (e.krok === 'splat') { // hromádka sněhu nezasype: zvíře se jen zvedne na nový povrch (nejvýš o 1,4 u)
      for (const q of this.alive()) {
        const g = heightAt(this.h, q.x);
        if (g > q.y + 1e-6) { q.y = Math.min(g, q.y + 1.4); this.zakl[q.pid] = q.y; }
      }
    } else this.bloky.vybuch(e, (x) => this.blokEv(x));
    this.bloky.terenZmena();
    this.terDirty = true; this.terVer++; this.lavina = true; this.lavinaT = 0;
    if (e.led) { this.u.led.push([e.x - 2.5, e.x + 2.5]); this.emit({ t: 'ledPlocha', x: e.x, y: e.y }); }
    if (e.nese && this.v[e.nese]) { const q = this.v[e.nese]; q.nesen = false; q.x = e.x; if (this.zakl) this.zakl[q.pid] = heightAt(this.h, e.x); q.y = heightAt(this.h, e.x); this.emit({ t: 'koulePad', pid: q.pid, x: e.x, y: q.y }); }
    this.emit({ t: 'vybuch', typ: e.typ, krok: e.krok, x: e.x, y: e.y, r: e.r, v: e.v, pid: e.pid, primo: e.primo, objem: r, bomba: e.bomba, odraz: e.odraz, iskra: e.iskra, plop: e.plop, kr: e.kr, led: e.led, teren: e.teren });
    // zásah veverek
    const bourka = this.kolo >= BOURKA_OD;
    for (const id of this.poradiHracu) {
      const s = this.v[id];
      if (!s || !s.zije) continue;
      const d = Math.hypot(e.x - s.x, e.y - (s.y + BODY_CY));
      if (e.typ === 'i') { if (e.pid !== id && (e.primo === id || d < e.zmrz)) this.zmrazit(s, e.pid); continue; }
      if (this.shotHits[id]) continue;
      if (e.typ === 'q' && e.pid === id) continue; // střepy rozpadavé šišky nikdy nezasáhnou střelce
      let hit = (e.krok === 'mound' || e.krok === 'splat') ? e.primo === id : e.hatR ? d < e.hatR : (e.primo === id || d < e.r * 0.8 + 2.0);
      if (!hit && bourka && e.krok === 'crater' && !e.hatR && d < 6) hit = true; // rozhodující bouře: čepici sundá i minutí do 6 u
      if (!hit && this.kolo >= BAL.dosahOd && e.krok === 'crater' && !e.hatR && d < e.r * 0.8 + 2.0 + Math.min(BAL.dosahMax, BAL.dosahKrok * (this.kolo - BAL.dosahOd + 1))) hit = true; // pozdní hra: větší dosah výbuchu
      if (hit) { this.shotHits[id] = 1; const ok = this.zasah(s, e.pid, s.x >= e.x ? 1 : -1, e.typ === 'j' ? 'iskra' : 'vybuch'); if (ok && e.typ === 'l') this.uhli(s, e); }
    }
    if (e.krok !== 'mound' && e.krok !== 'splat') for (const c of this.cile) if (c.zije && Math.hypot(e.x - c.x, e.y - (c.y + (c.lev || 0) + c.dy)) < e.r * 0.8 + c.r) this.trefCil(c, e.pid);
    { const P = this.prasatko; if (P && P.zije && e.krok !== 'mound' && e.krok !== 'splat' && Math.hypot(e.x - P.x, e.y - (P.y + P.lev + P.dy)) < e.r * 0.8 + P.r) this.trefPrasatko(e.pid); }
    // dárek
    const g = this.gift;
    if (g && g.stav === 'lezi' && e.krok !== 'mound' && e.krok !== 'splat') {
      if (Math.hypot(e.x - g.x, e.y - (g.y + 1.5)) < e.r * 0.8 + 2.5) {
        const sh = this.v[e.pid];
        if (sh) {
          const t = this.dar();
          sh.sisky[t]++;
          let extra = false;
          if (this.opt.znovu && !this.extraUz) { extra = true; this.extra = e.pid; this.extraUz = true; this.extraDuvod = 'darek'; }
          this.emit({ t: 'dar', pid: e.pid, typ: t, x: g.x, y: g.y, extra });
        }
        this.gift = null;
        this.zmena();
      }
    }
  }

  udalostSisky(e) {
    if (e.t === 'vybuch') { this.poVybuchu(e); }
    else if (e.t === 'rozpad') { for (const q of splitScales(e)) this.kuzele.push(q); this.emit({ t: 'rozpad', x: e.x, y: e.y }); }
    else if (e.t === 'koruna') { mound(this.h, e.x, 3.5, 2.2); omezPevny(this.h, this.pevny); this.terDirty = true; this.terVer++; this.lavina = true; this.lavinaT = 0; this.bloky.terenZmena(); this.emit(e); }
    else if (e.t === 'komin') {
      this.emit(e);
      const sh = this.v[e.pid];
      if (sh && this.kominKolo !== this.kolo) { this.kominKolo = this.kolo; const t = this.dar(); sh.sisky[t]++; this.emit({ t: 'dar', pid: e.pid, typ: t, x: e.x, y: e.y }); if (this.opt.znovu && !this.extraUz) { this.extra = e.pid; this.extraUz = true; this.extraDuvod = 'darek'; } this.zmena(); }
    }
    else if (e.t === 'kradez') this.kradez(e);
    else if (e.t === 'kaprhat') {
      const s = this.v[e.pid];
      if (s && s.zije && !this.shotHits[e.pid]) { this.shotHits[e.pid] = 1; this.emit(e); this.zasah(s, e.kdo, s.x >= e.x ? 1 : -1, 'kapr'); }
    }
    else if (e.t === 'kouleZasah') {
      const s = this.v[e.pid];
      if (s && s.zije) {
        this.emit(e);
        if (!this.shotHits[e.pid]) { this.shotHits[e.pid] = 1; this.zasah(s, e.kdo, e.dir || 1, 'koule'); }
        const c = this.kuzele.find((q) => q.typ === 'u' && q.nese === e.pid && !q.mrtva);
        if (c && !s.zije) c.nese = null;
        else if (c && e.nese) s.nesen = true;
      }
    }
    else if (e.t === 'cil') { if (e.id === 'pras') this.trefPrasatko(e.pid); else this.trefCil(this.cile.find((q) => q.id === e.id), e.pid); }
    else if (e.t === 'smash' && !this.bloky.list.some((q) => q.id === e.id)) { /* blok už není */ }
    else if (e.t === 'smash') { const b = this.bloky.list.find((q) => q.id === e.id); if (b) this.bloky.rozbij(b, e.pid, (x) => this.blokEv(x)); this.bloky.terenZmena(); }
    else this.emit(e);
  }

  // zásah bonusového cíle: odměna střelci, banner, statistika
  trefCil(c, pid) {
    if (!c || !c.zije) return;
    c.zije = false;
    const s = this.v[pid];
    if (!s) return;
    s.stat.c++;
    const d = CIL[c.typ] || CIL.darek, vydej = (t) => { s.sisky[t] = (s.sisky[t] || 0) + 1; return t; };
    const nahodna = () => vydej(this.dar());
    let odm = '', typ = null, extra = false, cepice = false;
    switch (c.typ) {
      case 'darek': case 'banka': typ = nahodna(c.typ === 'darek'); odm = SISKA_JMENO[typ]; if (c.typ === 'darek' && this.opt.znovu && !this.extraUz) { extra = true; this.extra = pid; this.extraUz = true; this.extraDuvod = 'darek'; odm += ' a střílí znovu'; } break;
      case 'snehulak': typ = vydej('o'); odm = SISKA_JMENO.o; break;
      case 'krmelec': vydej('b'); typ = vydej('a'); odm = 'borová šiška + žaludy'; break;
      case 'stromek': if (s.cepice < 3) { s.cepice++; cepice = true; odm = 'čepice zpět'; } else { typ = vydej('r'); odm = SISKA_JMENO.r; } break;
      case 'zvonek': if (s.cepice <= 1) { typ = vydej('x'); odm = SISKA_JMENO.x; } else if (this.opt.znovu && !this.extraUz) { extra = true; this.extra = pid; this.extraUz = true; this.extraDuvod = 'zvonek'; odm = 'střílí znovu'; } else { typ = vydej('r'); odm = SISKA_JMENO.r; } break;
      case 'hvezda': typ = vydej('x'); odm = SISKA_JMENO.x; break;
    }
    this.emit({ t: 'trefa', pid, id: c.id, typ: c.typ, x: c.x, y: c.y + (c.lev || 0) + c.dy, y0: c.y, sisku: typ, extra, cepice, text: s.jmeno + ' – ' + ({ darek: 'dárek', snehulak: 'sněhulák', krmelec: 'krmelec', stromek: 'stromek', zvonek: 'zvonek', banka: 'ozdoba', hvezda: 'hvězda' }[c.typ] || d.ak) + '! ' + odm.charAt(0).toUpperCase() + odm.slice(1) });
    this.zmena();
  }

  blokEv(x) {
    if (x.t === 'blokzasah') { const s = this.v[x.pid]; if (s && s.zije) this.zasah(s, null, x.odX, 'blok'); return; }
    if (x.t === 'blokrozbit' && x.pid && this.v[x.pid]) this.v[x.pid].stat.b++;
    this.emit(x);
  }

  tick(dt) {
    if (dt > 0.1) dt = 0.1;
    this.clock += dt;
    if (this.faze === 'hra') this.tickHra(dt);
    if (this.faze === 'hra' && this.bloky.list.length) this.bloky.srovnej(this.h, dt, this.alive(), (x) => this.blokEv(x));
    // veverky jedou po terénu
    for (const id of this.poradiHracu) {
      const s = this.v[id];
      if (!s || s.odesel) continue;
      const g = heightAt(this.h, s.x);
      // nohy vždy na terénu: stoupající zem zvíře nese, mizející zem = pád dolů (nikdy nestoupá samo)
      if (!s.nesen) {
        if (g >= s.y - 0.02 || s.jede) { s.y = g; s.vy = 0; }
        else { s.vy = (s.vy || 0) - 80 * dt; s.y = Math.max(g, s.y + s.vy * dt); if (s.y <= g) s.vy = 0; }
      }
      s.sklon = slopeAt(this.h, s.x);
      if (this.faze === 'hra' && s.zije) this.ustoj(s, dt);
    }
    for (const c of this.cile) if (!c.vzduch && c.zije) c.y = sedCil(this.h, c.typ, c.x); // znovu po kráterech: sněhulák na nejnižším místě pod sebou, bonusy nad zemí pod středem
    if (this.prasatko && this.prasatko.zije) this.prasatko.y = heightAt(this.h, this.prasatko.x);
    if (this.gift && this.gift.stav === 'lezi') this.gift.y = heightAt(this.h, this.gift.x);
    if (this.gift && this.gift.stav === 'pada') {
      const gf = this.gift; gf.vy -= 60 * dt; gf.y += gf.vy * dt;
      const gy = heightAt(this.h, gf.x);
      if (gf.y <= gy) { gf.y = gy; gf.stav = 'lezi'; this.emit({ t: 'dopadDaru', x: gf.x, y: gf.y }); }
    }
    // lavina
    if (this.lavina) {
      this.lavinaT += dt;
      const worst = relaxP(this.h, this.pevny, undefined, 2);
      this.terDirty = true; this.terVer++; this.bloky.terenZmena();
      if (worst < 0.002 || this.lavinaT > 6) { this.lavina = false; }
    }
  }

  // zvíře nesmí stát na prudkém svahu: po změně terénu sjede po povrchu na nejbližší rovné místo (pruh ±2,5 u se sklonem < 20°),
  // a když žádné není do 15 u, vyrovná se pod ním římsa. Poloha v `stav` (s.x) se mění tady, klient ji jen kreslí.
  ustoj(s, dt) {
    if (s.jede) {
      const d = s.cel - s.x, st = 15 * dt;
      if (Math.abs(d) <= st) { s.x = s.cel; s.jede = false; s.tv = -1; } else s.x += Math.sign(d) * st;
      return;
    }
    if (this.lavina || s.tv === this.terVer) return;
    s.tv = this.terVer;
    const h = this.h, TAN25 = 0.466, TAN20 = 0.364;
    const maxSl = (x, r) => { let m = 0; for (let xx = x - r; xx <= x + r + 1e-6; xx += 0.5) m = Math.max(m, Math.abs(slopeAt(h, xx))); return m; };
    if (maxSl(s.x, 1.5) <= TAN25) return;
    const y0 = heightAt(h, s.x);
    const volne = (x) => {
      if (x < 6 || x > W - 6 || maxSl(x, 2.5) >= TAN20) return false;
      // jen dolů nebo stranou: cíl i cesta nesmí být výš než start (zvíře nikdy nesjíždí do kopce)
      const a = Math.min(s.x, x), b = Math.max(s.x, x);
      for (let xx = a; xx <= b + 1e-6; xx += 0.5) if (heightAt(h, xx) > y0 + 0.4) return false;
      for (const o of this.poradiHracu) { const t = this.v[o]; if (t && t !== s && !t.odesel && t.zije && Math.abs(t.x - x) < 6) return false; }
      for (const b of this.bloky.list) if (!b.mrtvy && Math.abs(b.x - x) < 5) return false;
      return true;
    };
    for (let d = 0.5; d <= 15; d += 0.5) {
      for (const sg of [-1, 1]) { const x = s.x + sg * d; if (volne(x)) { s.cel = x; s.jede = true; this.emit({ t: 'jede', pid: s.pid, x0: s.x, x1: x }); return; } }
    }
    // římsa: pod zvířetem srovnat pruh ±2,5 u na nejnižší výšku (ne pod pevné jádro)
    let lo = 1e9, pv = 0; const i0 = Math.max(0, Math.round((s.x - 2.5) / DX)), i1 = Math.min(N - 1, Math.round((s.x + 2.5) / DX));
    for (let i = i0; i <= i1; i++) { lo = Math.min(lo, h[i]); pv = Math.max(pv, this.pevny ? this.pevny[i] : 0); }
    lo = Math.max(lo, pv);
    for (let i = i0; i <= i1; i++) h[i] = lo;
    omezPevny(h, this.pevny); relaxP(h, this.pevny, undefined, 2);
    this.terDirty = true; this.terVer++; this.bloky.terenZmena(); s.tv = this.terVer;
    this.emit({ t: 'rimsa', pid: s.pid, x: s.x, y: lo });
  }

  tickHra(dt) {
    const sk = this.sanky;
    if (sk) {
      sk.t += dt;
      sk.x += sk.dir * 150 * dt;
      if (!sk.shozen && ((sk.dir > 0 && sk.x >= sk.gx) || (sk.dir < 0 && sk.x <= sk.gx))) {
        sk.shozen = true;
        this.gift = { x: sk.gx, y: sk.y - 2, vy: 0, stav: 'pada', r: 3 };
        this.emit({ t: 'shoz', x: sk.gx, y: sk.y });
      }
      if (sk.x < -30 || sk.x > W + 30) this.sanky = null;
    }
    switch (this.pod) {
      case 'uvod':
        this.timer -= dt; if (this.timer <= 0) this.startKolo(); break;
      case 'jezisek':
        this.timer -= dt;
        if (this.timer <= 0) { this.pod = 'mir'; this.tahCas = this.opt.tah; this.timer = 0; this.emit({ t: 'tah', pid: this.naTahu }); this.zmena(); }
        break;
      case 'dar': {
        this.timer -= dt;
        // sáně dolétají už jen pro oko; tah začne, jakmile dárek leží
        if ((this.gift && this.gift.stav === 'lezi') || this.timer <= 0) { this.pod = 'pauza2'; this.timer = 0.3 * this.f; }
        break;
      }
      case 'pauza2': this.timer -= dt; if (this.timer <= 0) this.dalsiTah(); break;
      case 'mir': {
        this.tahCas -= dt;
        const s = this.v[this.naTahu];
        if (!s || !s.zije) { this.konecTahu(); break; }
        // odpojený (zamčený telefon): 25 s od výpadku na odemknutí; kdo odešel dávno, je přeskočen hned
        if (!s.on && s.offSince && this.clock - s.offSince > 25) { this.emit({ t: 'preskoceno', pid: s.pid, duvod: 'odpojen' }); this.konecTahu(); break; }
        if (this.tahCas <= 0) { this.emit({ t: 'preskoceno', pid: s.pid, duvod: 'cas' }); this.konecTahu(); }
        break;
      }
      case 'let': {
        this.acc += dt;
        // pojistka: šiška, která se kutálí/poskakuje moc dlouho, tah nesmí blokovat (mobil by psal „letí“)
        this.letT = (this.letT || 0) + dt;
        if (this.letT > 9) for (const c of this.kuzele) c.mrtva = true;
        let steps = 0;
        const ctx = { h: this.h, vitr: this.vitr, veverky: this.alive().map((s) => ({ pid: s.pid, x: s.x, y: s.y, zije: s.zije, cep: s.cepice })), bloky: this.bloky.list, cile: this.prasatko && this.prasatko.zije ? this.cile.concat([this.prasatko]) : this.cile, objekty: this.u.objekty, led: this.u.led };
        while (this.acc >= STEP && steps < 20) {
          this.acc -= STEP; steps++;
          for (const c of this.kuzele.slice()) {
            if (c.mrtva) continue;
            const ev = stepCone(c, STEP, ctx);
            for (const e of ev) {
              this.udalostSisky(e);
              if (e.t === 'vybuch' || e.t === 'kradez' || e.t === 'kaprhat' || e.t === 'kouleZasah') ctx.veverky = this.alive().map((s) => ({ pid: s.pid, x: s.x, y: s.y, zije: s.zije, cep: s.cepice }));
            }
            if (c.typ === 'u' && c.nese && !c.mrtva) { const q = this.v[c.nese]; if (q) { q.x = c.x; q.y = c.y + c.r * 0.8; q.nesen = true; } }
          }
          this.kuzele = this.kuzele.filter((c) => !c.mrtva);
          if (ctx.zmenaH) { ctx.zmenaH = false; omezPevny(this.h, this.pevny); this.terDirty = true; this.terVer++; this.bloky.terenZmena(); }
          if (this.kuzele.length === 0) break;
        }
        if (this.kuzele.length === 0) for (const id of this.poradiHracu) { const q = this.v[id]; if (q) q.nesen = false; }
        if (this.kuzele.length === 0) { this.pod = 'usadit'; this.timer = 0; this.usadT = 0; this.tukLast = false; this.zmena(); }
        else { const ta = this.tukAkt(); if (ta !== this.tukLast) { this.tukLast = ta; this.zmena(); } }
        break;
      }
      case 'usadit':
        this.usadT = (this.usadT || 0) + dt;
        if (this.usadT > 3) { this.usadT = 0; this.lavina = false; this.zakl = null; this.konecTahu(); break; }
        if (!this.lavina && !this.bloky.padaji() && !(this.gift && this.gift.stav === 'pada')) {
          this.timer += dt;
          if (this.timer > 0.2) {
            // zasypání sněhem
            if (this.zakl) {
              for (const s of this.alive()) {
                const g = heightAt(this.h, s.x);
                if (g - this.zakl[s.pid] > 2.5) { this.emit({ t: 'zasypan', pid: s.pid, x: s.x, y: g }); this.zasah(s, null, 0, 'sneh'); }
              }
              this.zakl = null;
              this.lavina = true; this.lavinaT = 0;
              this.timer = 0;
              this.pod = 'usadit2';
            } else this.konecTahu();
          }
        }
        break;
      case 'usadit2':
        this.usadT = (this.usadT || 0) + dt;
        if (this.usadT > 3) { this.usadT = 0; this.lavina = false; this.konecTahu(); break; }
        if (!this.lavina && !this.bloky.padaji()) this.konecTahu();
        break;
      case 'pauza':
        this.timer -= dt;
        if (this.timer <= 0) {
          this.naTahu = null;
          const ex = this.extra && this.v[this.extra]; this.extra = null;
          if (this.alive().length <= 1) this.konecHry();
          else if (ex && ex.zije) { this.naTahu = ex.pid; this.pod = 'mir'; this.tahCas = this.opt.tah; this.timer = 0; ex.mir.p = 0; this.znovuAkt = true; this.emit({ t: 'tah', pid: ex.pid, extra: true }); this.emit({ t: 'znovu', pid: ex.pid, duvod: this.extraDuvod || 'darek' }); this.zmena(); }
          else this.dalsiTah();
        }
        break;
    }
  }

  jeLet() { return this.pod === 'let' || this.pod === 'usadit' || this.pod === 'usadit2' || this.pod === 'pauza' || this.pod === 'dar'; }

  snapshot(zaokr = true) {
    const hraci = {};
    for (const id of this.poradiHracu) {
      const s = this.v[id];
      if (!s) continue;
      hraci[id] = { jmeno: s.jmeno, barva: s.barva, vyhry: s.vyhry || 0, trofeje: s.trofeje || 0, zvire: s.zvire | 0, robot: s.robot ? true : undefined, minule: s.minule, cepice: s.cepice, x: +(s.x / W).toFixed(3), vpravo: s.vpravo, sisky: Object.assign({}, s.sisky), sber: !!(s.sber && s.zije), stat: s.stat, zmrzly: s.zmrzly ? true : undefined };
    }
    const mir = this.pod === 'mir' && !!this.naTahu;
    const zbyva = mir ? Math.max(0, Math.ceil(this.tahCas)) : 0;
    return {
      uroven: this.uroven, urovenJmeno: UROVNE[this.uroven - 1].jmeno, boti: this.boti, finale: this.finale || undefined, sampion: this.sampion || undefined,
      faze: this.faze, kolo: this.kolo, poradi: this.poradi.slice(), naTahu: this.naTahu, znovu: !!this.znovuAkt,
      tahKonec: mir ? Date.now() + Math.round(this.tahCas * 1000) : 0,
      zbyva, let: this.pod !== 'mir' && this.faze === 'hra', pod: this.pod, rozhodlText: this.rozhodl ? TEXT_ROZHODL[this.rozhodl] : undefined, tuk: this.tukAkt(), vitr: +this.vitr.toFixed(2), vitez: this.vitez, hraci,
    };
  }
}

// ---- bot pro demo ----
function gauss(r) { return (r() + r() + r() - 1.5) * 1.15; }

const NOVE_SIM = 'ngcjuihefl';
// metrika vzdálenosti dopadu od cíle podle zbraně (j: nejbližší jiskra, c: nejbližší bod skluzu, n: poslední dopad)
function metrika(typ, r, tx, ty) {
  const all = r.all || [];
  if (!all.length) return Math.hypot(r.x - tx, r.y - ty);
  if (typ === 'n') { const e = all[all.length - 1]; return Math.hypot(e.x - tx, e.y - ty); }
  if (typ === 'j' || typ === 'c') { let m = 1e9; for (const e of all) m = Math.min(m, Math.hypot(e.x - tx, e.y - ty)); return m; }
  return Math.hypot(r.x - tx, r.y - ty);
}
function hledej(hra, me, typ, tx, ty, ap, pp) {
  const x0 = me.x, y0 = me.y + SLING_Y, soup = NOVE_SIM.indexOf(typ) >= 0 ? hra.alive().filter((q) => q.pid !== me.pid).map((q) => ({ pid: q.pid, x: q.x, y: q.y, zije: true, cep: q.cepice })) : [];
  const simTyp = typ === 'o' || NOVE_SIM.indexOf(typ) >= 0 ? typ : 's';
  let best = null;
  for (let a = 0.25; a < 2.9; a += ap) {
    for (let p = 0.2; p <= 1.0001; p += pp) {
      if ((tx > me.x) !== (Math.cos(a) > 0)) continue;
      const r = simulateShot(hra.h, x0 + Math.cos(a) * SLING_X, y0, a, p, simTyp, hra.vitr, 6, hra.bloky.list, soup, hra.u && hra.u.led, hra.u && hra.u.objekty);
      const d = metrika(typ, r, tx, ty);
      if (!best || d < best.d) best = { a, p, d };
    }
  }
  return best;
}

export function planShot(hra, pid, rnd, chyba = 1) {
  const me = hra.v[pid];
  const cile = hra.alive().filter((s) => s.pid !== pid);
  if (!me || !cile.length) return { a: 1, p: 0.5, s: 's' };
  const vodce = cile.slice().sort((a, b) => (b.cepice - a.cepice) || (b.stat.h - a.stat.h) || (Math.abs(a.x - me.x) - Math.abs(b.x - me.x)))[0];
  cile.sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x));
  let c = cile[Math.min(cile.length - 1, rnd() < 0.7 ? 0 : (rnd() * cile.length) | 0)];
  const zc = hra.cile.filter((q) => q.zije); if (hra.prasatko && hra.prasatko.zije) zc.push(hra.prasatko, hra.prasatko);
  if (zc.length && rnd() < 0.3) { const q = zc[(rnd() * zc.length) | 0]; c = { x: q.x, y: q.y + (q.lev || 0) + q.dy - BODY_CY }; }
  const own = ['b', 'o', 'z', 'r', 'm', 'a', 'k', 'p', 'n', 'g', 'c', 'h', 'j', 'u', 'i', 'f', 'l'].filter((t) => me.sisky[t] > 0);
  let typ = 's';
  if (own.length && rnd() < 0.45) typ = own[(rnd() * own.length) | 0];
  if (me.sisky.x > 0 && Math.abs(c.x - me.x) > 26 && rnd() < 0.6) typ = 'x'; // bomba jen na dálku, aby nesundala čepici střelci
  // rampouch míří na vedoucího, sněhová koule a kapr jen když dávají smysl
  if (me.sisky.i > 0 && !vodce.zmrzly && !vodce.zmrzPosl && rnd() < 0.7) { typ = 'i'; c = vodce; }
  else if (me.sisky.u > 0 && rnd() < 0.5) {
    const b = hledej(hra, me, 'u', c.x, c.y + BODY_CY, 0.12, 0.1);
    if (b && b.d < 7) { typ = 'u'; }
  } else if (me.sisky.c > 0 && Math.abs(c.x - me.x) < 45 && Math.abs(c.y - me.y) < 12 && rnd() < 0.6) typ = 'c';
  if (typ === 'u' && me.sisky.u <= 0) typ = 's';
  if (typ === 'c' && me.sisky.c <= 0) typ = 's';
  if (typ === 's' && rnd() < 0.25) typ = 'e'; // sněhová koule je pro roboty druhá základní střela
  const tx = c.x, ty = c.y + BODY_CY;
  if (typ === 'p') { // padavka: letí nad cíl a ťukem se zřítí
    const dir = tx > me.x ? 1 : -1, ax = hra.vitr * 8; let bp = null;
    for (let a = 0.5; a < 1.45; a += 0.03) for (let p = 0.25; p <= 1.0001; p += 0.03) {
      const an = dir > 0 ? a : Math.PI - a, v = 18 + p * 60, vx = Math.cos(an) * v, vy = Math.sin(an) * v;
      const x0 = me.x + Math.cos(an) * SLING_X, y0 = me.y + SLING_Y, A = 0.5 * ax, B = vx, C = x0 - tx, D = B * B - 4 * A * C;
      const tt = Math.abs(A) < 1e-6 ? -C / B : (-B + Math.sqrt(Math.max(0, D)) * (B > 0 ? 1 : -1)) / (2 * A);
      if (!(tt > 0.2)) continue;
      const yy = y0 + vy * tt - 15 * tt * tt;
      const d = Math.abs(yy - (ty + 10));
      if (!bp || d < bp.d) bp = { a: an, p, d };
    }
    if (bp) return { a: bp.a + gauss(rnd) * 0.01 * chyba, p: bp.p, s: 'p', tap: { typ: 'p', tx, dir } };
    typ = 's';
  }
  const best = hledej(hra, me, typ, tx, ty, 0.05, 0.04);
  if (!best) return { a: tx > me.x ? 0.8 : 2.3, p: 0.6, s: 's' };
  const e = 0.03 * chyba;
  const out = { a: best.a + gauss(rnd) * e, p: Math.max(0.15, Math.min(1, best.p * (1 + gauss(rnd) * 0.05 * chyba))), s: typ };
  if (typ === 'r') out.tap = { typ: 'r', after: 0.3 + rnd() * 0.2 };
  else if (typ === 'k' && rnd() < 0.5) out.tap = { typ: 'k', after: 0.4 };
  return out;
}
