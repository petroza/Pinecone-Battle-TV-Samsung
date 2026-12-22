// Analýza vyváženosti: tisíce headless her botů přes tv-src/pravidla.js (tv-src se NEUPRAVUJE).
// Použití:
//   node test/vyvazenost.mjs [--seeds 25] [--levels 1-10] [--players 2,4,6,8] [--variant base] [--json out.json] [--quick]
//   varianty (lokální kopie tv-src v %TEMP%, text-substituce + runtime hooky): viz VARIANTY níže; --variant a,b,c je spustí po sobě.
// Dětský/dospělý bot: planShot(..., chyba) – normál 1.4 (jako ve hře), dítě 3.5, dospělý 0.7.
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..', 'tv-src');
let TAH_S = 25;
{ const i = process.argv.indexOf('--tah'); if (i >= 0) process.env.VYV_TAH = process.argv[i + 1]; if (process.env.VYV_TAH) TAH_S = +process.env.VYV_TAH; }
const SKILL = { norm: 1.4, dite: 3.5, dosp: 0.7 };
// --chyba X: všichni boti s chybou míření X (člověk-casual ~3.0; hra sama dává botům 1.4)
{ const i = process.argv.indexOf('--chyba'); if (i >= 0) process.env.VYV_CHYBA = process.argv[i + 1]; if (process.env.VYV_CHYBA) SKILL.norm = +process.env.VYV_CHYBA; }

// ---------- varianty (ladicí hodnoty) ----------
// sub: [soubor, hledaný text, náhrada] – aplikuje se na LOKÁLNÍ kopii; hook: funkce(mod) po importu (monkey-patch)
export const VARIANTY = {
  base: {},
  ochrana3: { popis: 'žádná eliminace před 3. kolem (poslední čepice se v kole 1-2 neztratí)',
    hook: (m) => { const o = m.Hra.prototype.zasah; m.Hra.prototype.zasah = function (s, kdo, odX, z) { if (s && s.cepice === 1 && this.kolo < 3 && !(s.zmrzly)) { this.emit({ t: 'ledOchrana', pid: s.pid, x: s.x, y: s.y }); return false; } return o.call(this, s, kdo, odX, z); }; } },
  hul2: { popis: 'cukrová hůl krade jen když oběť má >= 2 čepice',
    hook: (m) => { const o = m.Hra.prototype.kradez; m.Hra.prototype.kradez = function (e) { const s = this.v[e.pid]; if (s && s.cepice < 2) return; return o.call(this, e); }; } },
  vitr: { popis: 'bouře od kola 8 slabší: násobič max 2.2 -> 1.5, +0.3 -> +0.15', sub: [['pravidla.js', 'Math.min(2.2, 1 + 0.3 * (this.kolo - BOURKA_OD + 1))', 'Math.min(1.5, 1 + 0.15 * (this.kolo - BOURKA_OD + 1))']] },
  kol10: { popis: 'MAX_KOL 12 -> 10', sub: [['pravidla.js', 'MAX_KOL = 12', 'MAX_KOL = 10']] },
  bourka6: { popis: 'bouře od kola 6 (místo 8) + MAX_KOL 10', sub: [['pravidla.js', 'BOURKA_OD = 8', 'BOURKA_OD = 6'], ['pravidla.js', 'MAX_KOL = 12', 'MAX_KOL = 10']] },
  bomba: { popis: 'bomba hatR 15 -> 11, r 16 -> 13', sub: [['fyzika.js', "x: { r: 16, krok: 'crater', bomba: true, hatR: 15 }", "x: { r: 13, krok: 'crater', bomba: true, hatR: 11 }"]] },
  koule: { popis: 'sněhová koule: růst 0.16 -> 0.10, max r 6 -> 4.5', sub: [['fyzika.js', 'KOULE = { r0: 1.2, rMax: 6, rust: 0.16', 'KOULE = { r0: 1.2, rMax: 4.5, rust: 0.10']] },
  sebe: { popis: 'střelec je imunní vůči střepům Rozpadavé (typ q)', sub: [['pravidla.js', 'if (this.shotHits[id]) continue;\n      let hit', 'if (this.shotHits[id] || (id === e.pid && e.typ === \'q\')) continue;\n      let hit']] },
  hulR: { popis: 'cukrová hůl: poloměr zásahu x1.6 (BODY_R 2.4 -> 3.8 jen pro h)', sub: [['fyzika.js', 'if (dx * dx + dy * dy < BODY_R * BODY_R) {\n        ev.push(...boom(c, ctx, v.pid));', 'const RR = c.typ === \'h\' ? BODY_R * 1.6 : BODY_R;\n      if (dx * dx + dy * dy < RR * RR) {\n        ev.push(...boom(c, ctx, v.pid));']] },
  kastan: { popis: 'kaštan: kráter r 5 -> 6.5', sub: [['fyzika.js', "k: { r: 5, krok: 'crater' },", "k: { r: 6.5, krok: 'crater' },"]] },
  bourka9: { popis: 'bouře od kola 6, minutí do 9 u (místo 6 u) sundá čepici, MAX_KOL 10', sub: [['pravidla.js', 'BOURKA_OD = 8', 'BOURKA_OD = 6'], ['pravidla.js', 'MAX_KOL = 12', 'MAX_KOL = 10'], ['pravidla.js', "e.krok === 'crater' && !e.hatR && d < 6) hit = true", "e.krok === 'crater' && !e.hatR && d < 9) hit = true"]] },
  cep2: { popis: 'od 6 hráčů se startuje se 2 čepicemi', sub: [['pravidla.js', 'cepice: 3, sisky: sis', 'cepice: n >= 6 ? 2 : 3, sisky: sis']] },
  zdi: { popis: 'všechny úrovně max 3 bloky vysoké zdi (strop 3)', sub: [['pravidla.js', 'const strop = uroven <= 3 ? 3 : uroven === 8 ? 6 : uroven === 6 ? 5 : 4;', 'const strop = 3;']] },
};
// --- eskalace pozdní hry (BAL v pravidla.js) ---
const B = (popis, bal) => ({ popis, bal });
Object.assign(VARIANTY, {
  puvodni: B('stav před úpravou 21. 12. večer (bez eskalace)', { dvojOd: 99, dosahOd: 99 }),
  s1: B('d4 + dosah od 3, krok 1.5, max 6', { dvojOd: 4, dosahOd: 3, dosahKrok: 1.5, dosahMax: 6 }),
  s2: B('d5 + dosah od 2, krok 1.5, max 6', { dvojOd: 5, dosahOd: 2, dosahKrok: 1.5, dosahMax: 6 }),
  s3: B('d4 + dosah od 2, krok 2, max 8', { dvojOd: 4, dosahOd: 2, dosahKrok: 2, dosahMax: 8 }),
  s4: B('d5 + dosah od 3, krok 2, max 6', { dvojOd: 5, dosahOd: 3, dosahKrok: 2, dosahMax: 6 }),
  n7: B('base + náhlá smrt od 7', { smrtOd: 7 }),
  n8: B('base + náhlá smrt od 8', { smrtOd: 8 }),
  n9: B('base + náhlá smrt od 9', { smrtOd: 9 }),
  d6: B('2 čepice za zásah od kola 6', { dvojOd: 6 }),
  d5: B('2 čepice za zásah od kola 5', { dvojOd: 5 }),
  r3: B('dosah od 3 (+1/kolo max 4)', { dosahOd: 3 }),
  d5r3: B('d5 + dosah od 3 (+1/kolo, max 4)', { dvojOd: 5, dosahOd: 3 }),
  d5r3m: B('d5 + dosah od 3 max 5 krok 1.5', { dvojOd: 5, dosahOd: 3, dosahKrok: 1.5, dosahMax: 5 }),
  d4r3: B('d4 + dosah od 3', { dvojOd: 4, dosahOd: 3 }),
  d5r3c2: B('d5r3 + 2 hráči 2 čepice', { dvojOd: 5, dosahOd: 3, cep: { 2: 2, 3: 3, 4: 3, 5: 3, 6: 2, 7: 2, 8: 2 } }),
  d6r3c2: B('d6r3 + 2 hráči 2 čepice', { dvojOd: 6, dosahOd: 3, cep: { 2: 2, 3: 3, 4: 3, 5: 3, 6: 2, 7: 2, 8: 2 } }),
});
VARIANTY.kombo = { popis: 'ochrana3 + kol10 + sebe + hulR + kastan', hook: VARIANTY.ochrana3.hook, sub: [...VARIANTY.kol10.sub, ...VARIANTY.sebe.sub, ...VARIANTY.hulR.sub, ...VARIANTY.kastan.sub] };
VARIANTY.cep2o = { popis: 'cep2 + ochrana3', hook: VARIANTY.ochrana3.hook, sub: VARIANTY.cep2.sub };
// vlastní varianty z příkazové řádky: --variant "x=hatR..." se neřeší; přidávejte do VARIANTY.

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? (argv[i + 1] === undefined || argv[i + 1].startsWith('--') ? true : argv[i + 1]) : d; };

function priprav(variant, jenAdresar) {
  const v = VARIANTY[variant];
  if (!v) throw new Error('neznámá varianta ' + variant);
  let dir = SRC;
  if (v.sub) {
    dir = path.join(os.tmpdir(), 'vyvaz-' + variant, 'tv-src');
    if (jenAdresar) return dir;
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(SRC)) if (f.endsWith('.js')) fs.copyFileSync(path.join(SRC, f), path.join(dir, f));
    for (const [f, from, to] of v.sub) {
      const p = path.join(dir, f); const t = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
      if (!t.includes(from)) throw new Error(`varianta ${variant}: v ${f} nenalezeno: ${from}`);
      fs.writeFileSync(p, t.split(from).join(to));
    }
  }
  return dir;
}
async function nactiModuly(variant) {
  const v = VARIANTY[variant];
  const dir = priprav(variant, true);
  const prav = await import(pathToFileURL(path.join(dir, 'pravidla.js')).href);
  const fyz = await import(pathToFileURL(path.join(dir, 'fyzika.js')).href);
  if (v.hook) v.hook(prav);
  if (v.bal) Object.assign(prav.BAL, v.bal);
  return { prav, fyz };
}

// ---------- jedna hra ----------
function odehraj(M, L, n, seed, mix) {
  const { Hra, planShot } = M.prav, { mulberry32 } = M.fyz;
  const rec = { L, n, seed, mix, exc: null };
  try {
    const g = new Hra({ seed, rychle: false, uroven: L });
    const skill = [];
    g.nastavLide(Array.from({ length: n }, (_, i) => { skill.push(mix ? (i === 0 ? 'dite' : i === 1 ? 'dosp' : 'norm') : 'norm'); return { pid: 'p' + i, jmeno: 'H' + i, barva: i, on: true, zvire: i }; }));
    const rnd = mulberry32(seed * 7 + 13);
    g.start();
    const spots = g.poradiHracu.map((id) => ({ id, x: g.v[id].x, y: g.v[id].y }));
    const byY = spots.slice().sort((a, b) => b.y - a.y).map((s) => s.id), byX = spots.slice().sort((a, b) => a.x - b.x).map((s) => s.id);
    const rankY = (id) => byY.indexOf(id) / Math.max(1, n - 1), rankX = (id) => byX.indexOf(id) / Math.max(1, n - 1); // 0 = nejvyšší / nejlevější
    const uz = {}, pouz = {}, hats = {}, froz = { n: 0 }; let selfHits = 0, tahu = 0, extra = 0, shots = 0, nic = 0, hitsTot = 0, elim12 = 0, trefyCil = 0, tapy = 0;
    const env = {}; const hitsPerRound = {};
    let konecLimit = false, cur = null, shotHats = 0, shotTyp = null, tap = null, tapT = 0, flight = 0, cas = 0, ord = null, fired = false;
    const zavriVystrel = () => { if (shotTyp) { if (shotHats === 0) nic++; } shotTyp = null; };
    const procEv = () => {
      for (const e of g.vyber()) {
        if (e.t === 'konec') konecLimit = !!e.limit;
        if (e.t === 'sber') uz[e.typ] = (uz[e.typ] || 0) + 1;
        else if (e.t === 'dar') uz[e.typ] = (uz[e.typ] || 0) + 1;
        else if (e.t === 'trefa') { trefyCil++; if (e.sisku) uz[e.sisku] = (uz[e.sisku] || 0) + 1; }
        else if (e.t === 'znovu') extra++;
        else if (e.t === 'zmrazen') { froz.n++; }
        else if (e.t === 'pal') { shots++; zavriVystrel(); shotTyp = e.typ; shotHats = 0; pouz[e.typ] = (pouz[e.typ] || 0) + 1; cur = e.pid; }
        else if (e.t === 'hit') {
          hitsTot++; hitsPerRound[g.kolo] = (hitsPerRound[g.kolo] || 0) + 1;
          if (e.zasyp && g.kolo <= 2) elim12++;
          if (e.kdo && e.kdo !== e.pid) { shotHats++; const w = shotTyp || '?'; hats[w] = (hats[w] || 0) + 1; }
          else if (e.kdo && e.kdo === e.pid) { selfHits++; const w = shotTyp || '?'; hats['self:' + w] = (hats['self:' + w] || 0) + 1; }
          else env[e.zdroj] = (env[e.zdroj] || 0) + 1;
        }
      }
    };
    while (g.faze === 'hra' && cas < 2500) {
      g.tick(1 / 30); cas += 1 / 30;
      if (!ord && g.kolo >= 1) ord = g.poradi.slice();
      if (g.pod !== 'mir') flight += 1 / 30;
      procEv();
      if (g.pod === 'mir' && g.naTahu) {
        const pid = g.naTahu, s = g.v[pid];
        if (s.sber && rnd() < 0.8) g.vstup(pid, { t: 'sber' });
        const pl = planShot(g, pid, rnd, SKILL[skill[+pid.slice(1)]]);
        tahu++;
        g.vstup(pid, { t: 'pal', a: pl.a, p: pl.p, s: pl.s });
        tap = pl.tap || null; tapT = 0;
        procEv();
      } else if (g.pod === 'let' && tap) {
        tapT += 1 / 30;
        const c = g.kuzele[0];
        let go = false;
        if (tap.typ === 'p') go = c && (tap.dir > 0 ? c.x >= tap.tx : c.x <= tap.tx);
        else go = tapT >= (tap.after || 0.3);
        if (go) { g.vstup(g.naTahu, { t: 'tuk' }); tap = null; tapy++; }
      }
      if (g.pod !== 'let') tap = null;
    }
    function tapy_() {}
    zavriVystrel();
    if (g.faze === 'hra') throw new Error('hra nedoběhla do 2500 s (kolo ' + g.kolo + ', pod ' + g.pod + ')');
    rec.rounds = g.kolo; rec.capped = konecLimit; rec.tie = konecLimit && !!g.vitez; rec.limit = rec.capped;
    rec.turns = tahu; rec.flight = flight; rec.dur = flight + tahu * TAH_S;
    rec.vitez = g.vitez; rec.remiza = !g.vitez;
    if (g.vitez) {
      const i = +g.vitez.slice(1);
      rec.vSkill = skill[i]; rec.vRankY = rankY(g.vitez); rec.vRankX = rankX(g.vitez); rec.vOrd = ord ? ord.indexOf(g.vitez) / Math.max(1, n - 1) : null; rec.vIdx = i;
    }
    rec.hats = hats; rec.uz = uz; rec.pouz = pouz; rec.env = env; rec.extra = extra; rec.shots = shots; rec.nic = nic; rec.hitsTot = hitsTot; rec.elim12 = elim12; rec.zmraz = froz.n; rec.trefyCil = trefyCil;
    rec.hpr = hitsPerRound; rec.skill = skill; rec.hatsLeftAvg = g.poradiHracu.reduce((a, id) => a + g.v[id].cepice, 0) / n;
  } catch (e) { rec.exc = (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e)); }
  return rec;
}
let tapy = 0;

// ---------- worker / hlavní proces ----------
async function worker(job) {
  const M = await nactiModuly(job.variant);
  const out = [];
  for (const seed of job.seeds) out.push(odehraj(M, job.L, job.n, seed, job.mix));
  process.stdout.write(JSON.stringify(out));
}

function rozsah(s) { return String(s).split(',').flatMap((p) => { const m = p.match(/^(\d+)-(\d+)$/); return m ? Array.from({ length: m[2] - m[1] + 1 }, (_, i) => +m[1] + i) : [+p]; }); }
const med = (a) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const pct = (a, q) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);

function spust(job) {
  return new Promise((res, rej) => {
    const p = spawn(process.execPath, [fileURLToPath(import.meta.url), '--worker', JSON.stringify(job)], { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    let o = '', er = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (er += d));
    p.on('close', (c) => { try { res(JSON.parse(o)); } catch (e) { rej(new Error('worker ' + JSON.stringify(job).slice(0, 80) + ' kód ' + c + ' ' + er.slice(0, 300))); } });
  });
}

async function behy(variant, levels, players, nSeeds, mixSeeds) {
  const jobs = [];
  for (const L of levels) for (const n of players) {
    const chunk = 5;
    for (let s0 = 0; s0 < nSeeds; s0 += chunk) jobs.push({ variant, L, n, mix: false, seeds: Array.from({ length: Math.min(chunk, nSeeds - s0) }, (_, i) => 1000 * L + 100 * n + s0 + i + 1) });
  }
  for (const L of levels) for (const n of [4, 6, 8]) for (let s0 = 0; s0 < mixSeeds; s0 += 5) jobs.push({ variant, L, n, mix: true, seeds: Array.from({ length: Math.min(5, mixSeeds - s0) }, (_, i) => 50000 + 1000 * L + 100 * n + s0 + i + 1) });
  const all = []; let idx = 0, done = 0; const par = Math.max(1, os.cpus().length - 2);
  await Promise.all(Array.from({ length: par }, async () => { while (idx < jobs.length) { const j = jobs[idx++]; try { all.push(...await spust(j)); } catch (e) { all.push({ L: j.L, n: j.n, mix: j.mix, seed: j.seeds[0], exc: 'WORKER: ' + e.message }); } if (++done % 20 === 0) process.stderr.write(`\r${variant}: ${done}/${jobs.length}`); } }));
  process.stderr.write('\n');
  return all;
}

function souhrn(recs) {
  const ok = recs.filter((r) => !r.exc && !r.mix);
  const mx = recs.filter((r) => !r.exc && r.mix);
  const S = { exc: recs.filter((r) => r.exc), levels: {}, global: {} };
  const PLAYERS = [...new Set(recs.map((r) => r.n))].sort((a, b) => a - b);
  const levels = [...new Set(recs.map((r) => r.L))].sort((a, b) => a - b);
  const agg = (rs) => {
    if (!rs.length) return null;
    const o = { games: rs.length };
    const rd = rs.map((r) => r.rounds), du = rs.map((r) => r.dur / 60);
    o.rMed = med(rd); o.rP90 = pct(rd, 0.9); o.cap = rs.filter((r) => r.capped).length / rs.length; o.durMed = med(du); o.durP90 = pct(du, 0.9);
    o.remiza = rs.filter((r) => r.remiza).length / rs.length; o.tie = rs.filter((r) => r.tie).length / rs.length; o.single = 1 - o.cap;
    const sumShots = rs.reduce((a, r) => a + r.shots, 0);
    o.hatsRound = rs.reduce((a, r) => a + r.hitsTot, 0) / rs.reduce((a, r) => a + r.rounds, 0);
    o.nic = rs.reduce((a, r) => a + r.nic, 0) / sumShots;
    o.elim12 = rs.filter((r) => r.elim12 > 0).length / rs.length; o.elim12n = rs.reduce((a, r) => a + r.elim12, 0) / rs.length;
    o.extra = rs.reduce((a, r) => a + r.extra, 0) / rs.length;
    o.cile = rs.reduce((a, r) => a + r.trefyCil, 0) / rs.length;
    const w = rs.filter((r) => r.vitez);
    o.winFirst = w.filter((r) => r.vOrd === 0).length / w.length; o.winFirstExp = avg(w.map((r) => 1 / r.n));
    o.winTopY = w.filter((r) => r.vRankY === 0).length / w.length; o.winTopYexp = o.winFirstExp;
    o.winBotY = w.filter((r) => r.vRankY === 1).length / w.length;
    o.winLeftX = w.filter((r) => r.vRankX === 0).length / w.length;
    // výška: průměrný rank vítěze (0 nejvyšší .. 1 nejnižší), očekávání 0.5
    o.rankY = avg(w.map((r) => r.vRankY)); o.rankX = avg(w.map((r) => r.vRankX)); o.ordAvg = avg(w.filter((r) => r.vOrd !== null).map((r) => r.vOrd));
    return o;
  };
  for (const L of levels) {
    S.levels[L] = {};
    for (const n of PLAYERS) S.levels[L][n] = agg(ok.filter((r) => r.L === L && r.n === n));
    S.levels[L].all = agg(ok.filter((r) => r.L === L));
  }
  S.global.all = agg(ok); S.global.byN = {}; for (const n of PLAYERS) S.global.byN[n] = agg(ok.filter((r) => r.n === n));
  // zbraně
  const W = {};
  for (const r of ok) { for (const k in r.uz) (W[k] = W[k] || { uz: 0, pouz: 0, hats: 0, self: 0, games: 0 }).uz += r.uz[k]; for (const k in r.pouz) (W[k] = W[k] || { uz: 0, pouz: 0, hats: 0, self: 0, games: 0 }).pouz += r.pouz[k]; for (const k in r.hats) { const kk = k.replace('self:', ''); const o = (W[kk] = W[kk] || { uz: 0, pouz: 0, hats: 0, self: 0, games: 0 }); if (k.startsWith('self:')) o.self += r.hats[k]; else o.hats += r.hats[k]; } }
  S.zbrane = W;
  const env = {}; for (const r of ok) for (const k in r.env) env[k] = (env[k] || 0) + r.env[k]; S.env = env;
  S.zmraz = ok.reduce((a, r) => a + r.zmraz, 0) / ok.length;
  // mix
  const mw = mx.filter((r) => r.vitez), ms = {};
  for (const r of mx) { const k = r.vitez ? r.vSkill : 'remiza'; ms[k] = (ms[k] || 0) + 1; }
  S.mix = { games: mx.length, vitez: ms, diteExp: avg(mx.map((r) => 1 / r.n)), byL: {} };
  for (const L of levels) { const q = mx.filter((r) => r.L === L); S.mix.byL[L] = { games: q.length, dite: q.filter((r) => r.vSkill === 'dite').length, dosp: q.filter((r) => r.vSkill === 'dosp').length }; }
  // dítě: úmrtí v kole 1-2 (nemáme per-hráč; použijeme výhry)
  S.mix.diteByN = {}; for (const n of [4, 6, 8]) { const q = mx.filter((r) => r.n === n); S.mix.diteByN[n] = { games: q.length, dite: q.filter((r) => r.vSkill === 'dite').length, dosp: q.filter((r) => r.vSkill === 'dosp').length, norm: q.filter((r) => r.vSkill === 'norm').length }; }
  return S;
}

if (arg('worker')) {
  await worker(JSON.parse(arg('worker')));
} else {
  const levels = rozsah(arg('levels', '1-10')), players = rozsah(arg('players', '2,4,6,8'));
  const quick = arg('quick', false);
  const nSeeds = +arg('seeds', quick ? 5 : 25), mixSeeds = +arg('mix', quick ? 5 : 15);
  const variants = String(arg('variant', 'base')).split(',');
  const outAll = {};
  for (const v of variants) {
    const t0 = Date.now(); priprav(v, false);
    const recs = await behy(v, levels, players, nSeeds, mixSeeds);
    const S = souhrn(recs); S.variant = v; S.sec = (Date.now() - t0) / 1000;
    outAll[v] = S;
    console.log(`\n== ${v}: ${recs.length} her, ${S.sec.toFixed(0)} s, výjimek ${S.exc.length}`);
    const f = (x, d = 1) => (x === undefined || x === null || isNaN(x) ? '-' : x.toFixed(d));
    for (const L of Object.keys(S.levels)) { const a = S.levels[L].all; if (a) console.log(`L${L}: kol med ${a.rMed} p90 ${a.rP90} cap ${f(a.cap * 100, 0)}% | ${f(a.durMed)} min (p90 ${f(a.durP90)}) | čep/kolo ${f(a.hatsRound, 2)} | mimo ${f(a.nic * 100, 0)}% | elim1-2 ${f(a.elim12 * 100, 0)}% | prvni ${f(a.winFirst * 100, 0)}% (oček ${f(a.winFirstExp * 100, 0)}) | rankY ${f(a.rankY, 2)}`); }
    console.log('TAB hráčů | her | jediný vítěz před limitem | tiebreak | remíza | kol med/p90 | min med/p90 | 1. v pořadí (oček.)');
    for (const n of Object.keys(S.global.byN)) { const a = S.global.byN[n]; console.log(`TAB n=${n} | ${a.games} | ${f(a.single * 100)}% | ${f(a.tie * 100)}% | ${f(a.remiza * 100)}% | ${a.rMed}/${a.rP90} | ${f(a.durMed)}/${f(a.durP90)} | ${f(a.winFirst * 100, 0)}% (${f(a.winFirstExp * 100, 0)}%)`); }
    { const a = S.global.all; console.log(`TAB vše | ${a.games} | ${f(a.single * 100)}% | ${f(a.tie * 100)}% | ${f(a.remiza * 100)}% | ${a.rMed}/${a.rP90} | ${f(a.durMed)}/${f(a.durP90)}`); }
    for (const e of S.exc.slice(0, 20)) console.log('VÝJIMKA', `L${e.L} n${e.n} seed ${e.seed}${e.mix ? ' mix' : ''}: ${e.exc}`);
    if (arg('json')) fs.writeFileSync(String(arg('json')).replace(/(\.json)?$/, `-${v}.json`), JSON.stringify({ S, recs }, null, 0));
  }
  if (arg('json')) fs.writeFileSync(String(arg('json')), JSON.stringify(Object.fromEntries(Object.entries(outAll).map(([k, v]) => [k, v])), null, 1));
}
