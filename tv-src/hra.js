// Řadič TV: síť, boti, události hry -> plátno/HUD/zvuk, hlavní smyčka, kvalita a měření fps.
import { Plocha, QUAL } from './plocha.js';
import { Spr } from './spr.js';
import { Hra, planShot, NAZVY_BOTU, SISKA_JMENO } from './pravidla.js';
import { Hud } from './hud.js';
import { UROVNE } from './urovne.js';
import { planDekor } from './dekor.js';
import { Zvuk } from './zvuk.js';
import { heightAt, slopeAt, mulberry32, SLING_X, SLING_Y } from './fyzika.js';
import { sestavJmenovky, kolizeJmenovek } from './jmenovky.js';
import { pripoj as pripojKontrolu } from './kontrola.js';

const FALLBACK_BARVY = ['#e0352b', '#1f4fc4', '#1f9a4c', '#ffc21a', '#ff7a1a', '#8a3fd6', '#ff5fa2', '#ffffff'];
const EMOJI = ['👏', '😂', '😱', '🎄', '❄️', '🐿️'];
const SLOTY_LOBBY = [3, 4, 2, 5, 1, 6, 0, 7]; // pořadí plošin, na které naskakují hráči v lobby

function barvyHex() {
  const S = window.Sisky;
  if (S && S.BARVY) return S.BARVY.map((b) => b.hex);
  return FALLBACK_BARVY;
}

export function spust() {
  const P = new URLSearchParams(location.search);
  const demoN = Math.max(0, Math.min(8, parseInt(P.get('demo') || '0', 10) || 0));
  const demo = demoN >= 2;
  const rychle = P.get('rychle') === '1';
  const lobbyOnly = P.get('lobby') === '1';
  const qParam = P.get('q');
  const msg = document.getElementById('msg');
  const stage = document.getElementById('stage');
  const canvas = document.getElementById('cv');
  const ui = document.getElementById('ui');
  const HEX = barvyHex();

  // ---- rozvržení 16:9 ----
  let predehrato = false;
  let stageW = 1280;
  function layout() {
    const de = document.documentElement, w = Math.max(100, Math.min(window.innerWidth, de.clientWidth || 1e5)), h = Math.max(56, Math.min(window.innerHeight, de.clientHeight || 1e5));
    let sw = w, sh = Math.round((w * 9) / 16);
    if (sh > h) { sh = h; sw = Math.round((h * 16) / 9); }
    stage.style.width = sw + 'px'; stage.style.height = sh + 'px';
    stage.style.left = Math.round((w - sw) / 2) + 'px'; stage.style.top = Math.round((h - sh) / 2) + 'px';
    stageW = sw;
    const tr = 'scale(' + sw / 1280 + ')';
    ui.style.webkitTransform = tr; ui.style.transform = tr;
  }
  layout();
  setInterval(layout, 700); // pojistka: panel/okno někdy nepošle resize
  window.addEventListener('orientationchange', layout);

  const ua = navigator.userAgent || '';
  const tizen = /Tizen|SMART-TV|Web0S/i.test(ua);
  const auto = !QUAL[qParam];
  const q0 = QUAL[qParam] ? qParam : 'stredni';
  if (!canvas.getContext || !canvas.getContext('2d')) {
    msg.style.display = 'block'; msg.innerHTML = 'Tento prohlížeč neumí Canvas, hra se nespustí.';
    return null;
  }
  const sprDir = P.get('sprdir') || '/spr';
  const spr = new Spr({ dir: P.get('sprdir') || '/spr', off: P.get('spr') === '0' });
  spr.nactiKulisy();
  const pl = new Plocha(canvas, spr, q0, stageW);
  const hud = new Hud(ui, sprDir);
  const zvuk = new Zvuk();
  setTimeout(() => zvuk.predehrej(), 2500);
  // dárky (oříznutí z atlasu) a okraje políček prasátka čtou pixely – udělat to v čekárně, ne při dopadu
  const predehrejObrazky = () => {
    try {
      const p = spr.prasatko(), d0 = spr.darek(0), hotovo = d0 && d0.img && d0.img.tagName === 'CANVAS' && p && p.real;
      if (!hotovo && performance.now() < 25000) return false; // obrázky se ještě načítají
      for (let i = 0; i < 8; i++) spr.darek(i);
      if (p && p.real) for (let i = 0; i < 3; i++) pl.bboxPolicka(p, 'pr' + i, i, 0);
    } catch (e) { /* nic */ }
    return true;
  }; // efekty dekódovat předem (jinak cuknutí při dopadu)
  // překážky pro umístění stuhy (obdélníky v návrhových px): zvířata, cíle, dárek, sáně, prasátko a okraj terénu
  hud.obstFn = () => {
    const O = [], CVv = { hvezda: 3.8, banka: 2.4, darek: 4.6, snehulak: 10.2, krmelec: 6.6, stromek: 9.6, zvonek: 3.2 }, kk = pl.k || 1;
    if (pl.zr) for (const q in pl.zr) O.push(pl.zr[q]);
    for (const c of hra.cile) if (c.zije) { const cx = px(c.x), w = 3.2 * 8 * kk; O.push([cx - w, py(c.y + (CVv[c.typ] || 4) + (c.dy || 0)) - 4, cx + w, py(c.y) + 4]); }
    if (hra.gift) { const cx = px(hra.gift.x), w = 3.2 * 8 * kk; O.push([cx - w, py(hra.gift.y + 5), cx + w, py(hra.gift.y) + 4]); }
    if (hra.prasatko && hra.prasatko.zije) { const cx = px(hra.prasatko.x), w = 4 * 8 * kk; O.push([cx - w, py(hra.prasatko.y + 6), cx + w, py(hra.prasatko.y) + 4]); }
    if (hra.sanky) { const cx = px(hra.sanky.x); O.push([cx - 70, py(hra.sanky.y + 5), cx + 70, py(hra.sanky.y - 3)]); }
    for (const b of hra.bloky.list) if (!b.mrtvy) { const cx = px(b.x), w = 1.3 * 8 * kk; O.push([cx - w, py(b.y + 2.2), cx + w, py(b.y)]); }
    for (const o of pl.objekty || []) {
      if (o.typ === 'smrk') { const cx = px(o.x), w = 3 * 8 * kk; O.push([cx - w, py(o.y + (o.vyska || 10)), cx + w, py(o.y)]); }
      else if (o.typ === 'chalupa') { const cx = px(o.x), w = ((o.w || 16) / 2) * 8 * kk; O.push([cx - w, py(o.y + 17), cx + w, py(o.y)]); }
    }
    for (const d of pl.dekor || []) { const y0 = heightAt(hra.h, d.x), cx = px(d.x), w = 2.5 * 8 * kk; O.push([cx - w, py(y0 + (d.v || 8)), cx + w, py(y0)]); }
    for (let x = 0; x < 160; x += 2) { const y = py(heightAt(hra.h, x)), cx = px(x); if (y < 230) O.push([cx - 8, y - 6, cx + 8, y + 30]); }
    return O;
  };
  hud.rychle = rychle; hud.uvodOff = P.get('uvod') === '0';
  const hra = new Hra({ rychle, jezisek: P.get('jezisek') === '1', prasatko: P.get('prasatko') === '1', seed: 4242, uroven: parseInt(P.get('uroven') || '0', 10) || undefined, boti: (() => { try { return localStorage.getItem('sisky_boti') !== '0'; } catch (e) { return true; } })() });
  pl.setTerrain(hra.h, hra.h0); pl.setProstredi(hra.uroven, hra.u, hra.pevny);
  let terVer = hra.terVer, terLast = 0, zvukPriprava = -1;

  const ents = new Map();
  let net = null, tvOnline = true;
  const T0 = performance.now();
  const clock = () => (performance.now() - T0) / 1000;
  const hexOf = (b) => HEX[b % HEX.length];
  const px = (x) => pl.dx(x), py = (y) => pl.dy(y); // svět -> návrhový prostor HUD (zvednutý a zmenšený svět)

  // ikony čepic pro HUD (z čepice sprite nebo kresby)
  const hatCache = {};
  function hatUrl(barva) {
    const k = barva + ':' + spr.ver;
    if (hatCache[k] !== undefined) return hatCache[k];
    let url = '';
    try {
      const c = spr.cepice(barva, hexOf(barva)), cv = document.createElement('canvas'); cv.width = 52; cv.height = 44;
      const g = cv.getContext('2d'), iw = c.img.width || c.img.naturalWidth, ih = c.img.height || c.img.naturalHeight, s = Math.min(52 / iw, 44 / ih);
      g.drawImage(c.img, (52 - iw * s) / 2, 44 - ih * s, iw * s, ih * s);
      url = cv.toDataURL('image/png');
    } catch (e) { url = ''; }
    hatCache[k] = url; return url;
  }

  // ---- síť ----
  const room = (window.Sisky && window.Sisky.mistnost) ? window.Sisky.mistnost() : 'doma';
  let lastPub = 0, lastPubVer = -1, lastSig = '';
  function publish(force) {
    if (!net || !net.pripojeno) return;
    const now = performance.now();
    if (!force && hra.ver === lastPubVer && now - lastPub < 5000) return;
    const s = hra.snapshot();
    const sig = JSON.stringify(s, (k, v) => (k === 'zbyva' || k === 'tahKonec' ? undefined : v));
    if (!force && sig === lastSig && now - lastPub < 5000) { lastPubVer = hra.ver; return; }
    lastSig = sig; lastPubVer = hra.ver; lastPub = now;
    net.posli({ t: 'stav', s });
  }
  if (!demo && window.Sisky && window.Sisky.pripoj) {
    net = window.Sisky.pripoj('tv', room, {
      lobby(m) {
        tvOnline = true;
        const list = (m.hraci || []).map((h) => ({ pid: h.pid, jmeno: h.jmeno, barva: h.barva, on: h.on, zvire: h.zvire | 0 }));
        for (const pid in hra.v) if (!hra.v[pid].robot && !list.some((l) => l.pid === pid)) hra.odejdi(pid);
        hra.nastavLide(list);
        publish(true);
      },
      zprava(m) { api.nMsg = (api.nMsg || 0) + 1; api.lastMsg = m.t; if (m.t === 'od' && m.pid) { if (hud.uvodDrzi && m.z && (m.z.t === 'start' || m.z.t === 'znovu' || m.z.t === 'ok')) hud.uvodPreskoc(); hra.vstup(m.pid, m.z); if (m.z && m.z.t === 'znovu' && net && net.posli) net.posli({ t: 'ack', pid: m.pid, k: 'znovu', faze: hra.faze }); } },
      spojeni(ok) { if (ok) { lastPubVer = -1; setTimeout(() => publish(true), 300); } },
    });
  }

  // ---- boti (demo i soupeři při hře jednoho hráče) ----
  let botTap = null, botPlan = null, botPid = null, botStart = 0, demoEnd = 0, demoT = 0;
  const botRnd = mulberry32(777);
  if (demo) {
    const list = [];
    for (let i = 0; i < demoN; i++) list.push({ pid: 'bot-' + i, jmeno: NAZVY_BOTU[i], barva: i, on: true, zvire: i % 10, robot: true });
    hra.nastavLide(list);
  }
  function botTick(dt) {
    demoT += dt;
    const f = rychle ? 0.25 : 1;
    if (demo) {
      if (hra.faze === 'lobby' && !lobbyOnly && demoT > 2.2 * f + (rychle ? 0 : 0.8)) hra.start();
      if (hra.faze === 'konec') {
        if (!demoEnd) demoEnd = clock();
        if (clock() - demoEnd > 6) { demoEnd = 0; hra.znovu(); }
      } else demoEnd = 0;
    }
    const cur = hra.naTahu && hra.v[hra.naTahu];
    if (hra.faze === 'hra' && hra.pod === 'mir' && cur && cur.robot) {
      const pid = hra.naTahu;
      if (botPid !== pid || !botPlan) {
        botPid = pid; botStart = demoT;
        botPlan = planShot(hra, pid, botRnd, demo ? 1.0 : 1.4);
        botPlan.think = (demo ? 1.3 + botRnd() * 1.4 : 1.5 + botRnd() * 0.5) * f;
        if (botRnd() < 0.6) hra.vstup(pid, { t: 'sber' });
      } else {
        const k = Math.min(1, (demoT - botStart) / botPlan.think), s = hra.v[pid];
        if (k < 1) { hra.vstup(pid, { t: 'mir', a: botPlan.a, p: botPlan.p * Math.min(1, k * 1.3) }); if (!s.aimSound && k > 0.15) { s.aimSound = 1; zvuk.soubor('prak_natah', 0.5, 0.5); } }
        else { s.aimSound = 0; hra.vstup(pid, { t: 'pal', a: botPlan.a, p: botPlan.p, s: botPlan.s }); botTap = botPlan.tap ? Object.assign({ pid, t0: demoT }, botPlan.tap) : null; botPlan = null; }
      }
    } else if (hra.pod !== 'mir') { botPlan = null; botPid = null; }
    if (botTap) {
      if (hra.pod !== 'let') botTap = null;
      else {
        const c = hra.kuzele.find((q) => q.pid === botTap.pid && q.typ === botTap.typ);
        if (c) {
          const go = botTap.typ === 'p' ? (c.x - botTap.tx) * botTap.dir >= 0 : (demoT - botTap.t0) >= botTap.after;
          if (go) { hra.vstup(botTap.pid, { t: 'tuk' }); botTap = null; }
        }
      }
    }
    if (hra.faze === 'hra' && botRnd() < dt * 0.05) {
      const mrtvi = hra.poradiHracu.filter((p) => hra.v[p] && !hra.v[p].zije && !hra.v[p].odesel);
      if (mrtvi.length) hra.vstup(mrtvi[(botRnd() * mrtvi.length) | 0], { t: 'smajl', e: (botRnd() * 6) | 0 });
    }
  }

  // ---- entity (zvířátka) a jejich animace ----
  let winX = null, winTop = 100, fwT = 0;
  // nehrající zvíře se dívá na nejbližšího živého soupeře (a pokud žádný není, do středu scény)
  function smerSoupere(id, s) {
    let best = null, bd = 1e9;
    for (const o of hra.poradiHracu) { if (o === id) continue; const q = hra.v[o]; if (!q || q.odesel || !q.zije) continue; const d = Math.abs(q.x - s.x); if (d < bd) { bd = d; best = q; } }
    return best ? best.x > s.x : s.x < 80;
  }
  function seznamEnt() {
    if (hra.faze !== 'konec') winX = null;
    const out = [];
    if (hra.faze === 'lobby') {
      const pls = (hra.h.pl || []).slice().sort((a, b) => a.x - b.x);
      const nl = Math.min(8, hra.lide.length);
      hra.lide.slice(0, 8).forEach((l, i) => {
        // mezi panelem s QR (vlevo) a seznamem hráčů (vpravo), vždy ≥ 40 px od okrajů obrazovky
        const p = { x: nl <= 1 ? 80 : 46 + i * (68 / (nl - 1)) };
        out.push({ pid: l.pid, jmeno: l.jmeno, barva: l.barva, zv: l.zvire | 0, robot: l.robot, x: p.x, vpravo: p.x < 80, cepice: 3, zije: true, mirOn: false, a: 1, p: 0, tx: p.x });
      });
    } else {
      for (const id of hra.poradiHracu) {
        const s = hra.v[id];
        if (!s || s.odesel) continue;
        let x = s.x;
        if (hra.faze === 'konec' && hra.vitez === id) {
          if (winX === null) { winX = s.x; let b = -1; for (let xx = 10; xx <= 150; xx += 1) { if (xx > 30 && xx < 132) continue; const hy = heightAt(hra.h, xx) - Math.abs(xx - s.x) * 0.02; if (hy > b) { b = hy; winTop = xx; } } }
          winX += Math.max(-0.4, Math.min(0.4, winTop - winX)); x = winX;
        }
        const aim = hra.naTahu === id && hra.pod === 'mir' && s.mir.p > 0.02;
        out.push({ pid: id, jmeno: s.jmeno, barva: s.barva, zv: s.zvire | 0, robot: s.robot, x, vpravo: (aim || (hra.naTahu === id && (hra.pod === 'let' || hra.pod === 'mir'))) ? Math.cos(s.mir.a) >= 0 : smerSoupere(id, s),
          cepice: s.cepice, zije: s.zije, zmrz: !!s.zmrzly, nesen: !!s.nesen, mirOn: aim, a: s.mir.a, p: s.mir.p, sklon: s.sklon || 0, jede: !!s.jede, cel: s.cel });
      }
    }
    return out;
  }
  const hasAn = (e, an, m) => m.anim[an] && m.anim[an].length;
  function animLen(e, an) { const m = spr.postava(e.zv, e.barva, e.hex).meta; return (m.anim[an] || m.anim.klid || [0]).length; }

  // portrét v barvě hráče (public/spr/<zvire>_hlava_<barva>.png)
  function portretUrl(zv, barva) { return sprDir + '/' + (spr.zvirata[zv | 0] || { id: 'veverka' }).id + '_hlava_' + (((barva | 0) % 8) + 8) % 8 + '.png'; }
  function syncEnts(t) {
    const list = seznamEnt(), seen = {};
    for (const d of list) {
      seen[d.pid] = 1;
      let e = ents.get(d.pid);
      if (!e || e.barva !== d.barva || e.zv !== d.zv) {
        e = { pid: d.pid, barva: d.barva, zv: d.zv, hex: hexOf(d.barva), seed: Math.random() * 10, shot: null, deadT0: 0, x: d.x, y: 0, joinT: 0, walking: false, d: null };
        if (hra.faze === 'lobby') { e.x = d.x < 80 ? -6 : 166; e.walking = true; zvuk.join(); }
        ents.set(d.pid, e);
      }
      e.d = d;
      e.robot = d.robot;
      // chůze po terénu při naskočení v lobby
      if (e.walking) {
        const dir = d.tx > e.x ? 1 : -1, step = 34 * (1 / 60);
        if (Math.abs(d.tx - e.x) <= step) { e.x = d.tx; e.walking = false; e.cheerUntil = t + 1.4; e.cheerT0 = t; } else e.x += dir * step;
        e.walkDir = dir;
      } else e.x = d.x;
      e.y = heightAt(hra.h, e.x);
      if (!d.zije && !e.deadT0) e.deadT0 = t;
      if (d.zije && e.deadT0) e.deadT0 = 0;
    }
    for (const [pid] of ents) if (!seen[pid]) ents.delete(pid);
  }

  // vyplní údaje pro vykreslení jedné postavy
  function poseOf(e, t) {
    const d = e.d, out = { pid: e.pid, zv: e.zv, barva: e.barva, hex: e.hex, seed: e.seed, x: e.x, y: e.y, mir: !d.vpravo, an: 'klid', f: 0, rot: 0, hop: 0, sink: 0, mound: false };
    out.zmrz = !!d.zmrz; out.skryt = !!d.nesen;
    if (e.lastMir !== undefined && e.lastMir !== !d.vpravo) e.flipT = t;
    e.lastMir = !d.vpravo;
    if (e.flipT && t - e.flipT < 0.12) out.fk = 1 - 0.15 * Math.sin(Math.PI * (t - e.flipT) / 0.12);
    const sh = e.shot;
    const mm = spr.postava(e.zv, e.barva, e.hex).meta;
    const hasBeh = !!(mm.anim.beh && mm.anim.beh.length);
    if (d.zmrz) { out.an = 'klid'; out.f = 0; }
    else if (sh && t - sh.t0 < sh.dur) {
      out.an = sh.an; const tt = t - sh.t0; let i;
      // zvířátko zůstává vždy ve stoje: jen překvapený (1.) a posazený (4.) obrázek, nikdy ty, kde leží na zádech;
      // náklon nejvýš ~13° (0,22 rad) a hned zpět, přitom zmáčknutí a malý odskok
      if (sh.an === 'zasah') {
        i = tt < 0.42 ? 0 : 3;
        const env = tt < 0.42 ? Math.sin(Math.PI * Math.min(1, tt / 0.42)) : 0;
        out.rot += sh.dir * 0.22 * env; out.hop = 0.8 * env; out.sq = 1 - 0.12 * Math.sin(Math.PI * Math.min(1, tt / 0.3));
      }
      else i = Math.floor(tt * 10);
      out.f = Math.min(animLen(e, sh.an) - 1, i);
    } else if (!d.zije) {
      out.an = 'zasypana'; const dt = t - e.deadT0;
      out.f = dt < 0.6 ? 0 : 1 + (Math.floor((dt - 0.6) * 2.2) % Math.max(1, animLen(e, 'zasypana') - 1));
      out.sink = 1.3; out.rot = 0; out.dead = true;
    } else if (e.walking || d.jede) {
      if (d.jede) e.walkDir = d.cel > e.x ? 1 : -1;
      out.an = hasBeh ? 'beh' : 'radost'; out.f = Math.floor(t * 10) % animLen(e, out.an); out.mir = e.walkDir < 0; out.hop = hasBeh ? 0 : Math.abs(Math.sin(t * 9)) * 1.0;
    } else if (hra.faze === 'konec' && hra.vitez === e.pid) {
      out.an = 'radost'; out.f = Math.floor(t * 10) % animLen(e, 'radost'); out.hop = Math.abs(Math.sin(t * 5)) * 0.9; out.mir = false;
    } else if (e.cheerUntil && t < e.cheerUntil) {
      out.an = 'radost'; out.f = Math.floor((t - e.cheerT0) * 10) % animLen(e, 'radost');
    } else if (d.mirOn) {
      out.an = 'mir'; out.f = d.p < 0.25 ? 0 : d.p < 0.5 ? 1 : d.p < 0.8 ? 2 : 3;
    } else {
      const cyc = 0.4 + 2.6 + ((e.seed * 7.3) % 3), ph = (t + e.seed * 3.1) % cyc;
      out.f = ph < 0.4 ? Math.floor(ph * 10) % animLen(e, 'klid') : 0;
    }
    return out;
  }

  // ---- události hry ----
  // plovoucí kartička těsně nad jmenovkou (nebo nad hlavou) vlastníka; hud ji ještě sevře do obrazu
  function ownerAnchor(pid) {
    const z = pl.zr && pl.zr[pid]; if (!z) return null;
    let y = z[1] - 8;
    const tb = hud.tagBox && hud.tagBox[pid];
    if (tb && tb[3] > z[1] - 70 && tb[1] < z[3]) y = Math.min(y, tb[1] - 6); // jmenovka nad zvířetem: plovák nad ní
    return [(z[0] + z[2]) / 2, y];
  }
  hud.ownerFn = ownerAnchor;
  function plovak(pid, text, ikona, hex) {
    const a = ent(pid) && ownerAnchor(pid); if (!a) return;
    hud.plovak(a[0], a[1], text, ikona, hex, pid, ent(pid).hex);
  }
  function banner(txt, hex) { if (hud.banner && (!hud.bq || hud.bq.length < 2)) { hud.banner(txt, hex); zvuk.pop(); } }
  function ent(pid) { return ents.get(pid); }
  // konec hry: fanfára zahraje jen jednou; při rozhodování (remíza) před ní krátký bubnový roll
  let konecT = 0;
  function konecZvuk(e) {
    const n = Date.now(); if (n - konecT < 5000) return; konecT = n;
    const vitez = () => { zvuk.soubor('jasot'); zvuk.jingle(hra.finale ? 'finale' : 'vitezstvi'); };
    if (e && e.rozhodl) { zvuk.jingle('rozhodnuti'); setTimeout(vitez, 1150); } else vitez();
  }
  function udalosti(t) {
    for (const e of hra.vyber()) {
      switch (e.t) {
        case 'start': hud.clearFloaters(); hud.limit = false; hud.konecText = ''; pl.reset(); ents.clear(); botPlan = null; hud.toast('Hra začíná!', 2); novyDekor(); zvuk.jingle('uroven'); break;
        case 'lobby': hud.clearFloaters(); pl.reset(); ents.clear(); novyDekor(); break;
        case 'znovu': if (net && net.posli) net.posli({ t: 'znovu', pid: e.pid, duvod: e.duvod }); zvuk.soubor('darek'); break;
        case 'uroven': hud.clearFloaters(); hud.limit = false; hud.konecText = ''; novyDekor(); zvuk.stranka(); break; // název úrovně ukazuje úvodní tabule
        case 'boti': try { localStorage.setItem('sisky_boti', e.on ? '1' : '0'); } catch (er) { /* bez úložiště */ } hud.toast(e.on ? 'Počítačoví soupeři zapnuti' : 'Počítačoví soupeři vypnuti', 2); zvuk.stranka(); break;
        case 'koruna': pl.poof(e.cx, e.cy, 8, 0.7); zvuk.prask(); break;
        case 'komin': pl.poof(e.x, e.y + 1, 10, 0.9); zvuk.soubor('darek'); break;
        case 'vitr': zvuk.soubor('vitr', 0.5, 1); break; // změnu ukáže záblesk karty větru
        case 'pal': { const en = ent(e.pid); if (en) en.shot = { an: 'vystrel', t0: t, dur: 0.45, dir: 1 }; zvuk.soubor('prak_vystrel'); setTimeout(() => { if (e.typ === 'e') zvuk.snehWhoosh(); else if (e.typ === 'f') zvuk.vlockaStopa(); else if (e.typ === 'l') zvuk.uhliPal(); else zvuk.soubor('svist', 0.4, 0.5); }, 160); break; }
        case 'vybuch': {
          pl.burst(e.x, e.y, e.r, e.krok === 'mound' || e.krok === 'splat', e.bomba); pl.efektVybuch(e);
          if (pl.vodaV(e.x, e.y + 0.3)) { zvuk.soubor('led_prask', 0.5, 0.2); for (let k = 0; k < 12; k++) pl.jisk.push({ x: e.x + (Math.random() - 0.5) * 3, y: pl.vodaL, vx: (Math.random() - 0.5) * 10, vy: 6 + Math.random() * 10, life: 0.8, g: 30, col: Math.random() < 0.5 ? '#9fd8f7' : '#ffffff', r: 0.3 }); }
          if (e.bomba) zvuk.soubor('bomba_vybuch');
          else if (e.typ === 'n') zvuk.soubor('rolnicka', 0.6, 0.12);
          else if (e.typ === 'j') zvuk.soubor('prskavka', 0.5, 0.1);
          else if (e.typ === 'i') { zvuk.soubor('led_tristi'); for (let k = 0; k < 8; k++) pl.jisk.push({ x: e.x + (Math.random() - 0.5) * 3, y: e.y + Math.random() * 2, vx: (Math.random() - 0.5) * 14, vy: 4 + Math.random() * 8, life: 0.6, g: 25, col: Math.random() < 0.5 ? '#bfeaff' : '#ffffff', r: 0.25 }); }
          else if (e.typ === 'u') zvuk.soubor(e.plop ? 'dopad_snih' : 'vybuch_snih');
          else if (e.typ === 'e') { zvuk.soubor('dopad_snih', 0.3, 0.1); zvuk.snehPouf(); }
          else if (e.typ === 'l') zvuk.uhliDopad();
          else if (e.typ === 'f') { zvuk.cinkot(); for (let k = 0; k < 10; k++) pl.jisk.push({ x: e.x + (Math.random() - 0.5) * 3, y: e.y + Math.random() * 2, vx: (Math.random() - 0.5) * 14, vy: 4 + Math.random() * 8, life: 0.7, g: 14, col: Math.random() < 0.5 ? '#fff6b0' : '#cfeaff', r: 0.25 }); }
          else zvuk.soubor(e.r >= 12 ? 'vybuch_snih' : 'dopad_snih', 0.6, 0.1);
          break;
        }
        case 'jiskraSkrz': pl.poof(e.x, e.y, 4, 0.4); for (let k = 0; k < 8; k++) pl.jisk.push({ x: e.x + (Math.random() - 0.5) * 2, y: e.y + (Math.random() - 0.5) * 2, vx: (Math.random() - 0.5) * 12, vy: (Math.random() - 0.5) * 12, life: 0.6, g: 6, col: Math.random() < 0.5 ? '#fff6b0' : '#cfeaff', r: 0.25 }); zvuk.vlockaSkrz(); break;
        case 'prasatkoJe': pl.prasatkoStart(); banner(e.text, '#e6b422'); zvuk.jingle('kouzlo'); setTimeout(() => zvuk.prasatkoOink(), 380); pl.poof(e.x, e.y, 8, 0.6); break;
        case 'prasatkoSkok': pl.prasatkoSkok(e.x0, e.x1); pl.poof(e.x0, e.y, 5, 0.4); pl.poof(e.x1, e.y, 5, 0.4); zvuk.prasatkoBoing(); break;
        case 'prasatkoPryc': pl.poof(e.x, e.y, 6, 0.5); zvuk.prasatkoPryc(); break;
        case 'prasatko': pl.prasatkoTrefa(e.x, e.y0); banner(e.text, '#e6b422'); zvuk.jingle('prasatko'); pl.poof(e.x, e.y, 12, 0.9); break;
        case 'uhli': { banner(e.text, '#3a3a44'); zvuk.soubor('cepice', 0.5, 0.1); break; }
        case 'zapalka': zvuk.soubor('bomba_tik', 0.6, 0.2); pl.poof(e.x, e.y + 1, 4, 0.3); break;
        case 'tuk': hud.floater(px(e.x), py(e.y + 3), e.typ === 'p' ? 'žbuch!' : e.typ === 'g' ? 'bum!' : e.typ === 'j' ? 'sypu!' : 'fíí!', true); zvuk.tik(); break;
        case 'dopad': if (e.typ === 'g') { zvuk.soubor('pernicek'); pl.poof(e.x, e.y + 0.5, 4, 0.3); } else if (e.typ === 'c') { zvuk.soubor('kapr'); pl.poof(e.x, e.y + 0.5, 6, 0.5); } else if (e.typ === 'u') { zvuk.soubor('dopad_snih'); pl.poof(e.x, e.y + 0.5, 6, 0.5); } break;
        case 'jiskry': pl.tycinka(e); zvuk.soubor('prskavka', 0.6, 0.3); break;
        case 'zmrazen': { const en = ent(e.pid); banner(((en && en.d && en.d.jmeno) || 'Hráč') + ' – zmrzlo! Kolo vynechává.', '#2f86dc'); zvuk.soubor('zmrznuti'); if (en) pl.poof(en.x, en.y + 4, 10, 0.7); break; }
        case 'rozmrz': { const en = ent(e.pid); zvuk.soubor('led_tristi'); if (en) { pl.poof(en.x, en.y + 4, 12, 0.9); plovak(e.pid, 'rozmrzlo!'); } break; }
        case 'ledOchrana': { const en = ent(e.pid); if (en) plovak(e.pid, 'led drží!'); zvuk.soubor('led_prask'); break; }
        case 'ledPlocha': pl.terDirty = true; pl.poof(e.x, e.y + 1, 8, 0.5); break;
        case 'kradez': {
          const en = ent(e.pid), sh = ent(e.kdo);
          if (e.ok) { banner(((en && en.d && en.d.jmeno) || 'Hráč') + ' – cukrová hůl sebrala čepici!', '#e0352b'); zvuk.soubor('cepice'); if (en && sh && e.dar) pl.kradezCepice(en.x, en.y + 8.6, sh.x, sh.y + 8.6, en.barva, en.hex); else if (en) pl.flyHat(en.x, en.y + 8.6, en.barva, en.hex, 1); }
          pl.poof(e.x, e.y, 5, 0.4); break;
        }
        case 'zapich': pl.poof(e.x, e.y + 0.5, 4, 0.3); break;
        case 'koulePad': { const en = ent(e.pid); if (en) plovak(e.pid, '', 'omracen'); break; }
        case 'kouleZasah': { const en = ent(e.pid); if (en && e.nese) banner(((en.d && en.d.jmeno) || 'Hráč') + ' – valící koule odnáší!', '#2f86dc'); break; }
        case 'eskalace': hud.banner(e.text, e.smrt ? '#e0352b' : '#ffc93c', { hold: e.smrt ? 3 : 2.6 }); zvuk.jingle(e.smrt ? 'smrt' : 'eskalace'); break;
        case 'bourka': hud.toast('Vánice! – vítr sílí, čepice padají i při minutí', 2.6, '#2f86dc'); zvuk.soubor('vitr', 0.4, 2); zvuk.vanice(); break;
        case 'mimo': hud.toast('Mimo!', 1.6); break;
        case 'odraz': zvuk.soubor('led_prask', 0.4, 0.15); pl.poof(e.x, e.y, 3, 0.4); break;
        case 'rozpad': pl.poof(e.x, e.y, 5, 0.5); zvuk.klobouk(); break;
        case 'hit': {
          const en = ent(e.pid);
          const jm = (en && en.d && en.d.jmeno) || 'Hráč', TX = { kapr: 'Kapr smetl čepici!', koule: 'Valící koule – čepice dole!', iskra: 'Jiskra – čepice dole!' };
          if (e.chranen) {
            if (en) { pl.poof(en.x, en.y + 8, 6, 0.4); for (let k = 0; k < 10; k++) pl.jisk.push({ x: en.x + (Math.random() - 0.5) * 3, y: en.y + 4 + Math.random() * 5, vx: (Math.random() - 0.5) * 8, vy: 3 + Math.random() * 6, life: 0.7, g: 4, col: '#ffd24a', r: 0.25 }); en.shot = { an: 'zasah', t0: t, dur: 0.5, dir: e.odX }; zvuk.soubor('led_prask', 0.5, 0.1); if (e.prvni) plovak(e.pid, 'chráněn do 3. kola'); }
            break;
          }
          if (e.zdroj !== 'hul') banner(e.zasyp ? jm + ' – zasypáno sněhem! Vypadává.' : (TX[e.zdroj] || 'Čepice dole!'), '#e0352b');
          if (en) {
            if (e.zdroj !== 'hul') for (let q = 0, n = Math.max(1, Math.min(3, e.dmg || 1)); q < n; q++) pl.flyHat(en.x + q * 0.8, en.y + 8.6 + q * 1.2, en.barva, en.hex, e.odX * (1 + q * 0.35));
            en.shot = { an: 'zasah', t0: t, dur: 0.9, dir: e.odX, zasyp: e.zasyp };
            if (e.zasyp) { pl.poof(en.x, en.y + 2, 10, 0.8); zvuk.soubor('au'); zvuk.zasyp(); zvuk.jingle('prohra'); } else { zvuk.soubor('cepice'); if ((e.dmg || 1) > 1) zvuk.dvojPop(); }
          }
          break;
        }
        case 'zasypan': { const en = ent(e.pid); if (en) pl.poof(en.x, en.y + 1, 6, 0.6); break; }
        case 'blokrozbit': pl.rozbitBlok(e.x, e.y, e.typ); if (e.typ === 'led') zvuk.soubor('led_tristi'); else zvuk.prask(); break;
        case 'blokdmg': pl.poof(e.x, e.y, 3, 0.3); zvuk.soubor('led_prask'); break;
        case 'blokpad': pl.poof(e.x, e.y + 0.5, 4, 0.3); zvuk.buch(); break;
        case 'blokzasyp': pl.poof(e.x, e.y, 4, 0.4); break;
        case 'trefa': {
          pl.trefa(e.x, e.y, e.y0, e.typ); zvuk.soubor(e.typ === 'zvonek' ? 'zvonek' : 'darek'); if (e.typ === 'darek') zvuk.jingle('darek'); else zvuk.cinkot();
          if (hud.banner) hud.banner(e.text, '#ffc93c'); else hud.toast(e.text, 3);
          break;
        }
        case 'jezisek': {
          const en = ent(e.pid), tt = t;
          zvuk.soubor('rolnicka', 0.5, 0.1);
          if (net && net.posli) net.posli({ t: 'jezisek', pid: e.pid, sisku: e.sisku, nazev: e.nazev });
          // let začne, až zmizí úvodní tabule úrovně (a půl vteřiny po ní); do té doby stojí i herní hodiny
          jezQ = { x: en ? en.x : e.x, y: en ? en.y : e.y, doba: 2.6, rychl: dtGame, onPop() { banner(e.text, '#ffd24a'); zvuk.soubor('darek', 0.5); zvuk.jingle('jezisek'); const en2 = ent(e.pid); if (en2) { en2.cheerUntil = clock() + 1.5; en2.cheerT0 = clock(); } } };
          break;
        }
        case 'tah': { if (ent(e.pid)) zvuk.natahu(); break; }
        case 'kolo': if (Math.abs(e.vitr) > 0.7) zvuk.soubor('vitr', 0.5, 1); break;
        case 'sanky': zvuk.sanky(); break;
        case 'dopadDaru': pl.poof(e.x, e.y + 1, 6, 0.5); break;
        case 'dar': {
          const en = ent(e.pid);
          banner('Dárek: ' + (SISKA_JMENO[e.typ] || e.typ) + '!', '#ffc93c');
          pl.poof(e.x, e.y + 2, 12, 0.7); zvuk.soubor('darek'); zvuk.jingle('darek');
          const nm = window.Sisky && window.Sisky.sisku ? window.Sisky.sisku(e.typ).jmeno : e.typ;
          plovak(e.pid, (en ? en.d.jmeno + ': ' : '') + nm, 'darek');
          break;
        }
        case 'darpryc': pl.poof(e.x, e.y + 1, 5, 0.4); break;
        case 'sber': { const en = ent(e.pid); if (en) { plovak(e.pid, '+1 šiška', 'sisku'); zvuk.join(); } break; }
        case 'smajl': { const en = ent(e.pid); if (en) { plovak(e.pid, '', 'smajl' + ((e.e | 0) % 6)); zvuk.smajl(); } break; }
        case 'preskoceno': { const en = ent(e.pid); const jm = en ? en.d.jmeno : 'Hráč'; hud.toast(e.duvod === 'zmrzly' ? jm + ' stojí v ledu – kolo vynechává' : e.duvod === 'odpojen' ? jm + ': telefon je odpojený – tah přeskočen' : jm + ': čas na tah vypršel', 3); break; }
        case 'odesel': pl.poof(e.x, e.y + 2, 8, 0.7); break;
        case 'konec': hud.clearFloaters(); konecZvuk(e); hud.limit = !!e.limit; hud.konecText = e.text || ''; break;
      }
    }
  }

  // kulisy stojící na sněhu: malé smrky, chalupa se stromkem – jen na rovných místech KONEČNÉHO terénu (viz dekor.js);
  // kde rovné místo není, se kulisa zahodí (nikdy se nedává špatně)
  function novyDekor() {
    const r = mulberry32((hra.opt.seed | 0) ^ 0xdec0), h = hra.h;
    pl.h = h; pl.h0 = hra.h0; pl.setProstredi(hra.uroven, hra.u, hra.pevny);
    if (hra.uroven === 5) { pl.setDekor(planDekor(h, hra.u || {}, hra.bloky ? hra.bloky.list : [], r, { jenSmrky: true, pocet: 9 })); return; } // Smrkový les: smrky na okrajích a rovných místech (kulisa)
    if ([4, 6, 7, 10].indexOf(hra.uroven) >= 0) { pl.setDekor([]); return; }
    pl.setDekor(planDekor(h, hra.u || {}, hra.bloky ? hra.bloky.list : [], r));
  }
  novyDekor();

  // ---- hlavní krok ----
  const dtGame = rychle ? 2.5 : 1;
  let frozen = false, lastTik = 0, jezQ = null;
  function step(dt) {
    const t = clock();
    // Ježíšek letí, až zmizí úvodní tabule/banner; do konce letu stojí herní hodiny
    if (jezQ && !pl.jez && !hud.blokuje && !hud.uvodDrzi) { const q = jezQ; jezQ = null; pl.jezisekStart(q); }
    if (!frozen && !hud.blokuje && !jezQ && !pl.jez) {
      let rest = dt * dtGame;
      while (rest > 0) {
        const h = Math.min(0.05, rest); rest -= h;
        botTick(h);
        hra.tick(h);
        udalosti(t);
      }
    }
    if (terVer !== hra.terVer) {
      terVer = hra.terVer; pl.h = hra.h; pl.h0 = hra.h0;
      if (t - terLast > 1 / 15 || hra.faze !== 'hra') { terLast = t; pl.terDirty = true; } else terVer = -1;
    }
    zvuk.hraj(hra.faze === 'lobby' ? 'lobby' : (hra.uroven || 1));
    if (hra.faze === 'lobby' && hra.uroven !== zvukPriprava) { zvukPriprava = hra.uroven; zvuk.priprav(hra.uroven || 1); }
    // v čekárně dopředu připrav obrázky, které by jinak poprvé četly pixely až ve hře (dárky, prasátko) – na TV to cuká
    if (hra.faze === 'lobby' && !predehrato && t > 4) predehrato = predehrejObrazky();
    { const sec = hra.pod === 'mir' && hra.naTahu ? Math.ceil(hra.tahCas) : 0; if (sec !== lastTik) { lastTik = sec; if (sec > 0 && sec <= 5) zvuk.soubor('tik', 0.5, 0.3); } }
    syncEnts(t);
    const nt = hra.naTahu && hra.pod === 'mir' ? ent(hra.naTahu) : null;
    const frame = { bloky: hra.bloky.list, cile: hra.cile.filter((c) => c.zije), prasatko: hra.prasatko && hra.prasatko.zije ? hra.prasatko : null, ents: [], cones: [], wind: hra.vitr, konec: hra.faze === 'konec', arrow: null, aim: null, ghost: null, gift: null, sleigh: null };
    const poses = [];
    for (const [, e] of ents) poses.push(poseOf(e, t));
    poses.sort((a, b) => (a.pid === hra.naTahu ? 1 : 0) - (b.pid === hra.naTahu ? 1 : 0));
    frame.ents = poses;
    if (nt && hra.faze === 'hra') {
      const s = hra.v[hra.naTahu];
      frame.arrow = nt.d.mirOn ? null : { x: nt.x, y: nt.y + 11.4 };
      if (s.minule) frame.ghost = { a: s.minule.a, p: s.minule.p, x0: s.x + Math.cos(s.minule.a) * SLING_X, y0: s.y + SLING_Y + Math.sin(s.minule.a) * 0.5 };
      if (nt.d.mirOn) frame.aim = { a: s.mir.a, p: Math.max(0.08, s.mir.p), x0: s.x + Math.cos(s.mir.a) * SLING_X, y0: s.y + SLING_Y + Math.sin(s.mir.a) * 0.5 };
    }
    for (const c of hra.kuzele) { if (c.mrtva) continue; frame.cones.push(c); if (c.stav === 'let') pl.stopa(c, dt); pl.efektSisky(c, dt); }
    const g = hra.gift; if (g) frame.gift = { x: g.x, y: g.y, pada: g.stav === 'pada' };
    const sk = hra.sanky; if (sk) frame.sleigh = { x: sk.x, y: sk.y + Math.sin(t * 7) * 0.8, dir: sk.dir };
    pl.stormTo = hra.faze === 'hra' && hra.kolo >= 8 ? 1 : 0;
    pl.update(dt, hra.vitr);
    // velké finále: ohňostroj a jiskry nad stromkem
    if (hra.faze === 'konec' && hra.finale) {
      fwT -= dt;
      if (fwT <= 0) {
        fwT = 0.28 + Math.random() * 0.4;
        const cx = 40 + Math.random() * 80, cy = 52 + Math.random() * 30, cols = [['#ffc93c', '#fff3b0'], ['#ff5a4d', '#ffd0c8'], ['#5fc8ff', '#ffffff'], ['#8fe36a', '#ffffff']][(Math.random() * 4) | 0];
        for (let k = 0; k < 28; k++) { const a = k / 28 * 6.2832 + Math.random() * 0.2, v = 14 + Math.random() * 10; pl.jisk.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.9 + Math.random() * 0.5, g: 14, col: cols[k % 2], r: 0.3 }); }
        zvuk.soubor('prskavka', 0.25, 0.1);
      }
    } else fwT = 0;
    api.frame = frame;
    pl.draw(frame);
    // HUD
    const hh = [];
    if (hra.faze === 'lobby') hra.lide.forEach((l) => hh.push({ portret: portretUrl(l.zvire, l.barva), pid: l.pid, jmeno: l.jmeno, hex: hexOf(l.barva), hat: hatUrl(l.barva), cepice: 3, zije: true, naTahu: false }));
    else for (const id of hra.poradiHracu) { const s = hra.v[id]; if (s && !s.odesel) hh.push({ portret: portretUrl(s.zvire, s.barva), pid: id, jmeno: s.jmeno, hex: hexOf(s.barva), hat: hatUrl(s.barva), cepice: s.cepice, zije: s.zije, naTahu: hra.naTahu === id, robot: s.robot, vyhry: s.vyhry || 0, trofeje: s.trofeje || 0, staty: { zasahy: s.stat.h, cepice: s.cepice, cile: s.stat.c, zdi: s.stat.b } }); }
    hud.update({
      uroven: hra.uroven, urovenJmeno: UROVNE[(hra.uroven || 1) - 1].jmeno, urovenPocet: UROVNE.length, boti: hra.boti,
      faze: hra.faze, finale: hra.finale, sampion: hra.sampion, kolo: hra.kolo, vitr: hra.vitr, naTahu: hra.faze === 'hra' ? (hra.naTahu || null) : null, zbyva: Math.max(0, Math.ceil(hra.tahCas)),
      hraci: hh, poradi: hra.poradi.filter((p) => hra.v[p] && !hra.v[p].odesel), vitez: hra.vitez,
      lide: hra.lide.map((l) => ({ portret: portretUrl(l.zvire, l.barva), pid: l.pid, jmeno: l.jmeno, hex: hexOf(l.barva), on: l.on })), lokalni: /^(localhost|127\.|\[::1\])/.test(location.hostname),
      jePripojeno: demo ? true : (net ? net.pripojeno : true), tv: tvOnline, dt,
    });
    hud.setQR(location.origin + '/' + (room !== 'doma' ? '?m=' + room : ''));
    jmenovky(poses);
    publish(false);
  }

  // jmenovky: rozvržení je v jmenovky.js (čistá funkce, testovaná v Node)
  let tagKont = 0;
  function jmenovky(poses) {
    const ents2 = poses.map((p) => { const e = ents.get(p.pid); return { pid: p.pid, x: e.x, y: e.y, zv: e.zv, jmeno: e.d.jmeno || '', robot: e.robot, dead: !e.d.zije, tah: hra.naTahu === p.pid && hra.pod === 'mir', hop: p.hop, sink: p.sink, tw: hud.tagW && hud.tagW[p.pid] }; });
    const prek = [], kk = pl.k, CV = { hvezda: 3.8, banka: 2.4, darek: 4.6, snehulak: 10.2, krmelec: 6.6, stromek: 9.6, zvonek: 3.2 };
    for (const c of hra.cile) if (c.zije) { const cx = px(c.x), w = 3.2 * 8 * kk; prek.push([cx - w, py(c.y + (CV[c.typ] || 4) + (c.dy || 0)) - 4, cx + w, py(c.y) + 4]); }
    if (hra.gift) { const cx = px(hra.gift.x), w = 3.2 * 8 * kk; prek.push([cx - w, py(hra.gift.y + 5), cx + w, py(hra.gift.y) + 4]); }
    const res = sestavJmenovky(ents2, pl.k, hra.faze, hra.vitez, pl.zr, prek);
    const tnow = clock();
    const out = res.tags.map((t) => {
      const e = ents.get(t.pid), sv = hra.v[t.pid];
      // zvíře je usazené, když se 0,35 s nehýbe (neběží, nejede, nepadá, není neseno) – jmenovka se teprve potom objeví
      const pohyb = e.walking || e.d.jede || e.d.nesen || (sv && hra.faze !== 'lobby' && Math.abs(sv.y - heightAt(hra.h, sv.x)) > 0.15) || e.lx === undefined || Math.abs(e.x - e.lx) > 0.01 || Math.abs(e.y - e.ly) > 0.03;
      e.lx = e.x; e.ly = e.y; if (pohyb) e.movT = tnow;
      return Object.assign(t, { hex: e.hex, hat: hatUrl(e.barva), cepice: e.d.cepice, usazen: tnow - (e.movT || 0) > 0.35 });
    });
    api.tagCheck = { tags: out.filter((t) => t.vis).map((t) => [t.x - t.w / 2, t.y - t.h - (t.pod ? 7 : 0), t.x + t.w / 2, t.y + (t.pod ? 0 : 7)]), zrect: res.zrect, hud: res.hud, kolize: kolizeJmenovek(res) };
    if (api.tagCheck.kolize.length && pl.zr && Object.keys(pl.zr).length) { const msg = 'jmenovka kolize: ' + api.tagCheck.kolize.join('; '); if (api.errors.length < 20 && api.errors.indexOf(msg) < 0) { api.errors.push(msg); console.warn(msg); } }
    if (hra.faze === 'lobby') out.forEach((t) => { t.vis = false; }); // v lobby jsou jména v mřížce hráčů vpravo
    hud.tags(out);
    // kontrola skutečných (DOM) obdélníků jmenovek proti skutečným obdélníkům nakreslených zvířat, 1× za ~0,75 s
    if (hra.faze === 'hra' && pl.zr && (++tagKont % 45) === 0) {
      const ur = ui.getBoundingClientRect(), sc = ur.width / 1280 || 1;
      for (const pid in hud.tagEls) {
        const el = hud.tagEls[pid]; if (el.style.display === 'none') continue;
        const r = el.getBoundingClientRect(), a = [(r.left - ur.left) / sc, (r.top - ur.top) / sc, (r.right - ur.left) / sc, (r.bottom - ur.top) / sc];
        for (const q in pl.zr) { const z = pl.zr[q]; if (a[0] < z[2] && a[2] > z[0] && a[1] < z[3] && a[3] > z[1]) { const msg = 'jmenovka ' + pid + ' překrývá zvíře ' + q + ' (DOM)'; if (api.errors.length < 20 && api.errors.indexOf(msg) < 0) { api.errors.push(msg); console.warn(msg); } } }
      }
    }
  }

  // ---- fps a automatická kvalita (jen dolů) ----
  const api = { hra, pl, spr, ents, fps: 0, q: pl.q, auto, step, ua, frames: 0, errors: [], ms: 0 };
  window.__hra = api;
  if ((demo && P.get('kontrola') !== '0') || P.get('kontrola') === '1') pripojKontrolu(api, ui);
  let fAcc = 0, fN = 0, loT = 0;
  function kvalita(dt) {
    fAcc += dt; fN++;
    if (fAcc >= 1) {
      api.fps = Math.round(fN / fAcc * 10) / 10; fAcc = 0; fN = 0; api.ms = Math.round(pl.msAvg * 100) / 100;
      if (api.auto && !document.hidden) {
        const order = ['nizka', 'stredni', 'vysoka'], i = order.indexOf(pl.q);
        if (api.fps < 40) loT++; else loT = 0;
        if (loT >= 3 && i > 0) { pl.setQuality(order[i - 1], stageW); api.q = pl.q; loT = 0; }
      }
    }
  }
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.1) dt = 0.1; if (dt <= 0) dt = 0.001;
    try { step(dt); api.frames++; } catch (e) { if (api.errors.length < 20) api.errors.push(String(e && e.stack ? e.stack : e)); console.error(e); }
    kvalita(dt);
  }
  requestAnimationFrame(frame);

  // ---- vstupy ----
  let lastSW = stageW;
  window.addEventListener('resize', () => { layout(); if (stageW !== lastSW) { lastSW = stageW; pl.setQuality(pl.q, stageW); } });
  function fullscreen() {
    const el = document.documentElement;
    const f = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen;
    if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } else if (f) f.call(el);
  }
  window.addEventListener('keydown', (ev) => {
    zvuk.odemkni();
    const k = ev.keyCode;
    if (k === 10009) { history.back(); return; }
    if (k === 13 || k === 32) {
      ev.preventDefault();
      if (hud.uvodDrzi) { hud.uvodPreskoc(); return; }
      if (hra.faze === 'lobby') { if (!hra.start()) hud.toast(hra.lide.length === 1 ? 'Bez počítačových soupeřů jsou potřeba aspoň 2 hráči' : 'Potřebuji aspoň 1 hráče', 2.6); }
      else if (hra.faze === 'konec') hra.znovu();
    } else if (k === 37 || k === 39) { if (hra.faze === 'lobby') hra.zmenUroven(k === 39 ? 1 : -1); }
    else if (k === 38 || k === 40) { if (hra.faze === 'lobby') hra.nastavBoty(!hra.boti); }
    else if (k === 70) fullscreen();
    else if (k === 77) { const m = zvuk.toggle(); hud.toast(m ? 'Zvuk vypnut' : 'Zvuk zapnut', 1.4); }
  });
  window.addEventListener('mousedown', () => zvuk.odemkni());
  window.addEventListener('touchstart', () => zvuk.odemkni());
  document.addEventListener('visibilitychange', () => { last = performance.now(); });

  // ---- pomocné funkce pro screenshoty ----
  api.ff = (sek) => { const n = Math.round(sek * 60); for (let i = 0; i < n; i++) step(1 / 60); };
  api.freeze = (on) => { frozen = on !== false; };
  api.fire = (a, p, typ) => { const pid = hra.naTahu; if (pid) hra.vstup(pid, { t: 'pal', a, p, s: typ || 's' }); };
  api.demoKrok = () => {
    if (hra.pod === 'mir' && hra.naTahu) { const plan = planShot(hra, hra.naTahu, botRnd, 1); hra.vstup(hra.naTahu, { t: 'pal', a: plan.a, p: plan.p, s: plan.s }); return plan; }
    return null;
  };
  api.setQ = (q) => { api.auto = false; pl.setQuality(q, stageW); api.q = pl.q; };
  api.net = net; api.hud = hud;
  api.stav = () => ({ faze: hra.faze, pod: hra.pod, kolo: hra.kolo, naTahu: hra.naTahu, vitr: hra.vitr, vitez: hra.vitez, cepice: hra.poradiHracu.map((p) => hra.v[p].cepice) });
  return api;
}
