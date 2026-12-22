// Šišková bitva – generátory úrovní (čistá logika). Zobecnění genTerrain: 10 prostředí, pevné dno, zdi, cíle, objekty.
// ============================== PŘEHLED (pravidla generátoru) ==============================
// genUroven(cislo, pocetHracu, rnd) -> { h, pevny, mista, led, objekty, zdi, cile, slotyDekor, hrb, vady, ... }
// * Terén se přizpůsobuje počtu hráčů: 2–3 hráči = málo velkých tvarů a stanoviště co nejdál od sebe, 4–5 střední, 6–8 hustší užší terasy
//   (u 7–8 hráčů úr. 2 nižší hora, úr. 3 a 4 „schody“ k údolí/rybníku, úr. 6 věž pro každého). Vše deterministické podle semínka.
// * Plošina pod každým zvířetem je přesně rovná (≤ 0,4 u v ±3,5 u, při 6–8 hráčích ±3,0 u; úr. 10 ≤ 0,55).
// * Sousedé (< 22 u) mají překážku ≥ 1,5 u nad střeleckou linií, ≥ 3 u nad přímkou středů těl a ≥ 6,5 u nad chodidly nižšího.
// * Každý kopec je oblá KUPA: plochý vrchol, KRUHOVÁ kopule o poloměru R (16 … 6 u) a pak rovný bok (≤ 62°). Generátor bere
//   nejoblejší kupu, která se vejde (radši nižší přídavek výšky než užší vrchol); jen když se mezi sousedy (husté osazení) oblá kupa
//   s potřebnou výškou nevejde, smí být užší (R 5 a 4,2 u – půdorys jako dřívější parabola). Nakonec se terén „otevře“ (eroze +
//   dilatace kupou R = 6 u, v úsecích užších kup a u hran plošin stanovišť R = 4,2 u), takže žádný vrchol není ostřejší (mimo
//   plošiny, police a led). Vrcholy hor nad 40 u daleko od stanovišť dostanou kopuli R = 8 u. Když se kupa nevejde: užší plošina
//   ±3,0 u, nižší kupa, zeď na polici. Výjimky: úr. 6 při 8 hráčích (skalní věže) a úr. 10 (schodovitý stromek, malé návěje).
// * 2–3 hráči: méně, ale VĚTŠÍ tvary – každé zvíře na vlastním kopci, mezi nimi skutečné údolí s rovným dnem nebo velká kupa.
// * Nic se nekreslí nad ~84 u: terén ≤ 76, zdi ≤ 82, horní hrana cíle ≤ 83 (podle výšky typu cíle).
// * Zdi/led/bloky stojí jen na rovné polici (rozpětí terénu ≤ 0,4 u přes šířku + 1 u po stranách, plynulá ramena), podpora bloků ≥ 60 %.
// * u.hrb = { n, st:[do 55°, do 63°, do 71°, nad], selhalo } – statistika kopečků; HRB_STAT je součet přes všechna generování.
// * u.slotyDekor = [{ typ, x0, x1, x (střed), w (šířka), y (výška terénu) }] – ploché sloty pro dekorace:
//     typ 'rovina'  : ≥ 5 u široký, rozpětí ≤ 0,5 u, ne na vrcholu, ne na plošině hráče (±3,6 u), ne v rybníku/pod zdí/smrkem/domkem;
//     typ 'chalupa' : (úr. 7) plošina pod domkem, šířka = půdorys domku (16 u), y = výška střechy terénu;
//     typ 'sneznik' : (úr. 4) rovná polička na břehu u ledu, ≥ 6 u (sněhulák stojí 3,6 u od okraje ledu; dárek na druhém břehu).
//   Při hustém osazení (6–8 hráčů) rovných míst mimo plošiny skoro není – dekor pak využívá jen sloty typu chalupa/sneznik.
// * Cíle na zemi stojí na rovině (±2 u ≤ 1,2 u), ≥ 8 u od stanovišť, ≥ 4 u od zdí a smrků, ne na vrcholu skalní věže. Místo se
//   ověří nanečisto stejným usazením jako ve hře (usadCil + police); stromek bez místa (husté osazení) nahradí jiný cíl úrovně.
// =============================================================================================
import { rozptylTer, jeVrchol, usadCil, vyrovnaPolice, chraneneUseky } from './dekor.js';
import { W, N, DX, MIN_Y, MAX_SLOPE, G, SLING_X, SLING_Y, BODY_R, BODY_CY, genTerrain, heightAt, relax } from './fyzika.js';

export const UROVNE = [
  { id: 'paseka', jmeno: 'Paseka', vitr: 0.25, nebe: 'den', zdi: [1, 2], cile: 1, zvlast: null },
  { id: 'velka-hora', jmeno: 'Velká hora', vitr: 0.3, nebe: 'den', zdi: [3, 4], cile: 2, zvlast: null },
  { id: 'dva-vrcholy', jmeno: 'Dva vrcholy', vitr: 0.3, nebe: 'den', zdi: [3, 4], cile: 2, zvlast: 'udoli' },
  { id: 'rybnik', jmeno: 'Zamrzlý rybník', vitr: 0.5, nebe: 'den', zdi: [3, 5], cile: 2, zvlast: 'led' },
  { id: 'smrky', jmeno: 'Smrkový les', vitr: 0.5, nebe: 'den', zdi: [3, 4], cile: 3, zvlast: 'smrky' },
  { id: 'veze', jmeno: 'Skalní věže', vitr: 0.55, nebe: 'den', zdi: [3, 4], cile: 3, zvlast: 'sloupy' },
  { id: 'chalupa', jmeno: 'Údolí s chalupou', vitr: 0.5, nebe: 'vecer', zdi: [3, 4], cile: 2, zvlast: 'chalupa' },
  { id: 'pevnost', jmeno: 'Sněhová pevnost', vitr: 0.6, nebe: 'den', zdi: [6, 8], cile: 3, zvlast: 'ledove-veze' },
  { id: 'hreben', jmeno: 'Půlnoční hřeben', vitr: 1.0, nebe: 'noc', zdi: [3, 5], cile: 3, zvlast: 'silny-vitr' },
  { id: 'stromek', jmeno: 'Vánoční stromeček', vitr: 0.6, nebe: 'noc', zdi: [1, 2], cile: 7, zvlast: 'obri-strom' },
];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (t) => t * t * (3 - 2 * t);
const rr = (r, a, b) => a + r() * (b - a);

// ---- profily ----
function profil(pts, lin) {
  const h = new Float32Array(N);
  let k = 0;
  for (let i = 0; i < N; i++) {
    const x = i * DX;
    while (k < pts.length - 2 && pts[k + 1][0] <= x) k++;
    const a = pts[k], b = pts[k + 1];
    const t = clamp((x - a[0]) / Math.max(1e-6, b[0] - a[0]), 0, 1);
    h[i] = a[1] + (b[1] - a[1]) * (lin === 'e' ? kease(t) : lin ? t : sm(t));
  }
  return h;
}

// střídavé kopce a doliny: řídicí body [x, y]
function kopce(r, lo, hi, k0, k1, md) {
  const p = []; let x = 0, up = r() < 0.5, y = lo + (hi - lo) * r();
  p.push([0, y]);
  while (x < W + 1) {
    x += k0 + r() * (k1 - k0);
    up = !up;
    if (up && y + md > hi) up = false;
    if (!up && y - md < lo) up = true;
    y = up ? y + md + r() * Math.max(0, hi - y - md) : lo + r() * Math.max(0, y - md - lo);
    p.push([x, y]);
  }
  return p;
}

function sumek(h, r, amp) {
  const f1 = r() * 6.28, f2 = r() * 6.28;
  for (let i = 0; i < N; i++) h[i] += amp * (Math.sin(i * DX * 0.55 + f1) * 0.6 + Math.sin(i * DX * 1.3 + f2) * 0.4);
}

function dokonci(h, pin) {
  for (let i = 0; i < N; i++) if (h[i] < MIN_Y + 4) h[i] = MIN_Y + 4;
  if (!pin) { relax(h, MAX_SLOPE, 600); return h; }
  // omezení sklonu s připnutými plošinami: přebytek sklonu se bere vždy z volné strany, plošiny zůstanou přesně rovné
  const lim = MAX_SLOPE * DX;
  for (let it = 0; it < 600; it++) {
    let worst = 0;
    for (let pass = 0; pass < 2; pass++) for (let q = 0; q < N - 1; q++) {
      const i = pass ? N - 2 - q : q, d = h[i] - h[i + 1], ex = Math.abs(d) - lim;
      if (ex <= 0) continue;
      if (ex > worst) worst = ex;
      const sg = d > 0 ? 1 : -1;
      if (pin[i] && pin[i + 1]) continue;
      if (pin[i]) h[i + 1] += sg * ex * 0.5; else if (pin[i + 1]) h[i] -= sg * ex * 0.5;
      else { h[i] -= sg * ex * 0.25; h[i + 1] += sg * ex * 0.25; }
    }
    if (worst < 1e-4) break;
  }
  return h;
}

const zrcadl = (p) => p.map((q) => [W - q[0], q[1]]).reverse();

// ---- „vlnovka“: hřebeny mezi stanovišti vznikají přímo ze stanovišť (prohlubně pro hráče, mezi nimi zaoblené hřbety) ----
// Měřítko podle počtu hráčů: 2–3 hráči = málo velkých vrchů (hřbety se dělí podle vlnové délky Lw a rostou o `velke`), 4–5 střední, 6–8 hustší a užší terasy.
const CW = 1.3;                                                            // poloviční šířka plochého vrcholu hřbetu (kulatý, ne špice)
const VLH = 3.85;                                                           // poloviční šířka plošiny při stavbě (relax pak ukousne až ~0,6 u, rovina ±3,5 zůstane)
const VLN_M = [0, 0, 0.1, 0.085, 0.075, 0.065, 0.05, 0.035, 0.022];       // okraj zóny podle počtu hráčů (zlomek délky)
const VLN_LW = [0, 0, 52, 44, 36, 30, 99, 99, 99];                      // vlnová délka velkých tvarů
const VLN_VELKE = [0, 0, 1.3, 1.0, 0.6, 0.45, 0.15, 0, 0];            // „velikost“ přídavku výšky hřbetů
// nejmenší výška hřbetu v x, aby zakryl ploché střely (do 12°) ze stanoviště sh na cíl tg: parabola 12° přes střed těla cíle
function plochaPotreba(sh, tg, x) {
  const dir = tg.x > sh.x ? 1 : -1, x0 = sh.x + dir * SLING_X, d = (x - x0) * dir, dx = (tg.x - x0) * dir;
  if (d <= 0 || d >= dx) return -1e9;
  const D = (tg.y + BODY_CY + BODY_R) - (sh.y + SLING_Y), q = d / dx;   // míříme na horní okraj těla (zásah je kruh)
  return sh.y + SLING_Y + TAN12 * d * (1 - q) + D * q * q + 0.7;
}
// výška hřbetu mezi sousedy a,b v x (včetně všech pravidel pro sousedy)
function hrebenPotreba(a, b, x, strikt, all) {
  let need = -1e9;
  for (let z = x - 0.9; z <= x + 0.9 + 1e-9; z += 0.45) {
    need = Math.max(need, hrbPotreba(a, b, z, 0, strikt), plochaPotreba(a, b, z), plochaPotreba(b, a, z));
    if (all) for (let k = 0; k < all.length; k++) { // ploché střely na vzdálenější cíle musí hřbet taky zakrýt
      const t = all[k];
      if (t === a || t === b) continue;
      if ((t.x - b.x) * (b.x - a.x) > 0) need = Math.max(need, plochaPotreba(a, t, z));
      if ((t.x - a.x) * (a.x - b.x) > 0) need = Math.max(need, plochaPotreba(b, t, z));
    }
  }
  return need;
}

// ---- kupy: zaoblené sněhové kopce. Vrchol je KRUHOVÝ oblouk o poloměru R = 1/(2k) (stejné zakřivení po celé šířce – na
// obrazovce opravdu kulatá kopule, ne kužel se zakulacenou špičkou jako dřív parabola), tečně na něj navazuje rovný bok se
// sklonem s (nejvýš MAX_SLOPE). q = { x0, x1 (plochý vrchol), T, k, s }.
// Oblé kupy mají R ≥ KR_MIN = 6 u (48 px na obrazovce). Jen tam, kde se mezi sousedy (husté osazení) oblá kupa s potřebnou výškou
// nevejde, smí být užší (R 5 a 4,2 u; půdorys jako dřívější parabola 0,19) – takový úsek si generátor pamatuje (UZKE) a závěrečné
// zaoblení ho otevře jen užší kupou, jinde vše nejvýš tak ostré jako oblá kupa R = 6 u.
const KR_MIN = 6, KD = 1 / (2 * KR_MIN), KR_UZKA = 4.2;                  // k = 1/(2R)
// (q.p = parabolický vrchol T − k·d² – jen strmé hrbolky skalních věží a stromku, úr. 6 a 10)
function kupaKruh(q) {
  if (q.p) { const d1 = q.s / (2 * q.k); return { R: 0, d1, D1: q.k * d1 * d1 }; }
  const R = 0.5 / q.k, c = 1 / Math.sqrt(1 + q.s * q.s);
  return { R, d1: R * q.s * c, D1: R * (1 - c) };
}
function kupaV(x, q) {
  const d = x < q.x0 ? q.x0 - x : x > q.x1 ? x - q.x1 : 0, K = kupaKruh(q);
  if (d > K.d1) return q.T - K.D1 - q.s * (d - K.d1);
  return q.p ? q.T - q.k * d * d : q.T - (K.R - Math.sqrt(K.R * K.R - d * d));
}
// vzdálenost od okraje plochého vrcholu, kde kupa klesne o D
function kupaDosah(q, D) {
  const K = kupaKruh(q);
  if (D > K.D1) return K.d1 + (D - K.D1) / q.s;
  if (q.p) return Math.sqrt(Math.max(0, D) / q.k);
  const e = K.R - Math.max(0, D); return Math.sqrt(Math.max(0, K.R * K.R - e * e));
}
const jeUzka = (q) => q.k > KD + 1e-9;
// tvary kup od nejmírnějšího (široké oblé kopce, R 16 u) po nejužší oblou (R 6 u); pak nouzové užší (R 5 a 4,2 u)
const KUPY_OBLE = [];
[16, 12, 9, 7.5, KR_MIN].map((R) => 0.5 / R).forEach((k, i) => [0.75, 1.0, 1.3, 1.6, MAX_SLOPE - 1e-3].forEach((s, j) => KUPY_OBLE.push({ k, s, g: i + j + (k * 0.01) })));
KUPY_OBLE.sort((p, q) => p.g - q.g);
const KUPY_UZKE = [5, KR_UZKA].map((R, i) => ({ k: 0.5 / R, s: MAX_SLOPE - 1e-3, g: 9 + i }));
const KUPY = KUPY_OBLE.concat(KUPY_UZKE);
// skalní věže a stromek (úr. 6, 10) smějí mít i strmé hrbolky
const KUPY_S = KUPY.concat([0.3, 0.5, 0.8, 1.5, 3].map((k, i) => [2.4, 3.2, 4.5, 8, 15].map((s, j) => ({ k, s, g: 12 + i + j, p: true }))).reduce((p, q) => p.concat(q), []));
// úseky s nouzovými užšími kupami (index vzorku → 1); nastaví se pro každé generování
let UZKE = new Uint8Array(N);
function oznacUsek(a, b) { for (let i = Math.max(0, Math.floor(a / DX)); i <= Math.min(N - 1, Math.ceil(b / DX)); i++) UZKE[i] = 1; }
function oznacUzkou(q) {
  if (!jeUzka(q)) return;
  const K = kupaKruh(q);
  oznacUsek(q.x0 - K.d1 - 4, q.x1 + K.d1 + 4);
}
// morfologické otevření kupou (kruh, bok MAX_SLOPE): každý vypouklý vrchol/hrana je nejvýš tak ostrá jako kupa; chráněné vzorky (pin) se nemění
function otvPrvek(Ru, rad) {
  const R = Math.round(rad / DX), b = new Float32Array(R + 1), q = { x0: 0, x1: 0, T: 0, k: 0.5 / Ru, s: MAX_SLOPE };
  for (let j = 0; j <= R; j++) b[j] = -kupaV(j * DX, q);              // kladná hloubka
  return { R, b };
}
const OTV = otvPrvek(KR_MIN, 10), OTV_U = otvPrvek(KR_UZKA, 8);
// vrcholy hor (úr. 2, 3, …): širší kopule, kruh R = 8 u
const OTV_V = otvPrvek(8, 14);
function otevriS(h, P) {
  const e = new Float32Array(N), o = new Float32Array(N), B = P.b, R = P.R;
  for (let i = 0; i < N; i++) {
    let m = 1e9;
    for (let j = -R; j <= R; j++) { const t = i + j; if (t < 0 || t >= N) continue; const v = h[t] + B[j < 0 ? -j : j]; if (v < m) m = v; }
    e[i] = m;
  }
  for (let i = 0; i < N; i++) {
    let m = -1e9;
    for (let j = -R; j <= R; j++) { const t = i + j; if (t < 0 || t >= N) continue; const v = e[t] - B[j < 0 ? -j : j]; if (v > m) m = v; }
    o[i] = m;
  }
  return o;
}
function otevri(h, pin, vrch) {
  const o = otevriS(h, vrch ? OTV_V : OTV), ou = vrch ? h : otevriS(h, OTV_U), w = new Float32Array(N), PR = 3 / DX;
  // váha užšího otevření: 1 v úseku UZKE, za ním plynule k 0 na 3 u (na hranici nevznikne schod)
  let dl = 1e9;
  for (let i = 0; i < N; i++) { dl = UZKE[i] ? 0 : dl + 1; w[i] = Math.max(0, 1 - dl / PR); }
  dl = 1e9;
  for (let i = N - 1; i >= 0; i--) { dl = UZKE[i] ? 0 : dl + 1; w[i] = Math.max(w[i], 1 - dl / PR); }
  for (let i = 0; i < N; i++) if (!pin || !pin[i]) { const a = Math.min(h[i], o[i]), b = Math.min(h[i], ou[i]); h[i] = b > a ? a + (b - a) * w[i] : a; }
}
const PIN_R = 3.6, PIN_U = 3.05;                                            // chráněná plošina stanoviště při stavbě (±3,5 u; husté osazení 6–8 hráčů nejvýš ±3,0 u)
// nejoblejší kupa mezi stanovišti a, b v úseku [L, R]; ex = přídavek výšky nad potřebou pravidel; xp = preferovaný střed.
// Oblá kupa má přednost před výškou: když se s celým přídavkem ex nevejde, zkusí se nižší (až bez přídavku); teprve pak nouzová užší.
function kupaMezi(a, b, L, R, ex, strikt, all, hi, xp, c0, pa, pb, dno) {
  const ea = dno ? dno.ea : a.x + (pa || PIN_R), eb = dno ? dno.eb : b.x - (pb || PIN_R), ya = dno ? dno.ya : a.y, yb = dno ? dno.yb : b.y, kand = [];
  for (let x = Math.max(L, ea + 1); x <= Math.min(R, eb - 1) + 1e-9; x += 0.5) kand.push({ x, need: hrebenPotreba(a, b, x, strikt, all) });
  const zkus = (K, e) => {
    let best = null, bd = 1e9;
    for (const c of kand) {
      const T = clamp(c.need + e, 0, hi);
      for (let cc = c0; cc >= 0; cc -= 0.75) {
        const q = { x0: c.x - cc, x1: c.x + cc, T, k: K.k, s: K.s };
        if (q.x0 - kupaDosah(q, q.T - ya) < ea - 1e-6 || q.x1 + kupaDosah(q, q.T - yb) > eb + 1e-6) continue;
        const d = Math.abs(c.x - xp) - cc * 0.5;
        if (d < bd) { bd = d; best = q; }
        break;
      }
    }
    return best;
  };
  const exs = ex > 0.1 ? [ex, ex * 0.6, ex * 0.3, Math.min(ex, 0.1)] : [ex];
  for (const e of exs) for (let t = 0; t < KUPY_OBLE.length; t++) { const q = zkus(KUPY_OBLE[t], e); if (q) return q; }
  for (let t = 0; t < KUPY_UZKE.length; t++) { const q = zkus(KUPY_UZKE[t], ex); if (q) return q; }
  return null;
}

// obecná vlnovka: plošiny na xs/ys, mezi sousedy zaoblená kupa (nebo vlastní tvar z o.gap(k, a, b)); o.pre / o.post = body okrajů.
// Při málo hráčích jsou mezi stanovišti údolí (o.dno) a mohutné oblé kopce, stanoviště pak stojí na vlastních pahorcích.
function stavVlny(r, n, o) {
  const xs = o.xs, ys = o.ys, hw = VLH, lo = o.lo, hi = o.hi;
  const big = VLN_VELKE[n] * (o.velke === undefined ? 1 : o.velke);
  const pts = o.pre.slice(), all = xs.map((x, k) => ({ x, y: ys[k] })), kupy = [];
  const pinL = xs.map(() => PIN_R), pinR = xs.map(() => PIN_R);   // poloměr rovné plošiny vlevo/vpravo (husté osazení smí mít ±3,0 u)
  for (let k = 0; k < n; k++) {
    pts.push([xs[k] - hw, ys[k]], [xs[k] + hw, ys[k]]);
    if (k === n - 1) break;
    const a = { x: xs[k], y: ys[k] }, b = { x: xs[k + 1], y: ys[k + 1] }, G = b.x - a.x;
    const cg = o.gap ? o.gap(k, a, b, all) : null;
    if (cg) { cg.forEach((q) => pts.push(q)); continue; }
    const strikt = G < STRIKT_D, nc = n <= 2 ? (r() < 0.5 ? 1 : 2) : Math.max(1, Math.round(G / VLN_LW[n]));
    const L0 = a.x + hw, R0 = b.x - hw, free = R0 - L0;
    // dno údolí mezi stanovištěm a kopcem (2–5 hráčů): stanoviště tak stojí na vlastním pahorku
    const hl = Math.min(a.y, b.y), dno = big > 0.3 && free > 26 ? Math.max(lo, hl - big * rr(r, 5, 10)) : null;
    const da = dno === null ? 0 : a.y - dno, db = dno === null ? 0 : b.y - dno;
    const la = clamp(da / 0.95, 3, free * 0.25), lb = clamp(db / 0.95, 3, free * 0.25);   // sestup z pahorku stanoviště do údolí (≈ 45°)
    for (let q = 0; q < nc; q++) {
      const ex = rr(r, 0.1, o.extra || 0.45) + big * rr(r, 2, 12);
      const L = L0 + free * q / nc, R = L0 + free * (q + 1) / nc, xp = (L + R) / 2 + (r() - 0.5) * 0.3 * (R - L);
      const c0 = free > 30 ? (n <= 3 ? rr(r, 2.5, 5) : rr(r, 0.5, 3)) : 0;   // velké kopce mají širší oblý vršek (rovinka pro prasátko a dekor)
      // v údolí zůstane rovné dno (≥ 5 u) mezi pahorkem stanoviště a kopcem
      let ku = null;
      if (dno !== null && da > 0.5 && db > 0.5) { // dno vlevo i vpravo, jinak aspoň na jedné straně
        const fa = q === 0 ? L0 + la + 5.5 : L, fb = q === nc - 1 ? R0 - lb - 5.5 : R;
        const V = [{ ea: fa, ya: dno, eb: fb, yb: dno }, { ea: fa, ya: dno, eb: b.x - PIN_R, yb: b.y }, { ea: a.x + PIN_R, ya: a.y, eb: fb, yb: dno }];
        if (r() < 0.5) { const t = V[1]; V[1] = V[2]; V[2] = t; }
        for (let v = 0; v < V.length && !ku; v++) {
          const D = V[v]; if (D.eb - D.ea < 8) continue;
          ku = kupaMezi(a, b, Math.max(L, D.ea), Math.min(R, D.eb), ex, strikt, all, hi, xp, c0, 0, 0, D) || kupaMezi(a, b, Math.max(L, D.ea), Math.min(R, D.eb), ex * 0.4, strikt, all, hi, xp, 0, 0, 0, D);
        }
      }
      ku = ku || kupaMezi(a, b, L, R, ex, strikt, all, hi, xp, c0) || kupaMezi(a, b, L0, R0, rr(r, 0.1, 0.3), strikt, all, hi, (L0 + R0) / 2, 0)
        || (nc === 1 ? kupaMezi(a, b, L0, R0, 0.1, strikt, null, hi, (L0 + R0) / 2, 0) : null);   // vzdálenější cíle kryjí další kupy
      if (!ku && nc === 1 && n >= 6) { // husté osazení: užší plošina na straně, kam kupa zasahuje
        ku = kupaMezi(a, b, L0, R0, 0.1, strikt, null, hi, (L0 + R0) / 2, 0, PIN_U, PIN_U);   // vzdálenější cíle kryjí další kupy
        if (ku) { if (ku.x0 - kupaDosah(ku, ku.T - a.y) < a.x + PIN_R) pinR[k] = PIN_U; if (ku.x1 + kupaDosah(ku, ku.T - b.y) > b.x - PIN_R) pinL[k + 1] = PIN_U; }
      }
      if (ku) { kupy.push(ku); oznacUzkou(ku); }
      else if (nc === 1) { const xm = (a.x + b.x) / 2, ym = (a.y + b.y) / 2; pts.push([xm - 3.7, ym], [xm + 3.7, ym]); }   // kupa se nevejde: rovná police uprostřed pro zeď
    }
    if (dno !== null) { // údolí: plynulý sestup z plošiny (do ~35°), dno, výstup k další plošině
      if (da > 0.5) pts.push([L0 + la, dno]); else pts.push([L0 + 3, a.y]);
      if (db > 0.5) pts.push([R0 - lb, dno]); else pts.push([R0 - 3, b.y]);
    }
  }
  o.post.forEach((q) => pts.push(q));
  const pads = []; // rovné úseky mimo stanoviště: vlnění se tam nepřidává; police (aspoň jeden soused výš) se ani nezaoblí
  for (let k = 1; k < pts.length; k++) if (Math.abs(pts[k][1] - pts[k - 1][1]) < 1e-6 && pts[k][0] - pts[k - 1][0] >= 4.5) {
    const yl = k >= 2 ? pts[k - 2][1] : -1e9, yr = k + 1 < pts.length ? pts[k + 1][1] : -1e9;
    pads.push([pts[k - 1][0], pts[k][0], yl > pts[k][1] + 0.05 || yr > pts[k][1] + 0.05]);
  }
  const h = profil(pts, 'e');
  const amp = o.wig === undefined ? 0.3 : o.wig, f1 = r() * 6.28, f2 = r() * 6.28;
  for (let i = 0; i < N; i++) { // drobné vlnění; u stanovišť utlumené, ať plošiny zůstanou rovné
    const x = i * DX; let dmin = 1e9; for (let k = 0; k < n; k++) dmin = Math.min(dmin, Math.abs(x - xs[k]));
    for (let k = 0; k < pads.length; k++) dmin = Math.min(dmin, Math.max(0, pads[k][0] - x, x - pads[k][1]) + hw);
    h[i] += amp * clamp((dmin - hw) / 3, 0, 1) * (Math.sin(x * 0.55 + f1) * 0.6 + Math.sin(x * 1.3 + f2) * 0.4);
  }
  const pin = new Uint8Array(N);
  for (let k = 0; k < n; k++) for (let i = Math.max(0, Math.floor((xs[k] - hw) / DX)); i <= Math.min(N - 1, Math.ceil((xs[k] + hw) / DX)); i++) pin[i] = 1;
  pads.forEach((q) => { for (let i = Math.max(0, Math.ceil(q[0] / DX)); i <= Math.min(N - 1, Math.floor(q[1] / DX)); i++) pin[i] = 1; });
  dokonci(h, pin);
  for (const q of kupy) { // kupy přes podklad (boky do MAX_SLOPE, plošiny nepřekročí)
    const i0 = Math.max(0, Math.floor((q.x0 - kupaDosah(q, q.T - lo + 5)) / DX)), i1 = Math.min(N - 1, Math.ceil((q.x1 + kupaDosah(q, q.T - lo + 5)) / DX));
    for (let i = i0; i <= i1; i++) { const v = kupaV(i * DX, q); if (v > h[i]) h[i] = v; }
  }
  const pk = new Uint8Array(N);
  for (let k = 0; k < n; k++) for (let i = Math.max(0, Math.ceil((xs[k] - pinL[k]) / DX)); i <= Math.min(N - 1, Math.floor((xs[k] + pinR[k]) / DX)); i++) { pk[i] = 1; h[i] = ys[k]; }
  pads.forEach((q) => { if (q[2]) for (let i = Math.max(0, Math.ceil(q[0] / DX)); i <= Math.min(N - 1, Math.floor(q[1] / DX)); i++) pk[i] = 1; });   // záměrně rovné police (břehy, dno údolí)
  xs.forEach((x) => oznacUsek(x - PIN_R - 2, x + PIN_R + 2));   // hrana plošiny stanoviště: jen užší zaoblení (neukousne rovinu)
  otevri(h, pk);
  return { h, kand: xs, bezZaobleni: true, bezPlosiny: true, pinL, pinR };
}

// rovnoměrně rozložená stanoviště v zóně, výšky náhodnou procházkou (sousedé se liší nejvýš o dm)
function rozlozMista(r, n, z0, z1) {
  const L = z1 - z0, m = VLN_M[n], gap0 = (1 - 2 * m) * L / (n - 1), xs = [];
  const jt = n >= 8 ? 0.03 : n >= 7 ? 0.08 : 0.16;   // husté osazení: rovnoměrně, ať se mezi každé dva vejde oblá kupa
  for (let k = 0; k < n; k++) xs.push(z0 + m * L + gap0 * k + (r() - 0.5) * jt * gap0 * (k > 0 && k < n - 1 ? 1 : 0.3));
  return xs;
}
function vlnovka(r, n, o) {
  const xs = rozlozMista(r, n, o.z0 === undefined ? 5 : o.z0, o.z1 === undefined ? 155 : o.z1);
  const dm = n >= 8 ? 1.2 : n >= 7 ? 1.8 : n >= 6 ? 3 : n >= 4 ? 5 : 60, ys = [];
  const yr = n <= 3 ? [o.y[0] + 8, o.y[1] + 8] : o.y;   // 2–3 hráči: stanoviště na vlastních pahorcích nad údolími
  for (let k = 0; k < n; k++) {
    let y = rr(r, yr[0], yr[1]);
    if (k > 0) y = clamp(y, ys[k - 1] - dm, ys[k - 1] + dm);
    ys.push(clamp(y, yr[0], yr[1]));
  }
  const O = Object.assign({}, o, { xs, ys });
  const okr = () => (n <= 3 ? -rr(r, 3, 10) : rr(r, -3, 9));      // 2–3 hráči: pahorek klesá i ke kraji
  O.pre = [[0, clamp(ys[0] + okr(), o.lo, o.hi)]];
  O.post = [[W, clamp(ys[n - 1] + okr(), o.lo, o.hi)]];
  return stavVlny(r, n, O);
}

// ---- stavitelé úrovní: vrací {h, pev(h), zony | kand, led, objekty, zakaz, po, relax, pevne} ----
function bPaseka(r, n) {
  return vlnovka(r, n, { y: [9, 19], lo: 8, hi: n <= 3 ? 54 : n <= 5 ? 38 : 28, wig: 0.35 });
}

// Úroveň 2: jedna velká hora uprostřed, po obou stranách schody plošin (každý hráč má vlastní prohlubeň za hřbetem)
function bHora(r, n) {
  const px = 80 + (r() - 0.5) * (n >= 7 ? 3 : 12), H = n >= 7 ? 44 + r() * 4 : 53 + r() * 6.5;   // vrchol ≤ 59,5 u (stuha událostí zakrývá obrazovku nad ~62 u)
  const nl = r() < 0.5 ? Math.ceil(n / 2) : Math.floor(n / 2), nr = n - nl;
  const Din = n <= 3 ? 30 : n <= 5 ? 26 : n >= 7 ? 15.5 : 24, xo = n <= 3 ? 16 : n >= 7 ? 5.5 : 8.5, yO = 13 + r() * 3, yI = n >= 7 ? Math.max(yO + 1, Math.min(H * 0.5, H - 1.65 * (Din - 8))) : H * 0.5;
  const xs = [], ys = [], side = (m, dir) => {
    const xe = dir < 0 ? xo : W - xo, xi = px + dir * Din, out = [];
    for (let j = 0; j < m; j++) {
      const t = m === 1 ? 0.3 : j / (m - 1), x = xe + (xi - xe) * t + (j > 0 && j < m - 1 ? (r() - 0.5) * 2 : 0);
      out.push({ x, y: yO + (yI - yO) * (m === 1 ? 0.35 : t) + (r() - 0.5) * (n >= 6 ? 1.2 : 3) });
    }
    return dir < 0 ? out : out.reverse();
  };
  const L = side(nl, -1), R = side(nr, 1);
  L.concat(R).forEach((q) => { xs.push(q.x); ys.push(q.y); });
  const o = { xs, ys, lo: 8, hi: H, wig: 0.3, pre: [[0, Math.max(8, ys[0] - 3)]], post: [[W, Math.max(8, ys[n - 1] - 3)]], velke: 0.6,
    gap: (k) => (k === nl - 1 ? [[px - 1.6, H], [px + 1.6, H]] : null) };
  const B = stavVlny(r, n, o);
  B.vrchol = px;
  return B;
}

// dva vrchy s údolím (úroveň 3) nebo rybníčkem (úroveň 4). Řetězec značek zleva doprava: S stanoviště, A vrchol (kužel bez stanoviště),
// V údolí/rybník. Stanoviště stojí na schodech (sousedé se liší o ~4,5 u), mezi nimi zaoblené hřbety; kužely a údolí vzniknou
// z řetězce, takže při málo hráčích jsou rozestupy velké a tvary mohutné, při osmi užší terasy.
const TOK3 = ['', '', 'SAVAS', 'SASVAS', 'SASVSAS', 'SSASVSAS', 'SSASVSASS', 'SSSVSSSS', 'SSSSVSSSS'];
const TOK4 = ['', '', 'SAVAS', 'SSAVAS', 'SSAVASS', 'SSSAVASS', 'SSSVSSS', 'SSSVSSSS', 'SSSSVSSSS'];
function dvaVrcholy(r, n, o) {
  const hw = VLH, tok = o.tok[n], x0 = 9, T = 142, ST = n >= 8 ? 1.4 : n >= 7 ? 1.8 : n >= 6 ? 2.6 : n >= 5 ? 3.6 : 4.5;
  const jeV = (c) => c === 'V';
  const fixedV = (p, q) => (p === 'S' && q === 'V') || (p === 'V' && q === 'S');
  const dv = (p, q) => (p === 'S' ? o.dvL : o.dvR);        // pevná vzdálenost stanoviště od údolí
  let wsum = 0, fixed = 0;
  const wt = (p, q) => (p === 'S' && q === 'S' ? 1.3 : (p === 'V' || q === 'V') ? o.av : 0.8);
  for (let i = 1; i < tok.length; i++) { const p = tok[i - 1], q = tok[i]; if (fixedV(p, q)) fixed += (p === 'S' ? o.dvL : o.dvR); else wsum += wt(p, q); }
  const u = (T - fixed) / wsum, pos = [x0];
  for (let i = 1; i < tok.length; i++) { const p = tok[i - 1], q = tok[i]; pos.push(pos[i - 1] + (fixedV(p, q) ? (p === 'S' ? o.dvL : o.dvR) : wt(p, q) * u)); }
  // vrcholy
  const iV = tok.indexOf('V'), apx = [];
  tok.split('').forEach((c, i) => { if (c === 'A') apx.push({ i, x: pos[i], y: apx.length ? o.yb : o.ya, left: i < iV }); });
  apx.forEach((q) => { // nejbližší stanoviště
    let d = 1e9; tok.split('').forEach((c, i) => { if (c === 'S') d = Math.min(d, Math.abs(pos[i] - q.x)); });
    q.dc = d; q.yT = q.y - Math.min(1.45 * (d - 5.2), q.y - 13);
  });
  const xs = [], ys = [], ti = [];
  tok.split('').forEach((c, i) => {
    if (c !== 'S') return;
    // nejbližší vrchol a počet stanovišť mezi
    let pk = null, bd = 1e9; apx.forEach((q) => { const d = Math.abs(i - q.i); if (d < bd) { bd = d; pk = q; } });
    if (!pk) { // bez vrcholů: schody stoupají od rybníka ke krajům
      let k = 0; for (let j = Math.min(i, iV); j <= Math.max(i, iV); j++) if (tok[j] === 'S') k++;
      xs.push(clamp(pos[i], 8, W - 8)); ys.push(o.yv + ST * (k - 1) + (r() - 0.5) * 1.2); ti.push(i); return;
    }
    let k = 0; const lo = Math.min(i, pk.i), hi = Math.max(i, pk.i); for (let j = lo; j <= hi; j++) if (tok[j] === 'S') k++;   // 1 = nejblíž vrcholu
    const vnitrni = (pk.left && i > pk.i) || (!pk.left && i < pk.i);
    let y = pk.yT - ST * (k - 1) - (vnitrni ? 2 : 0);
    if (o.yv !== undefined && iV >= 0 && Math.abs(i - iV) <= 1) y = Math.min(y, o.yv);      // stanoviště těsně u rybníka níž
    xs.push(clamp(pos[i] + (r() - 0.5) * 0.05 * u * (apx.length ? 1 : 0.5), 8, W - 8)); ys.push(Math.max(11, y + (r() - 0.5) * 1.2)); ti.push(i);
  });
  const xV = iV >= 0 ? pos[iV] : 80;
  const feat = apx.map((q) => ({ x: q.x, f: [[q.x - 3, q.y], [q.x + 3, q.y]], apex: true }));   // široký vrchol: zaoblení ho nesníží
  if (iV >= 0) feat.push({ x: xV, apex: false, f: o.vpts(xV) });
  const gap = (k, a, b, all) => {
    const inn = feat.filter((q) => q.x > a.x + hw + 2 && q.x < b.x - hw - 2).sort((p, q) => p.x - q.x);
    if (!inn.length) return null;
    const out = [];
    if (!inn.some((q) => q.apex)) { // údolí bez vrcholu mezi stanovišti: hřbet u nižšího stanoviště přehradí přímou linii
      const vmin = inn[0].f[0][0], vmax = inn[inn.length - 1].f[inn[inn.length - 1].f.length - 1][0];
      let low = a.y <= b.y ? a : b, dir = low === a ? 1 : -1, xc = 0;
      for (let tr = 0; tr < 2; tr++) { // hřbet u nižšího stanoviště; nevejde-li se (kraj údolí je blízko), u druhého
        xc = low.x + dir * (hw + 6.2);
        xc = dir > 0 ? Math.min(xc, vmin - 7.5) : Math.max(xc, vmax + 7.5);        // hřbet nesmí stát hned u kraje údolí/rybníka (útes)
        if (dir > 0 ? xc >= low.x + hw + 1.6 : xc <= low.x - hw - 1.6) break;
        xc = null; low = low === a ? b : a; dir = low === a ? 1 : -1;
      }
      if (xc === null) { inn.forEach((q) => q.f.forEach((v) => out.push(v))); return out; }
      const yc = Math.max(hrebenPotreba(a, b, xc, false, all), low.y + 6.7) + 0.3;
      const rim = [[xc - CW, yc], [xc + CW, yc]];
      if (dir > 0) rim.forEach((q) => out.push(q));
      const lim = dir > 0 ? xc + 0.8 + 5 : xc - 0.8 - 5;
      inn.forEach((q) => q.f.forEach((v) => { if (dir > 0 ? v[0] >= lim : v[0] <= lim) out.push(v); }));
      if (dir < 0) rim.forEach((q) => out.push(q));
      return out;
    }
    // úpatí kužele: u každého stanoviště bod, který už zakryje ploché střely (jinak by to dopravil až zásah „kopečkem“ = schod)
    const first = inn[0].f[0], last = inn[inn.length - 1].f[inn[inn.length - 1].f.length - 1], foot = (x, sa) => {
      const y = hrebenPotreba(a, b, x, false, all) + 0.5;
      return y < sa - 3 ? [x, Math.max(y, a.y)] : null;
    };
    const fl = [], fr = [];
    for (let t = 0; t < 3; t++) {
      const xl = a.x + hw + 2.6 + 2.6 * t, xr = b.x - hw - 2.6 - 2.6 * t;
      if (xl + 2.5 < first[0]) { const q = foot(xl, first[1]); if (q) fl.push(q); }
      if (xr - 2.5 > last[0]) { const q = foot(xr, last[1]); if (q) { q[1] = Math.max(q[1], b.y); fr.unshift(q); } }
    }
    for (let t = 1; t < fl.length; t++) fl[t][1] = Math.max(fl[t][1], fl[t - 1][1] + 0.9);                 // úpatí stoupá plynule (žádné zubaté stupínky)
    for (let t = fr.length - 2; t >= 0; t--) fr[t][1] = Math.max(fr[t][1], fr[t + 1][1] + 0.9);
    while (fl.length && fl[fl.length - 1][1] > first[1] - 1) fl.pop();
    while (fr.length && fr[0][1] > last[1] - 1) fr.shift();
    fl.forEach((q) => out.push(q));
    inn.forEach((q) => q.f.forEach((v) => out.push(v)));
    fr.forEach((q) => out.push(q));
    return out;
  };
  const O = { ext: o.ext, xs, ys, lo: 8, hi: Math.max(o.ya, o.yb) + 1, wig: 0.3, pre: [[0, Math.max(9, ys[0] - 3)]], post: [[W, Math.max(9, ys[n - 1] - 3)]], velke: 0.3, gap };
  const B = stavVlny(r, n, O);
  B.vrcholy = apx.map((q) => q.x); B.xV = xV;
  return B;
}

function bVrcholy(r, n) {
  const ya = 46 + r() * 8, yb = 46 + r() * 8, vy = 8 + r() * 4;
  return dvaVrcholy(r, n, { tok: TOK3, ya, yb, dvL: n >= 7 ? 10 : 12.5, dvR: n >= 7 ? 10 : 12.5, av: 1.7, yv: n >= 7 ? vy + 4 : undefined, vpts: (vx) => [[vx - 3, vy], [vx + 3, vy]] });
}

// Úroveň 4: dvě hory s malým zamrzlým rybníčkem v údolí mezi nimi (rovné břehy s policí pro sněhuláka)
function bRybnik(r, n) {
  const wI = (n >= 7 ? 16 : 16 + r() * 6), yi = 14 + r() * 4;
  const vl = r() < 0.5, dd = 3 + r() * 6, bank = yi + 0.3;
  // hora u dlouhé police (strana sněhuláka) má kratší svah, proto je o něco nižší (relax by jinak police ukousl)
  // (vstupní výška; oblý kruhový vrchol ji u blízkého stanoviště sníží o ~4–5 u, výsledné vrcholy ≈ 45–57 u)
  const nizka = 50 + r() * 2.5, vyssi = Math.min(59.5, nizka + dd);
  const ya = vl ? nizka : vyssi, yb = vl ? vyssi : nizka;
  // vl = sněhulák vlevo od ledu: tam delší rovný břeh (police)
  const xlf = { v: 0 };
  const vpts = (vx) => {
    const xl = vx - wI / 2, xr = vx + wI / 2, o = [];
    o.push([xl - 8, bank], [xl - 1.2, bank], [xl, yi], [xr, yi], [xr + 1.2, bank], [xr + 8, bank]);   // police pro sněhuláka a dárek po obou stranách
    xlf.v = vx; return o;
  };
  const B = dvaVrcholy(r, n, { tok: TOK4, ya, yb, dvL: wI / 2 + (n >= 7 ? 14 : vl ? 26 : 19), dvR: wI / 2 + (n >= 7 ? 14 : vl ? 19 : 26), av: n <= 3 ? 2.6 : 2.2, ext: false, yv: yi + 3.5, vpts });
  const h = B.h, cx = B.xV, xl = cx - wI / 2, xr = cx + wI / 2;
  for (let i = 0; i < N; i++) { const x = i * DX; if (x >= xl && x <= xr) h[i] = yi; }
  const pev = (q) => {
    const p = new Float32Array(N).fill(MIN_Y);
    for (let i = 0; i < N; i++) { const x = i * DX; if (x >= xl - 2 && x <= xr + 2) p[i] = Math.max(MIN_Y, q[i] - 2.3); }
    return p;
  };
  const cileFix = [{ typ: 'snehulak', x: vl ? xl - 3.6 : xr + 3.6, y: yi }, { typ: 'darek', x: vl ? xr + 3.6 : xl - 3.6, y: yi }];
  Object.assign(B, { pev, led: [[xl, xr]], ledY: yi, zakaz: [[xl - 11, xl + 1.5], [xr - 1.5, xr + 11]], objekty: [{ typ: 'rybnik', x0: xl, x1: xr, y: yi }], cileFix, pond: { xl, xr, yi, bank, vl } });
  return B;
}

function bSmrky(r, n) {
  const V = vlnovka(r, n, { y: [11, 24], lo: 9, hi: n <= 3 ? 54 : 40, wig: 0.4 });
  const h = V.h;
  const po = (st) => {
    const ob = [], zak = [];
    const cnt = 6 + ((r() * 4) | 0);
    for (let t = 0; t < 600 && ob.length < cnt; t++) {
      const x = rr(r, 6, W - 6);
      if (st.mista.some((m) => Math.abs(m.x - x) < 12.5)) continue;
      if (ob.some((o) => Math.abs(o.x - x) < 9)) continue;
      if (st.zdi.some((q) => x > q.x - 7 && x < q.x + 3 * q.sloupce.length + 7)) continue;
      const Ht = rr(r, 15, 22), w = rr(r, 4.2, 5.6), tb = Ht * 0.24;
      // patka na rovině (rozptyl terénu pod ní ≤ 0,3 u) a ne na hřebeni
      const pol = Math.max(1.5, 0.2 * Ht) + 0.5, rz = rozptylTer(st.h, x, pol);
      if (rz.rozdil > 2 || jeVrchol(st.h, x, 13, 1.5)) continue;
      if (rz.rozdil > 0.3) { // krátké srovnání terénu pod patkou (plynulé rameno), ať strom nestojí na svahu
        const y0 = (rz.lo + rz.hi) / 2, bl = 3;
        for (let i = Math.max(0, Math.floor((x - pol - bl) / DX)); i <= Math.min(N - 1, Math.ceil((x + pol + bl) / DX)); i++) {
          const d = Math.abs(i * DX - x) - pol;
          st.h[i] = d <= 0 ? y0 : st.h[i] + (y0 - st.h[i]) * (1 - sm(d / bl));
          if (st.pevny[i] > st.h[i]) st.pevny[i] = st.h[i];
        }
      }
      const y = heightAt(st.h, x);
      const lh = [], rh = [];
      for (let k = 0; k < 3; k++) {
        const yb = y + tb + (Ht - tb) * k * 0.3, wk = w * (1 - 0.3 * k), yt = y + tb + (Ht - tb) * (k * 0.3 + 0.42);
        lh.push([-wk, yb], [-wk * 0.42, yt]);
      }
      const kor = [];
      lh.forEach((q) => kor.push([x + q[0], q[1]]));
      kor.push([x, y + Ht]);
      for (let k = lh.length - 1; k >= 0; k--) kor.push([x - lh[k][0], lh[k][1]]);
      ob.push({ typ: 'smrk', x, y, vyska: Ht, kmen: { x0: x - 0.9, x1: x + 0.9, y0: y - 1, y1: y + tb + 2 }, koruna: kor });
      zak.push([x - 2.8, x + 2.8]);
    }
    return { objekty: ob, zakaz: zak };
  };
  return { h, kand: V.kand, po, bezZaobleni: true, bezPlosiny: true };
}

function bVeze(r, n) {
  const P = n <= 3 ? 4 : n <= 5 ? 5 : n, per = W / P, tw = n <= 3 ? 15 : n <= 5 ? 12.5 : 10, run = (per - tw) / 2, dy = 1.8 * run;
  const tops = [];
  for (let k = 0; k < P; k++) tops.push(rr(r, 28, 48));
  const flo = [];
  for (let k = 0; k <= P; k++) {
    const m = Math.max(k > 0 ? tops[k - 1] : 0, k < P ? tops[k] : 0);
    flo.push(Math.max(9, m - dy));
  }
  const pts = [];
  for (let k = 0; k < P; k++) {
    const c = per * (k + 0.5);
    pts.push([per * k, flo[k]], [c - tw / 2, tops[k]], [c + tw / 2, tops[k]]);
  }
  pts.push([W, flo[P]]);
  const h = profil(pts, true);
  relax(h, MAX_SLOPE, 60);
  const kand = [];
  for (let k = 0; k < P; k++) kand.push(per * (k + 0.5));
  if (n > P) for (let k = 1; k < P; k++) kand.push(per * k);
  const pev = (hh) => { const p = new Float32Array(N); for (let i = 0; i < N; i++) p[i] = Math.max(MIN_Y, hh[i] - 5); return p; };
  const vrchyVeze = []; for (let k = 0; k < P; k++) vrchyVeze.push([per * (k + 0.5) - tw / 2 - 1.5, per * (k + 0.5) + tw / 2 + 1.5]);
  return { h, kand, pev, vrchyVeze };
}

function bChalupa(r, n) {
  const cx = 80, bw = 8, eave = 7.5, base = 11;
  const nl = r() < 0.5 ? Math.ceil(n / 2) : Math.floor(n / 2), nr = n - nl;
  const xo = n <= 3 ? 14 : n >= 7 ? 5.5 : 8.5, xi = n <= 3 ? 52 : n >= 7 ? 60 : 56, yO = (n <= 3 ? 30 : n >= 7 ? 26 : n >= 6 ? 26 : 31) + r() * 2.5, yI = 17.5 + r() * 1.8;
  const side = (m, dir) => {
    const xe = dir < 0 ? xo : W - xo, xn = dir < 0 ? xi : W - xi, out = [];
    for (let j = 0; j < m; j++) {
      const t = m === 1 ? 0.45 : j / (m - 1), x = xe + (xn - xe) * t + (j > 0 && j < m - 1 ? (r() - 0.5) * 2 : 0);
      out.push({ x, y: yO + (yI - yO) * t + (r() - 0.5) * (n >= 6 ? 1.2 : 2.5) });
    }
    return dir < 0 ? out : out.reverse();
  };
  const sp = side(nl, -1).concat(side(nr, 1)), xs = sp.map((q) => q.x), ys = sp.map((q) => q.y);
  const fl = xs[nl - 1] + 3.6 + 9, fr = xs[nl] - 3.6 - 9;                   // okraje rovného dna údolí
  const O = { xs, ys, lo: 8, hi: 40, wig: 0.3, pre: [[0, Math.max(9, ys[0] + 2)]], post: [[W, Math.max(9, ys[n - 1] + 2)]], velke: 0.5,
    gap: (k, a, b, all) => {
      if (k !== nl - 1) return null;
      const out = [], ra = a.x + 13, rb = b.x - 13;        // úpatí u stanovišť: ploché střely přes údolí zakryje hřbet už u hráče (ne schod uprostřed)
      const ya = hrebenPotreba(a, b, ra, false, all) + 0.4, yb = hrebenPotreba(a, b, rb, false, all) + 0.4;
      let fa = Math.min(a.x + VLH + (a.y - base) / 1.55, cx - bw - 6.3), fb = Math.max(b.x - VLH - (b.y - base) / 1.55, cx + bw + 6.3);   // úpatí svahu k dnu údolí: bez útesu u plošiny
      const dA = 0.8 + (ya - base) / 1.5, dB = 0.8 + (yb - base) / 1.5;      // dosah svahu od hřbetu k dnu (≈ 56°)
      const rimA = ya > a.y + 0.5 && ra + dA < cx - bw - 6.3, rimB = yb > b.y + 0.5 && rb - dB > cx + bw + 6.3;
      if (rimA) { out.push([ra - 0.8, ya], [ra + 0.8, ya]); fa = Math.max(fa, ra + dA); }
      if (rimB) fb = Math.min(fb, rb - dB);
      out.push([fa, base], [fb, base]);
      if (rimB) out.push([rb - 0.8, yb], [rb + 0.8, yb]);
      return out;
    } };
  const B = stavVlny(r, n, O);
  const h = B.h, pe = new Float32Array(N).fill(MIN_Y);
  for (let i = 0; i < N; i++) {
    const d = Math.abs(i * DX - cx);
    if (d <= bw) { h[i] = base + eave; pe[i] = base + eave; }
    else if (d < bw + 4.6) { const t = 1 - (d - bw) / 4.6; h[i] = Math.max(h[i], base + eave * t); }
  }
  const ob = [{
    typ: 'chalupa', x: cx, y: base, w: 2 * bw, telo: [cx - bw, base, cx + bw, base + eave],
    strecha: [[cx - bw - 1.5, base + eave], [cx, base + eave + 7], [cx + bw + 1.5, base + eave]],
    komin: { x: cx + 3.5, x0: cx + 2.7, x1: cx + 4.3, y0: base + eave + 2.5, y1: base + eave + 8.5 },
  }];
  Object.assign(B, { pev: () => pe, objekty: ob, zakaz: [[cx - bw - 4, cx + bw + 4]] });
  return B;
}

function bPevnost(r, n) {
  const B = vlnovka(r, n, { y: [9, 16], lo: 7, hi: n <= 3 ? 46 : 30, wig: 0.3, velke: 0.8 });
  B.veze = true;
  return B;
}

function bHreben(r, n) {
  return vlnovka(r, n, { y: [34, 46], lo: 28, hi: n <= 3 ? 60 : 56, wig: 0.4 });
}

function bStromek(r, n) {
  // obří jedle: 3 patra pro zvířata (rovná, se sněhem, na konci poduška sněhu) a nahoře špičatá koruna. Hvězda na špičce je vždy
  // celá pod stuhou událostí: na obrazovce y = 632 − 8·y (LIFT_U 11), stuha končí na 198 px ⇒ vršek hvězdy ≤ 53,8 u ⇒ špička ≤ 46,2 u.
  // Při 2–5 hráčích užší, při 6–8 širší (patra pro 6 zvířat); výška pater se tomu přizpůsobí.
  const K = 4, face = 2.2, G0 = 10, tc = 0.8;
  const xo0 = n >= 6 ? rr(r, 25, 28) : rr(r, 32.8, 33.2), step = (70 - xo0) / (K - 1);
  let P0, sp, apex;
  if (n >= 6) { apex = rr(r, 45.2, 46.2); const P2 = apex - rr(r, 11.3, 12.3); P0 = rr(r, 18.5, 19.5); sp = (P2 - P0) / 2; }
  else { P0 = rr(r, 16.5, 17.5); sp = rr(r, 7.6, 8.2); apex = P0 + 2 * sp + rr(r, 11.3, 12.3); }
  const PL = [], PR = [], tL = [], tR = [];
  for (let i = 0; i < K - 1; i++) {
    const b = P0 + i * sp;
    PL.push(b + (r() - 0.5) * 1.6); PR.push(b + (r() - 0.5) * 1.6);
    tL.push(rr(r, 1.4, 2.0)); tR.push(rr(r, 1.4, 2.0));   // tenká vrstva sněhu na větvi
  }
  const xo = []; for (let i = 0; i < K; i++) xo.push(xo0 + i * step);
  const mk = (P, t, base, snow) => { // levá strana (patra 0..K-2 až k patě koruny) + zrcadlo
    const q = [[0, base], [xo[0], base]];
    for (let i = 0; i < K - 1; i++) { q.push([xo[i] + face, P[i] + (snow ? t[i] : 0)]); q.push([xo[i + 1], P[i] + (snow ? t[i] : 0)]); }
    return q;
  };
  const full = (snow) => {
    const L = mk(PL, tL, snow ? G0 : MIN_Y, snow), R = zrcadl(mk(PR, tR, snow ? G0 : MIN_Y, snow));
    return L.concat([[80, apex]], R).concat([[W + 1, snow ? G0 : MIN_Y]]).sort((a, b) => a[0] - b[0]);
  };
  const dd = (a) => { const o = []; a.forEach((q) => { if (o.length && Math.abs(o[o.length - 1][0] - q[0]) < 1e-6) o[o.length - 1] = q; else o.push(q); }); return o; };
  const h = profil(dd(full(true))), pe = profil(dd(full(false)));
  // koruna: přímý kužel od paty (konec 3. patra) ke špičce, špička zaoblená; sníh na koruně tenčí (tc), u paty plynule z patra
  const hw = 80 - xo[K - 1];
  const kor = (x) => { const d = Math.abs(x - 80) / hw, f = d >= 0.15 ? 1 - d : 1 - (0.075 + d * d / 0.3), P2 = x < 80 ? PL[K - 2] : PR[K - 2]; return P2 + (apex - P2) * f; };
  for (let i = 0; i < N; i++) {
    const x = i * DX;
    if (x >= xo[K - 1] && x <= W - xo[K - 1]) {
      const d0 = Math.min(x - xo[K - 1], W - xo[K - 1] - x), t2 = x < 80 ? tL[K - 2] : tR[K - 2];
      pe[i] = kor(x); h[i] = pe[i] + t2 + (tc - t2) * Math.min(1, d0 / 2.5);
    }
    if (x < xo[0] - 0.5 || x > W - xo[0] + 0.5) h[i] += 0.6 * Math.sin(x * 0.45);
    if (h[i] < pe[i] + 0.3) h[i] = pe[i] + 0.3;
  }
  // sněhová poduška na konci každého patra (sníh na špičkách větví): kryje zvířata na patře před přímou střelou zdola
  // konec každého patra se zvedá jako zahnutá špička větve (pevná, LIPP) a na ní leží čepice sněhu (celkem LIP nad rovinou patra)
  // (oblý chochol: dovnitř k zvířeti strmá stěna s kulatým ramenem, ven oblý svah do čela patra)
  const LIP = 6.2, LIPP = 6.2, WI = n >= 6 ? 3.4 : 2.1, lip = (d) => { const q = d >= 0 ? d / WI : -d / 2.6; return q >= 1 ? 0 : Math.pow(1 - Math.pow(q, 2.2), 0.5); };
  for (let i = 0; i < N; i++) {
    const x = i * DX;
    for (let k = 0; k < K - 1; k++) { const cl = xo[k] + face + 0.1, cr = W - xo[k] - face - 0.1, q = lip(x - cl) + lip(cr - x); h[i] += LIP * q; pe[i] += LIPP * q; }
  }
  // kandidáti (na patře o kus dovnitř, ať zbude místo na podušku)
  const kand = [], ksh = WI + 4.25 - (step - face) / 2;   // rovina zvířete (±3,9 u) začíná hned za chocholem
  const gf = n >= 7 ? 0.42 : 0.5, gx = xo0 * gf + (r() - 0.5) * (n >= 7 ? 2 : 3);   // 7–8 hráčů: stanoviště na zemi dál od stromu, ať se k patru vejde zeď
  kand.push(gx, W - xo0 * gf + (r() - 0.5) * (n >= 7 ? 2 : 3));
  for (let i = 0; i < K - 1; i++) { kand.push((xo[i] + face + xo[i + 1]) / 2 + ksh); kand.push(W - (xo[i] + face + xo[i + 1]) / 2 - ksh); }
  // objekty: tělo (pevný obrys) a popis pater pro kresbu (strom.js)
  const Lp = [], Rp = [];
  for (let i = 0; i < K - 1; i++) { Lp.push([xo[i] + face, PL[i]], [xo[i + 1], PL[i]]); Rp.push([W - xo[i] - face, PR[i]], [W - xo[i + 1], PR[i]]); }
  const telo = [[xo[0], MIN_Y]].concat(Lp, [[80, apex]], Rp.reverse(), [[W - xo[0], MIN_Y]]);
  const spicka = apex + tc, hvY = spicka + 3.2;
  const patra = { G0, face, xo, PL, PR, tL, tR, apex, tc, hw, LIP, LIPP, WI, CL: 0.1 };
  const obj = [
    { typ: 'strom', x: 80, y: G0, telo, patra, kmen: [74, MIN_Y, 86, G0], vrchol: [80, spicka] },
    { typ: 'hvezda', x: 80, y: hvY, r: 3 },
  ];
  // cíle: baňky visí pod rohy pater a na boku koruny; konečný výběr (≥ 6,5 u od zvířat) až podle míst – viz bankaSloty
  const slots = [];
  for (let i = 0; i < K - 1; i++) { slots.push([xo[i] + 1.05, PL[i] - 3.5]); slots.push([W - xo[i] - 1.05, PR[i] - 3.5]); }
  for (let i = slots.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = slots[i]; slots[i] = slots[j]; slots[j] = t; }
  slots.unshift([80 - hw * 0.5, kor(80 - hw * 0.5) - 0.6], [80 + hw * 0.5, kor(80 + hw * 0.5) - 0.6]);
  const cile = [{ typ: 'hvezda', x: 80, y: hvY }];
  slots.slice(0, 4).forEach((s) => cile.push({ typ: 'banka', x: s[0], y: s[1] }));
  const ddv = n >= 6 ? 4 : 7.5;
  cile.push({ typ: 'darek', x: xo0 - ddv + (r() - 0.5) * 2, y: 0 }, { typ: 'darek', x: W - xo0 + ddv + (r() - 0.5) * 2, y: 0 });
  return { h, pev: () => pe, kand, objekty: obj, cileFix: cile, bankaSloty: slots, relax: false, zakaz: [[xo0 - 1, W - xo0 + 1]], zakazH: [], tier: { xo, K } };
}

const CIL_V = { darek: 4.6, snehulak: 10.2, krmelec: 6.6, stromek: 9.6 };   // výška kresby cíle nad patou (jako v plocha.js)
const BUILD = [bPaseka, bHora, bVrcholy, bRybnik, bSmrky, bVeze, bChalupa, bPevnost, bHreben, bStromek];
const POOL = [
  ['darek'], ['darek', 'snehulak'], ['darek', 'snehulak'], ['darek', 'zvonek'], ['krmelec', 'stromek', 'darek'],
  ['zvonek', 'darek', 'snehulak'], ['stromek', 'darek'], ['darek', 'snehulak', 'zvonek'], ['zvonek', 'krmelec', 'darek'], [],
];

// špičaté vrcholy a hřebeny se zaoblí (difuze jen u vypouklých míst); chráněná pásma se nemění
function zaoblVrcholy(h, chran, passes) {
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 1; i < N - 1; i++) {
      const x = i * DX;
      let ch = false;
      for (let k = 0; k < chran.length; k++) if (x > chran[k][0] && x < chran[k][1]) { ch = true; break; }
      if (ch) continue;
      const c2 = h[i - 1] - 2 * h[i] + h[i + 1];
      if (c2 < -0.04) h[i] += c2 * 0.3;
    }
  }
}

// ---- místa ----
function vyberZony(r, h, zony, n, sep) {
  let L = 0; zony.forEach((z) => { L += z[1] - z[0]; });
  const sepE = Math.min(sep, 0.62 * L / n);
  const mapuj = (u) => { for (const z of zony) { const w = z[1] - z[0]; if (u <= w) return z[0] + u; u -= w; } return zony[zony.length - 1][1]; };
  let best = null, bs = -1, ok = 0;
  for (let t = 0; t < 40 && ok < 8; t++) {
    const xs = [];
    for (let k = 0; k < n; k++) xs.push(mapuj(((k + 0.5) / n + (r() - 0.5) * 0.3 / n) * L));
    xs.sort((a, b) => a - b);
    let mn = 1e9; for (let k = 1; k < n; k++) mn = Math.min(mn, xs[k] - xs[k - 1]);
    if (mn < sepE) continue;
    ok++;
    const ys = xs.map((x) => heightAt(h, x)), mean = ys.reduce((a, b) => a + b, 0) / n;
    let sc = ys.reduce((a, b) => a + (b - mean) * (b - mean), 0);
    // sousedé, mezi nimiž se nevejde hrbolek, by potřebovali zeď (těch je málo) – silná pokuta
    for (let k = 1; k < n; k++) { const pa = { x: xs[k - 1], y: ys[k - 1] }, pb = { x: xs[k], y: ys[k] }; if (hrbHledej([], [], pa, pb, 0, xs[k] - xs[k - 1] < STRIKT_D).bx === null) sc -= 1e4; }
    if (sc > bs) { bs = sc; best = xs; }
  }
  if (!best) { best = []; for (let k = 0; k < n; k++) best.push(mapuj(((k + 0.5) / n) * L)); }
  return best;
}

function vyberKand(r, kand, n) {
  // rovnoměrný výběr včetně krajních kandidátů: při málo hráčích tak stanoviště stojí co nejdál od sebe
  const xs = kand.slice().sort((a, b) => a - b), M = xs.length;
  if (M <= n) return xs;
  const out = []; let last = -1;
  for (let k = 0; k < n; k++) {
    let i = n === 1 ? Math.round((M - 1) / 2) : Math.round(k * (M - 1) / (n - 1) + (k > 0 && k < n - 1 ? (r() - 0.5) * 0.5 * (M - 1) / (n - 1) : 0));
    i = Math.max(i, last + 1); i = Math.min(i, M - (n - k));
    out.push(xs[i]); last = i;
  }
  return out;
}

const PLO = 3.6;                       // poloměr rovné plošiny pod zvířetem (test chce ±3,5 u)
function plosina(h, x, bl) {
  const core = PLO, y0 = Math.max(MIN_Y + 4, heightAt(h, x));
  const c0 = Math.max(0, Math.floor((x - core - bl) / DX)), c1 = Math.min(N - 1, Math.ceil((x + core + bl) / DX));
  for (let i = c0; i <= c1; i++) {
    const d = Math.abs(i * DX - x);
    if (d <= core) h[i] = y0;
    else if (d < core + bl) h[i] = y0 + (h[i] - y0) * sm((d - core) / bl);
  }
}

// ---- zdi ----
function hEfektivni(h, zdi) {
  const e = Float32Array.from(h);
  for (const w of zdi) {
    const base = w.y !== undefined ? w.y : heightAt(h, w.x + w.sloupce.length * 1.5);
    for (let c = 0; c < w.sloupce.length; c++) {
      const top = base + 3 * w.sloupce[c].length;
      const i0 = Math.ceil((w.x + 3 * c) / DX), i1 = Math.floor((w.x + 3 * c + 3) / DX);
      for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) if (e[i] < top) e[i] = top;
    }
  }
  return e;
}

function rozsah(h, x0, x1) {
  let lo = 1e9, hi = -1e9;
  for (let i = Math.max(0, Math.floor(x0 / DX)); i <= Math.min(N - 1, Math.ceil(x1 / DX)); i++) { lo = Math.min(lo, h[i]); hi = Math.max(hi, h[i]); }
  return hi - lo;
}

function vzdalenostInt(m, a, b) { return m < a ? a - m : m > b ? m - b : 0; }

// ---- zdi stojí na rovné polici: pod sloupci (a ZED_PAD u z každé strany) je terén rovný, polici obepínají hladká ramena ----
const ZED_PAD = 1.4;            // rovná police navíc z každé strany (hra staví sloupce o ±0,3 u šířeji)
const ZED_SKL = 1.75;           // nejvyšší sklon ramen police (pod MAX_SLOPE)
// plán police pro zeď v x šířky w: {base, bl, a, b, nuc} nebo null (příliš členité místo, kolize se stanovišti/zakázaným pásmem/jinou zdí)
function zedMisto(st, x, w, maxd) {
  if (x < 3 + ZED_PAD || x + w > W - 3 - ZED_PAD) return null;
  const a = x - ZED_PAD, b = x + w + ZED_PAD, i0 = Math.max(0, Math.floor(a / DX)), i1 = Math.min(N - 1, Math.ceil(b / DX));
  let lo = 1e9, hi = -1e9;
  for (let i = i0; i <= i1; i++) { if (st.h[i] < lo) lo = st.h[i]; if (st.h[i] > hi) hi = st.h[i]; }
  if (hi - lo > maxd) return null;
  const base = (lo + hi) / 2;
  for (let bl = hi - lo <= 0.25 ? 0.5 : 1.5; bl <= 6.01; bl += 0.5) {   // na rovině stačí krátká ramena
    const za = a - bl, zb = b + bl;
    if (za < 1 || zb > W - 1) return null;
    if (st.mista.some((m) => vzdalenostInt(m.x, za, zb) < PLO + 0.4)) continue;
    if (st.zakaz.some((z) => za < z[1] && zb > z[0])) continue;
    if (st.zdi.some((q) => q.zona && za < q.zona[1] && zb > q.zona[0])) continue;
    let sl = 0;
    const j0 = Math.max(0, Math.floor(za / DX)), j1 = Math.min(N - 2, Math.ceil(zb / DX));
    let pv = null;
    for (let i = j0; i <= j1 + 1 && i < N; i++) {
      const xx = i * DX; let v;
      if (xx >= a && xx <= b) v = base;
      else { const d = xx < a ? a - xx : xx - b; v = d >= bl ? st.h[i] : base + (st.h[i] - base) * sm(d / bl); }
      if (pv !== null) { const q = Math.abs(v - pv) / DX; if (q > sl) sl = q; }
      pv = v;
    }
    // sklon se měří jen na ramenech; původní terén tam může být strmější (pak se nezhoršuje)
    let sl0 = 0; for (let i = j0; i <= j1; i++) { const q = Math.abs(st.h[i + 1] - st.h[i]) / DX; if (q > sl0) sl0 = q; }
    if (sl <= Math.max(ZED_SKL, Math.min(sl0 + 0.05, 2.05))) return { base, bl, a, b, za, zb };
  }
  return null;
}

function najdiZed(r, st, lo, hi, sirka, cl, rz) {
  cl = cl || 7; rz = rz || 3;
  for (let t = 0; t < 40; t++) {
    if (hi - lo < sirka) return null;
    const x = lo + r() * (hi - lo - sirka);
    if (x < 3 || x + sirka > W - 3) continue;
    if (st.mista.some((m) => vzdalenostInt(m.x, x, x + sirka) < cl - 0.001)) continue;
    if (st.zdi.some((w) => x < w.x + 3 * w.sloupce.length + 3 && x + sirka > w.x - 3)) continue;
    if (st.zakaz.some((z) => x < z[1] && x + sirka > z[0])) continue;
    if (zedMisto(st, x, sirka, rz) === null) continue;
    return x;
  }
  return null;
}

// postaví zeď na polici (plán se spočítá znovu nad aktuálním terénem); vrací zeď nebo null
function postavZed(st, x, cols, vys, led, exact, maxd) {
  const pl = zedMisto(st, x, cols * 3, maxd || 6);
  if (!pl) return null;
  const { base, bl, a, b } = pl;
  for (let i = Math.max(0, Math.floor((a - bl) / DX)); i <= Math.min(N - 1, Math.ceil((b + bl) / DX)); i++) {
    const xx = i * DX;
    if (xx >= a && xx <= b) st.h[i] = base;
    else { const d = xx < a ? a - xx : xx - b; if (d < bl) st.h[i] = base + (st.h[i] - base) * sm(d / bl); }
    if (st.pevny[i] > st.h[i]) st.pevny[i] = st.h[i];
  }
  const sl = [];
  for (let c = 0; c < cols; c++) {
    const col = [];
    const hh = vys - (!exact && (c === 0 || c === cols - 1) ? (st.r() < 0.4 ? 1 : 0) : 0);
    for (let k = 0; k < Math.max(1, hh); k++) col.push(led > st.r() ? 'l' : 's');
    sl.push(col);
  }
  const w = { x, y: base, sloupce: sl, zona: [pl.za, pl.zb] };
  st.zdi.push(w);
  return w;
}

// ---- balistika pro kontrolu férovosti (bez větru, volitelně axWind) ----
const DT = 0.03;
function letSim(he, prek, mista, self, a, v, g, ax) {
  const ca = Math.cos(a), sa = Math.sin(a), s = mista[self];
  const x0 = s.x + ca * SLING_X, y0 = s.y + SLING_Y + sa * 0.5;
  const vx = ca * v, vy = sa * v, n = mista.length;
  const dt = Math.min(DT, 0.6 / v);
  for (let t = dt; t < 9; t += dt) {
    const x = x0 + vx * t + 0.5 * ax * t * t, y = y0 + vy * t - 0.5 * g * t * t;
    if (x < 0 || x > W || y < 0) return -1;
    for (let j = 0; j < n; j++) {
      if (j === self) continue;
      const m = mista[j], dx = x - m.x;
      if (dx > BODY_R || dx < -BODY_R) continue;
      const dy = y - (m.y + BODY_CY);
      if (dx * dx + dy * dy < BODY_R * BODY_R) return j;
    }
    const f = x / DX; let i = f | 0; if (i >= N - 1) i = N - 2;
    const gy = he[i] + (he[i + 1] - he[i]) * (f - i);
    if (y <= gy) {
      for (let j = 0; j < n; j++) {
        if (j === self) continue;
        const m = mista[j], dx = x - m.x, dy = y - m.y;
        if (dx * dx + dy * dy < 9) return j;
      }
      return -1;
    }
    for (let k = 0; k < prek.length; k++) {
      const q = prek[k];
      if (x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1) return -1;
    }
  }
  return -1;
}

function prekazky(objekty) {
  const o = [];
  (objekty || []).forEach((q) => {
    if (q.typ === 'smrk') o.push(q.kmen);
    else if (q.typ === 'chalupa') { // střecha po vodorovných pásech (pás je uvnitř trojúhelníku, tedy mírně shovívavě), komín
      const s0 = q.strecha[0], s1 = q.strecha[1], s2 = q.strecha[2], H = s1[1] - s0[1], k = 6;
      for (let i = 0; i < k; i++) {
        const yb = s0[1] + H * i / k, yt = s0[1] + H * (i + 1) / k, t = (i + 1) / k;
        o.push({ x0: s0[0] + (s1[0] - s0[0]) * t, x1: s2[0] + (s1[0] - s2[0]) * t, y0: yb, y1: yt });
      }
      o.push({ x0: q.komin.x0, x1: q.komin.x1, y0: q.komin.y0, y1: q.komin.y1 });
    }
  });
  return o;
}

function ploche(he, prek, mista, g, v0, v1, ax) {
  const out = [], seen = {};
  const ord = mista.map((m, i) => i).sort((a, b) => mista[a].x - mista[b].x), rk = [];
  ord.forEach((i, k) => { rk[i] = k; });
  for (let i = 0; i < mista.length; i++) {
    for (let d = 0; d <= 12; d += 4) for (let sd = 0; sd < 2; sd++) {
      const a = (sd ? 180 - d : d) * Math.PI / 180;
      for (let k = 0; k < 11; k++) {
        const p = 0.2 + 0.08 * k;
        const j = letSim(he, prek, mista, i, a, v0 + p * (v1 - v0), g, ax);
        if (j >= 0 && !seen[i * 16 + j]) { seen[i * 16 + j] = 1; out.push([i, j]); }
      }
    }
  }
  return out;
}

// ---- přímá viditelnost mezi místy (LOS): pevné překážky + okraje terénu ----
const LOS_M = 1.5, LOS_E = 3, LOS_K = 0.25, TAN12 = Math.tan(12 * Math.PI / 180);
function losTvar(objekty) {
  const kmeny = [], strany = [];
  (objekty || []).forEach((o) => {
    if (o.typ === 'smrk') kmeny.push([o.kmen.x0, o.kmen.x1, o.kmen.y1]);
    else if (o.typ === 'chalupa') {
      for (let k = 0; k < o.strecha.length - 1; k++) strany.push([o.strecha[k][0], o.strecha[k][1], o.strecha[k + 1][0], o.strecha[k + 1][1]]);
      kmeny.push([o.komin.x0, o.komin.x1, o.komin.y1]);
    }
  });
  return { kmeny, strany };
}
function losVrch(he, T, x) {
  const f = x / DX; let i = f | 0; if (i >= N - 1) i = N - 2; if (i < 0) i = 0;
  let y = he[i] + (he[i + 1] - he[i]) * (f - i);
  for (let k = 0; k < T.kmeny.length; k++) { const q = T.kmeny[k]; if (x >= q[0] && x <= q[1] && q[2] > y) y = q[2]; }
  for (let k = 0; k < T.strany.length; k++) {
    const q = T.strany[k], xa = Math.min(q[0], q[2]), xb = Math.max(q[0], q[2]);
    if (x >= xa && x <= xb && xb > xa) { const t = (x - q[0]) / (q[2] - q[0]); const yy = q[1] + (q[3] - q[1]) * t; if (yy > y) y = yy; }
  }
  return y;
}
// přímka od praku střelce k těžišti cíle: y(x)
function losPrimka(a, b) {
  const d = b.x > a.x ? 1 : -1, x0 = a.x + d * SLING_X, y0 = a.y + SLING_Y, x1 = b.x, y1 = b.y + BODY_CY;
  const k = Math.abs(x1 - x0) < 1e-6 ? 0 : (y1 - y0) / (x1 - x0);
  return (x) => y0 + k * (x - x0);
}
// o kolik nejvíc překážka vyčnívá nad přímkou (mimo 3 u u zvířat); < LOS_M = vidí se
function losMarze(he, T, a, b) {
  const lo = Math.min(a.x, b.x) + LOS_E, hi = Math.max(a.x, b.x) - LOS_E;
  if (hi <= lo) return -99;
  const yl = losPrimka(a, b);
  let best = -1e9;
  for (let x = lo; x <= hi + 1e-9; x += LOS_K) { const m = losVrch(he, T, x) - yl(x); if (m > best) best = m; }
  return best;
}
// sousedé (v pořadí podle x) bližší než 22 u: potřebují skutečnou překážku – aspoň 1,5 u nad přímkami z praků,
// 3 u nad přímkou mezi středy těl a 6,5 u nad chodidly nižšího zvířete (plochá rána zablokovaná, lob možný)
const STRIKT_D = 22, STRIKT_M = 3, STRIKT_H = 6.5;
function jeSous(mista, a, b) {
  if (Math.abs(a.x - b.x) >= STRIKT_D) return false;
  const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
  return !mista.some((m) => m !== a && m !== b && m.x > lo && m.x < hi);
}
// přímka mezi středy těl obou zvířat
function losStredy(a, b) {
  const y0 = a.y + BODY_CY, y1 = b.y + BODY_CY, dx = b.x - a.x;
  return (x) => y0 + (Math.abs(dx) < 1e-6 ? 0 : (y1 - y0) * (x - a.x) / dx);
}
function losStrikt(he, T, a, b) {
  const lo = Math.min(a.x, b.x) + LOS_E, hi = Math.max(a.x, b.x) - LOS_E;
  if (hi <= lo) return -99;
  const f1 = losPrimka(a, b), f2 = losPrimka(b, a), cl = losStredy(a, b), hd = Math.min(a.y, b.y) + STRIKT_H;
  let best = -1e9;
  for (let x = lo; x <= hi + 1e-9; x += LOS_K) {
    const top = losVrch(he, T, x);
    const m = Math.min(top - Math.max(f1(x), f2(x)) - LOS_M, top - cl(x) - STRIKT_M, top - hd);
    if (m > best) best = m;
  }
  return best;
}
function losPary(he, T, mista) {
  const out = [];
  for (let i = 0; i < mista.length; i++) for (let j = i + 1; j < mista.length; j++) {
    const a = mista[i], b = mista[j];
    if (jeSous(mista, a, b)) { if (losStrikt(he, T, a, b) < 0) out.push([i, j]); }
    else if (losMarze(he, T, a, b) < LOS_M || losMarze(he, T, b, a) < LOS_M) out.push([i, j]);
  }
  return out;
}
// veřejné: seznam dvojic míst, mezi nimiž je volná přímá střelecká linie
export function losNeprekryte(u) {
  const he = hEfektivni(u.h, u.zdi || []);
  return losPary(he, losTvar(u.objekty), u.mista);
}

// lob (20–160°) ze místa m dopadne do tol u od x cíle? (terén, zdi, kmeny, střechy)
function dopadne(he, T, m, cx, tol) {
  for (let ad = 20; ad <= 160; ad += 4) {
    const a = ad * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    for (let k = 0; k < 10; k++) {
      const v = 18 + k * 60 / 9, x0 = m.x + ca * SLING_X, y0 = m.y + SLING_Y + sa * 0.5, dt = Math.min(0.04, 1.0 / v);
      for (let tt = dt; tt < 9; tt += dt) {
        const x = x0 + ca * v * tt, y = y0 + sa * v * tt - 0.5 * G * tt * tt;
        if (x < 0 || x > W || y < 0) break;
        if (tt > 0.1 && y <= losVrch(he, T, x)) { if (Math.abs(x - cx) < tol) return true; break; }
      }
    }
  }
  return false;
}

// Kontrola férovosti. Vrací {zasahy:[[j..]..], ploche:[[i,j]..], potreba, ok}
export function overFer(u, o) {
  o = o || {};
  const g = o.g || G, v0 = o.v0 || 18, v1 = o.v1 || 78, ax = o.axWind || 0;
  const he = hEfektivni(u.h, u.zdi || []), prek = prekazky(u.objekty), mista = u.mista, n = mista.length;
  const potreba = o.potreba || (n >= 3 ? 2 : 1);
  const zasahy = [];
  for (let i = 0; i < n; i++) {
    const set = [];
    outer: for (let ad = 10; ad <= 170; ad += 4) {
      const a = ad * Math.PI / 180;
      for (let k = 0; k < 11; k++) {
        const j = letSim(he, prek, mista, i, a, v0 + (0.2 + 0.08 * k) * (v1 - v0), g, ax);
        if (j >= 0 && set.indexOf(j) < 0) { set.push(j); if (o.rychle && set.length >= potreba) break outer; }
      }
    }
    zasahy.push(set);
  }
  const pl = ploche(he, prek, mista, g, v0, v1, ax);
  return { zasahy, ploche: pl, potreba, ok: pl.length === 0 && zasahy.every((s) => s.length >= potreba) };
}


// ---- opravy přímé viditelnosti: hrbolky v terénu a zdi ----
const WCAP = [2, 3, 3, 4, 4, 5, 4, 6, 4, 4];   // nejvíc zdí podle úrovně
const HSL = 1.87, CORE = 3.2, HENV = 6;                                // sklon hrbolku (pod MAX_SLOPE)

// nejvyšší povolená výška terénu v x, aby se nedotkla plošin míst (a zakázaných pásů)
let HRB_MAXSL = 1e9, KUPY_STRME = false;   // KUPY_STRME: stupňovitý stromek (úr. 10) smí mít strmé hrbolky   // nejstrmější povolený kopeček (mimo úrovně 6 a 10 nad 71° ne)
let HMAX = null; // strop pro hrbolky: funkce x -> výška (úroveň 4 hlídá výšku vrcholů hor)
function hrbPovol(mista, zak, x, h, he, slack) {
  const core = he ? CORE + 0.45 : CORE;
  he = he || HENV; slack = slack || 0;
  for (let k = 0; k < zak.length; k++) if (x > zak[k][0] && x < zak[k][1]) return -1e9;
  let a = 1e9;
  for (let k = 0; k < mista.length; k++) { const m = mista[k], d = Math.abs(x - m.x), v = m.y + (d > 2.5 ? slack : 0) + he * Math.max(0, d - core); if (v < a) a = v; }
  a = h ? Math.max(a, heightAt(h, x)) : a;
  if (HMAX) { const m = HMAX(x); if (a > m) a = Math.max(m, h ? heightAt(h, x) : 0); }
  return a;
}

// požadovaná výška terénu v x pro dvojici (obě střelecké linie s rezervou; sousedé navíc 3 u nad středy a 6,5 u nad chodidly)
function hrbPotreba(a, b, x, lift, strikt) {
  const f1 = losPrimka(a, b), f2 = losPrimka(b, a);
  let y = Math.max(f1(x), f2(x)) + LOS_M + 0.3;
  if (strikt) y = Math.max(y, losStredy(a, b)(x) + STRIKT_M + 0.3, Math.min(a.y, b.y) + STRIKT_H + 0.1);
  return y + (lift || 0);
}

// nejlepší poloha hrbolku mezi a a b (bs > 0 = vejde se)
function hrbHledej(mista, zak, a, b, lift, strikt, h) {
  const pw = 0.9, lo = a.x + LOS_E + pw, hi = b.x - LOS_E - pw;
  let bx = null, bs = 0;
  for (let x = lo; x <= hi + 1e-9; x += 0.5) {
    let sl = 1e9;
    for (let z = x - pw; z <= x + pw + 1e-9; z += 0.75) sl = Math.min(sl, hrbPovol(mista, zak, z, h) - hrbPotreba(a, b, z, lift, strikt));
    if (sl > bs) { bs = sl; bx = x; }
  }
  return { bx, bs };
}

// ---- zaoblené kopečky (sněhové návěje) = kupy, viz kupaV ----
const KSM = 0.6;                       // druhá diference, nad kterou se lom při doladění rozmaže
const KSL = [Math.tan(55 * Math.PI / 180), Math.tan(63 * Math.PI / 180), Math.tan(71 * Math.PI / 180)];
export const HRB_STAT = { n: 0, st: [0, 0, 0, 0], selhalo: 0 };   // kopečky podle strmosti (0 = do 55°)
// lichoběžníkový průběh sklonu: sklon plynule naběhne, je téměř stálý a plynule doběhne (max. sklon = 1,33 × průměr)
const KEA = 0.2, KEV = 1 / (1 - KEA);
function kease(t) {
  if (t <= 0) return 0; if (t >= 1) return 1;
  if (t < KEA) return KEV * t * t / (2 * KEA);
  if (t > 1 - KEA) { const u = 1 - t; return 1 - KEV * u * u / (2 * KEA); }
  return KEV * KEA / 2 + KEV * (t - KEA);
}

// kopeček = kupa (kruhová kopule s plochým vrškem ±KPW, bok se sklonem K.s) položená přes terén: max(h, kupa) na souvislém úseku kolem středu
const KPW = 0.9;
function kopecFit(h, pov, bx, T, K) {
  const q = { x0: bx - KPW, x1: bx + KPW, T, k: K.k, s: K.s, p: K.p }, ic = Math.round(bx / DX);
  if (ic < 1 || ic > N - 2) return null;
  let i0 = ic, i1 = ic;
  while (i0 > 0 && kupaV((i0 - 1) * DX, q) > h[i0 - 1]) i0--;
  while (i1 < N - 1 && kupaV((i1 + 1) * DX, q) > h[i1 + 1]) i1++;
  if (i0 === 0 || i1 === N - 1 || (KUPY_STRME && (i1 - i0) * DX > 20)) return null;   // na stromku jen malé návěje (±10 u)
  for (let i = i0; i <= i1; i++) { const v = kupaV(i * DX, q); if (v > h[i] + 0.05 && v > pov[i]) return null; }
  return Object.assign(q, { x: bx, i0, i1, sl: K.s, g: K.g });
}

function kopecPov(st, zak) {
  const pov = new Float32Array(N);
  for (let i = 0; i < N; i++) pov[i] = hrbPovol(st.mista, zak, i * DX, st.h, 14, 0.15);
  for (const w of st.zdi) { // pod zdí a jejími rameny se terén nezvedá
    const a = w.x - 6, b = w.x + 3 * w.sloupce.length + 6;
    for (let i = Math.max(0, Math.floor(a / DX)); i <= Math.min(N - 1, Math.ceil(b / DX)); i++) pov[i] = st.h[i];
  }
  return pov;
}

function kopecVyber(st, zak, kand) {
  const pov = kopecPov(st, zak);
  let best = null;
  for (let k = 0; k < kand.length; k++) {
    const q = kand[k];
    let cr = true;
    for (let z = q.x - KPW; z <= q.x + KPW + 1e-9; z += DX) if (pov[Math.round(z / DX)] < q.T) { cr = false; break; }
    if (!cr || q.T <= heightAt(st.h, q.x) + 0.02) continue;
    const KK = HRB_MAXSL > 10 && KUPY_STRME ? KUPY_S : KUPY;
    if (!KUPY_STRME && !kopecFit(st.h, pov, q.x, q.T, KK[KK.length - 1])) continue;   // nevejde se ani nejužší kupa (mírnější jsou všude vyšší)
    for (let t = 0; t < KK.length; t++) {
      const sc = -KK[t].g * 0.5 - q.pen;
      if (best && sc <= best.sc) break;
      const f = kopecFit(st.h, pov, q.x, q.T, KK[t]);
      if (f && f.sl <= HRB_MAXSL) { f.sc = sc; f.pov = pov; f.pen = q.pen; best = f; break; }
    }
  }
  if (best && HRB_MAXSL > 10 && KUPY_STRME) best.sc = -best.sl * 30 + 2 - (best.pen || 0);
  if (HRB_MAXSL > 10 && KUPY_STRME) for (let k = 0; k < kand.length; k++) { // úr. 6, 10: hrbolek přidaný na stávající (stupňovitý) terén
    const q = kand[k], A = q.T - heightAt(st.h, q.x) + 0.1;
    if (A <= 0.1) continue;
    for (let R = 3; R <= 10.01; R += R < 6 ? 1.5 : 2) {
      const f = kopecFit1(st.h, pov, q.x, A, R);
      if (f) { const sc = -f.sl * 30 + R * 0.4 - q.pen; if (!best || sc > best.sc) { f.sc = sc; f.pov = pov; best = f; } }
    }
  }
  if (best) best.stg = best.sl <= KSL[0] ? 0 : best.sl <= KSL[1] ? 1 : best.sl <= KSL[2] ? 2 : 3;
  return best;
}
const KPC1 = 1.4;
const bump1 = (d, R) => (d <= KPC1 ? 1 : d >= R ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * (d - KPC1) / (R - KPC1)));
function kopecFit1(h, pov, bx, A, R) {
  const i0 = Math.ceil((bx - R) / DX), i1 = Math.floor((bx + R) / DX);
  if (i0 < 1 || i1 > N - 2) return null;
  let sl = 0, pv = 0;
  for (let i = i0; i <= i1; i++) {
    const a = A * bump1(Math.abs(i * DX - bx), R), v = h[i] + a;
    if (a > 0.05 && v > pov[i]) return null;
    if (i > i0) { const s = Math.abs(v - pv) / DX; if (s > sl) sl = s; }
    pv = v;
  }
  return { mode: 1, x: bx, A, R, i0, i1, sl, k: KD, s: 1, x0: bx, x1: bx, T: 0 };
}

function kopecPostav(st, b) {
  const h = st.h;
  let zmena = 0;
  if (b.mode !== 1) oznacUzkou(b);
  for (let i = b.i0; i <= b.i1; i++) { const v = b.mode === 1 ? h[i] + b.A * bump1(Math.abs(i * DX - b.x), b.R) : Math.max(h[i], kupaV(i * DX, b)); if (v - h[i] > zmena) zmena = v - h[i]; h[i] = v; }
  // doladění: ostré lomy na styku boku kupy s terénem (údolíčka) se rozmažou (vrchol a stojiště zdí se nemění)
  const j0 = Math.max(2, b.i0 - 3), j1 = Math.min(N - 3, b.i1 + 3);
  const zam = (x) => Math.abs(x - b.x) <= KPW + 0.2 || st.zdi.some((w) => x > w.x - 2.5 && x < w.x + 3 * w.sloupce.length + 2.5) || st.mista.some((m) => Math.abs(x - m.x) <= PIN_R + 0.2);
  for (let pass = 0; pass < 8; pass++) {
    for (let i = j0; i <= j1; i++) {
      const c2 = h[i - 1] - 2 * h[i] + h[i + 1];
      if (c2 > -KSM && c2 < KSM) continue;
      const x = i * DX;
      if (zam(x)) continue;
      let v = h[i] + c2 * 0.3;
      const lim = Math.max(b.pov[i], h[i]);
      if (v > lim) v = lim;
      if (v < st.pevny[i]) v = st.pevny[i];
      h[i] = v;
    }
  }
  if (zmena < 0.3) return;
  HRB_STAT.n++; HRB_STAT.st[b.stg]++;
  st.hrb.n++; st.hrb.st[b.stg]++;
}

function hrbolek(st, a, b, zak, lift) {
  const pw = 0.9, strikt = jeSous(st.mista, a, b);
  const lo = a.x + LOS_E + pw, hi = b.x - LOS_E - pw, mid = (a.x + b.x) / 2, kand = [];
  for (let x = lo; x <= hi + 1e-9; x += (hi - lo > 30 ? 1.5 : 0.75)) {
    let T = 0;
    for (let z = x - pw; z <= x + pw + 1e-9; z += 0.45) T = Math.max(T, hrbPotreba(a, b, z, lift, strikt));
    kand.push({ x, T, pen: Math.abs(x - mid) * 0.05 });
  }
  const best = kopecVyber(st, zak, kand);
  if (!best) { HRB_STAT.selhalo++; st.hrb.selhalo++; return false; }
  kopecPostav(st, best);
  return true;
}

// okraj těsně před střelcem: zakryje ploché střely (do 12°) ze střelce `sh` směrem `dir` (+1/-1) – zaoblený kopeček
function okraj(st, sh, dir, zak, extra) {
  const kand = [];
  for (let d = 3.4; d <= 14; d += 0.4) {
    const x = sh.x + dir * d;
    if (x < 1 || x > W - 1) break;
    kand.push({ x, T: sh.y + SLING_Y + TAN12 * (d - SLING_X) + 1.0 + extra, pen: d * 0.15 });
  }
  const best = kopecVyber(st, zak, kand);
  if (!best) return false;
  kopecPostav(st, best);
  return true;
}

// kolik bloků musí zeď v x mít, aby zakryla linie páru (obě směry) – lokální minimum přímky přes půdorys
function zedBloky(he, T, a, b, x, cols, base, strikt) {
  const f1 = losPrimka(a, b), f2 = losPrimka(b, a), cl = losStredy(a, b);
  let m1 = 1e9, m2 = 1e9, m3 = 1e9;
  for (let z = x; z <= x + cols * 3 + 1e-9; z += 0.25) { m1 = Math.min(m1, f1(z)); m2 = Math.min(m2, f2(z)); m3 = Math.min(m3, cl(z)); }
  let need = Math.max(m1, m2) + LOS_M + 0.15 - base;
  if (strikt) need = Math.max(need, m3 + STRIKT_M + 0.15 - base, Math.min(a.y, b.y) + STRIKT_H + 0.15 - base);
  return Math.max(1, Math.ceil(need / 3));
}

// zeď (nebo zvýšení stávající) mezi místy a,b: potrY = minimální výška vrcholu pro ploché střely
function zedProPar(st, a, b, potrY, cap, led) {
  const xa = Math.min(a.x, b.x), xb = Math.max(a.x, b.x);
  const T = losTvar(st.objekty), he = hEfektivni(st.h, st.zdi);
  const mezi = st.zdi.filter((w) => w.x + 1.5 * w.sloupce.length > xa && w.x + 1.5 * w.sloupce.length < xb);
  if (mezi.length) {
    // zvyš nejvhodnější stávající zeď o potřebný počet bloků
    let w = mezi[0], bw = 99;
    mezi.forEach((q) => { const bl = zedBloky(he, T, a, b, q.x, q.sloupce.length, q.y, jeSous(st.mista, a, b)); if (bl < bw) { bw = bl; w = q; } });
    const cil = Math.max(bw, Math.ceil((potrY - w.y) / 3));
    if (w.sloupce[0].length >= Math.min(7, cil)) { if (cil <= w.sloupce[0].length) return true; }
    if (cil > 7) { if (w.sloupce[0].length >= 7) return false; }
    w.sloupce.forEach((col) => { while (col.length < Math.min(7, cil)) col.push('s'); });
    return cil <= 7;
  }
  if (st.zdi.length >= cap) return false;
  const cols = 1;
  let best = null;
  for (let x = xa + 4.7; x <= xb - 4.7 - cols * 3 + 1e-9; x += 0.5) {
    if (x < 3 || x + cols * 3 > W - 3) continue;
    if (st.mista.some((m) => vzdalenostInt(m.x, x, x + cols * 3) < 5.5)) continue;
    const pl = zedMisto(st, x, cols * 3, 5);
    if (!pl) continue;
    const bl = Math.max(zedBloky(he, T, a, b, x, cols, pl.base, jeSous(st.mista, a, b)), Math.ceil((potrY - pl.base) / 3));
    const sc = bl * 10 + Math.abs(x + 1.5 - (xa + xb) / 2) * 0.1;
    if (!best || sc < best.sc) best = { x, bl, sc };
  }
  if (!best || best.bl > 7) return false;
  return !!postavZed(st, best.x, cols, best.bl, led, true, 5);
}

// ---- jeden pokus o úroveň ----
// ---- ploché sloty pro dekorace ----
// Hotové ploché úseky terénu pro umístění dekorací (domek, sněhulák, stromky…). Vznikají z konečného terénu a jsou deterministické.
function najdiSloty(h, mista, zdi, objekty, B) {
  const ok = new Uint8Array(N).fill(1), zak = (a, b) => { for (let i = Math.max(0, Math.floor(a / DX)); i <= Math.min(N - 1, Math.ceil(b / DX)); i++) ok[i] = 0; };
  zak(0, 3); zak(W - 3, W);
  mista.forEach((m) => zak(m.x - PLO - 0.6, m.x + PLO + 0.6));          // plošiny hráčů
  zdi.forEach((w) => zak(w.zona ? w.zona[0] : w.x - 3, w.zona ? w.zona[1] : w.x + 3 * w.sloupce.length + 3)); // police zdí
  objekty.forEach((q) => {
    if (q.typ === 'smrk') zak(q.kmen.x0 - 1.5, q.kmen.x1 + 1.5);
    else if (q.typ === 'rybnik') zak(q.x0 - 1.5, q.x1 + 1.5);
    else if (q.typ === 'chalupa') zak(q.x - q.w / 2 - 4, q.x + q.w / 2 + 4);
    else if (q.typ === 'strom') zak(q.kmen[0] - 3, q.kmen[2] + 3);
  });
  if (B.led) B.led.forEach((l) => zak(l[0] - 1.5, l[1] + 1.5));
  const R = Math.round(9 / DX);
  for (let i = 0; i < N; i++) { // vrcholy: nejvyšší místo v okolí ±9 u (nejvýš 1 u pod ním)
    let mx = -1e9; for (let j = Math.max(0, i - R); j <= Math.min(N - 1, i + R); j += 3) if (h[j] > mx) mx = h[j];
    if (h[i] > mx - 1) ok[i] = 0;
  }
  const out = [], need = Math.ceil(5 / DX);
  for (let i = 0; i < N;) {
    if (!ok[i]) { i++; continue; }
    let lo = h[i], hi = h[i], j = i;
    while (j + 1 < N && ok[j + 1] && Math.max(hi, h[j + 1]) - Math.min(lo, h[j + 1]) <= 0.45) { j++; lo = Math.min(lo, h[j]); hi = Math.max(hi, h[j]); }
    if (j - i >= need) {
      const x0 = i * DX, x1 = j * DX; let sy = 0; for (let k = i; k <= j; k++) sy += h[k];
      out.push({ typ: 'rovina', x0, x1, x: (x0 + x1) / 2, w: x1 - x0, y: sy / (j - i + 1) });
      i = j + 1;
    } else i++;
  }
  // zvláštní sloty: střecha pod domkem a polička pro sněhuláka
  objekty.forEach((q) => {
    if (q.typ === 'chalupa') out.push({ typ: 'chalupa', x0: q.x - q.w / 2, x1: q.x + q.w / 2, x: q.x, w: q.w, y: heightAt(h, q.x) });
  });
  if (B.pond) {
    const P = B.pond, e = P.vl ? P.xl - 1.5 : P.xr + 1.5, dir = P.vl ? -1 : 1;
    let x1 = e; // polička od okraje rybníka ke svahu: jen tam, kde je skutečně rovná
    while (Math.abs(x1 + dir * 0.3 - e) < 12 && Math.abs(heightAt(h, x1 + dir * 0.3) - P.bank) <= 0.3) x1 += dir * 0.3;
    const x0 = Math.min(e, x1), xe = Math.max(e, x1);
    out.push({ typ: 'sneznik', x0, x1: xe, x: (x0 + xe) / 2, w: xe - x0, y: P.bank });
  }
  return out.sort((p, q) => p.x - q.x);
}

function pokus(c, n, r, D) {
  UZKE = new Uint8Array(N);
  const B = BUILD[c - 1](r, n);
  const h = B.h;
  HMAX = null;
  HRB_MAXSL = c === 6 || c === 10 ? 1e9 : KSL[2] + 0.001;
  KUPY_STRME = c === 10 || (c === 6 && n >= 8);   // úr. 6 pro 8 hráčů: věž pro každého, oblé okraje se na úzké vrcholy nevejdou
  const sepT = n >= 8 ? 12 : 14;
  const xs = B.kand ? vyberKand(r, B.kand, n) : vyberZony(r, h, B.zony, n, sepT);
  let minGap = 1e9;
  for (let k = 1; k < xs.length; k++) minGap = Math.min(minGap, xs[k] - xs[k - 1]);
  if (!B.pevne && B.relax !== false && !B.bezPlosiny) {
    const bl = clamp(minGap - 2 * PLO - 2, 0.8, 5);
    const y0s = xs.map((x) => Math.max(MIN_Y + 4, heightAt(h, x)));
    xs.forEach((x) => plosina(h, x, bl));
    relax(h, MAX_SLOPE, 20);
    // relax může okraj plošiny o málo posunout: jádro se vrátí na přesnou rovinu
    xs.forEach((x, k) => { for (let i = Math.max(0, Math.ceil((x - PLO - 0.4) / DX)); i <= Math.min(N - 1, Math.floor((x + PLO + 0.4) / DX)); i++) h[i] = y0s[k]; });
  }
  if (c === 10) xs.forEach((x) => { // vlnitá země u stromku: pod zvířetem rovina
    const y0 = heightAt(h, x); plosina(h, x, 2.5);
    for (let i = Math.max(0, Math.ceil((x - PLO - 0.4) / DX)); i <= Math.min(N - 1, Math.floor((x + PLO + 0.4) / DX)); i++) h[i] = Math.max(MIN_Y + 4, y0);
  });          // vlnitá země u stromku: pod zvířetem rovina
  if (!B.pevne && !B.bezZaobleni && c !== 6 && c !== 10 && c !== 2) {
    const ch = xs.map((x) => [x - 6.5 - (B.relax === false ? 0 : 0), x + 6.5]).concat(B.led ? B.led.map((l) => [l[0] - 6, l[1] + 6]) : [], (B.zakaz || []));
    zaoblVrcholy(h, ch, c === 4 ? 30 : 80);
  }
  if (B.led && B.ledY !== undefined) for (let i = 0; i < N; i++) { const x = i * DX; if (x >= B.led[0][0] && x <= B.led[0][1]) h[i] = B.ledY; }
  const pevny = B.pev ? B.pev(h) : new Float32Array(N).fill(MIN_Y);
  for (let i = 0; i < N; i++) { if (pevny[i] < MIN_Y) pevny[i] = MIN_Y; if (h[i] < pevny[i]) h[i] = pevny[i]; if (h[i] < MIN_Y) h[i] = MIN_Y; }
  const mista = xs.map((x) => ({ x, y: heightAt(h, x), vpravo: true }));
  mista.forEach((m, i) => {
    let s = 0; mista.forEach((q, j) => { if (j !== i) s += q.x; });
    m.vpravo = m.x < s / Math.max(1, n - 1);
  });
  const st = { h, pevny, mista, zdi: [], zakaz: (B.zakaz || []).slice(), r, objekty: (B.objekty || []).slice(), hrb: { n: 0, st: [0, 0, 0, 0], selhalo: 0 } };
  const zak = (B.zakazH || st.zakaz).concat(B.led || [], (B.cileFix || []).filter((q) => q.typ !== 'hvezda' && q.typ !== 'banka').map((q) => [q.x - 4, q.x + 4]));
  // hrbolky mezi místy: žádná přímá linie (před smrky a zdmi, aby stály na hotovém terénu)
  {
    const T0 = losTvar(B.objekty);
    const par = (p, q) => (p.x < q.x ? [p, q] : [q, p]);
    for (let kolo = 0; kolo < 3; kolo++) {
      const lp = losPary(hEfektivni(h, []), T0, mista);
      if (!lp.length) break;
      lp.sort((p, q) => Math.abs(mista[p[1]].x - mista[p[0]].x) - Math.abs(mista[q[1]].x - mista[q[0]].x));
      lp.forEach((pr) => { const ab = par(mista[pr[0]], mista[pr[1]]); hrbolek(st, ab[0], ab[1], zak, 0); });
    }
    // ploché střely, které hrbolek přeskočí: zvedat, dokud to jde
    const lift = {};
    for (let kolo = 0; kolo < 6; kolo++) {
      const pl = ploche(hEfektivni(h, []), prekazky(B.objekty), mista, G, 18, 78, 0);
      if (!pl.length) break;
      let zm = false;
      pl.forEach((pr) => {
        const key = pr[0] * 16 + pr[1];
        lift[key] = (lift[key] || 0) + 0.8;
        if (okraj(st, mista[pr[0]], mista[pr[1]].x > mista[pr[0]].x ? 1 : -1, zak, lift[key] - 0.8)) zm = true;
      });
      if (!zm) break;
    }
  }
  // zaoblení všech vypouklých míst (kupy, vrcholy hor, okraje údolí) na zakřivení kupy; plošiny, led, police a domek se nemění
  if (!KUPY_STRME) {
    const pk = new Uint8Array(N), chr = (a, b) => { for (let i = Math.max(0, Math.ceil(a / DX)); i <= Math.min(N - 1, Math.floor(b / DX)); i++) pk[i] = 1; };
    const pp = B.pinL && B.kand && B.kand.length === n;
    mista.forEach((m, k) => chr(m.x - (pp ? B.pinL[k] : PIN_R), m.x + (pp ? B.pinR[k] : PIN_R)));
    (B.led || []).forEach((l) => chr(l[0] - 0.5, l[1] + 0.5));
    if (B.pond) { chr(B.pond.xl - 8, B.pond.xl); chr(B.pond.xr, B.pond.xr + 8); }
    (B.objekty || []).forEach((o) => { if (o.typ === 'chalupa') chr(o.x - o.w / 2 - 4.6, o.x + o.w / 2 + 4.6); });
    mista.forEach((m) => oznacUsek(m.x - PIN_R - 2, m.x + PIN_R + 2));   // hrana plošiny stanoviště: jen užší zaoblení
    otevri(h, pk);
    // vrcholy hor (nad 36 u, mimo stanoviště a domek) dostanou ještě širší kopuli – žádná špice ani na přírodních horách
    if (c !== 6 && c !== 10) { // jen okolí (±16 u) vrcholů výš než 40 u, které jsou ≥ 22 u od stanoviště; jinde se nic nemění (žádné schody na hranici)
      const pk2 = new Uint8Array(N).fill(1), W8 = Math.round(8 / DX);
      for (let i = W8; i < N - W8; i++) {
        if (h[i] < 40) continue;
        let mx = true; for (let j = -W8; j <= W8; j += 2) if (h[i + j] > h[i] + 1e-6) { mx = false; break; }
        if (!mx || mista.some((m) => Math.abs(m.x - i * DX) < 22)) continue;
        for (let j = Math.max(0, i - Math.round(16 / DX)); j <= Math.min(N - 1, i + Math.round(16 / DX)); j++) pk2[j] = 0;
      }
      otevri(h, pk2, true);
    }
    for (let i = 0; i < N; i++) if (h[i] < pevny[i]) h[i] = pevny[i];
  }
  if (B.po) { const q = B.po(st); st.objekty = st.objekty.concat(q.objekty); st.zakaz = st.zakaz.concat(q.zakaz); }
  const prek = prekazky(st.objekty);
  const led = D.id === 'pevnost' ? 0.5 : D.id === 'rybnik' ? 0.3 : 0.12;
  let vady = 0;
  if (minGap < sepT - 0.01) vady += 2;

  // povinné věže (úroveň 8)
  if (B.veze) {
    [[26, 62], [98, 134]].forEach((rg) => {
      const x = najdiZed(r, st, rg[0], rg[1], 6, 7, 4.5);
      if (x !== null) postavZed(st, x, 2, 6, 1, false, 4.5);
    });
  }
  // zdi proti plochým střelám a přímé viditelnosti
  const v0 = 18, v1 = 78;
  const cap = Math.min(c === 4 && n >= 8 ? 7 : WCAP[c - 1], D.zdi[1] + 2);   // rybník pro 8: terasy jsou na kupy úzké, kryjí je ledové zdi
  const opravZdi = () => {
    for (let kolo = 0; kolo < 6; kolo++) {
      const he = hEfektivni(h, st.zdi);
      const pl = ploche(he, prek, mista, G, v0, v1, 0);
      const lp = losPary(he, losTvar(st.objekty), mista);
      if (!pl.length && !lp.length) break;
      const seen = {}, pary = [];
      pl.concat(lp).forEach((pr) => { const i = Math.min(pr[0], pr[1]), j = Math.max(pr[0], pr[1]); if (!seen[i * 16 + j]) { seen[i * 16 + j] = 1; pary.push([i, j]); } });
      pary.sort((p, q) => (Math.abs(mista[p[0]].x - mista[p[1]].x)) - (Math.abs(mista[q[0]].x - mista[q[1]].x)));
      let zmena = false;
      pary.forEach((pr) => {
        const a = mista[pr[0]], b = mista[pr[1]];
        const potr = Math.max(a.y, b.y) + SLING_Y + 1.5;
        const n0 = st.zdi.length, v00 = st.zdi.map((w) => w.sloupce[0].length).join();
        if (zedProPar(st, a, b, potr, cap, led)) {
          if (n0 !== st.zdi.length || v00 !== st.zdi.map((w) => w.sloupce[0].length).join()) zmena = true;
        }
      });
      if (!zmena) break;
    }
  };
  if (B.veze) { /* věže už stojí */ }
  opravZdi();
  // další zdi do počtu
  const cnt = Math.min(cap, D.zdi[0] + ((r() * (D.zdi[1] - D.zdi[0] + 1)) | 0));
  for (let t = 0; t < 40 && st.zdi.length < cnt; t++) {
    const k = (r() * (n - 1)) | 0, a = mista[k], b = mista[Math.min(n - 1, k + 1)];
    const lo = a.x + 7, hi = b.x - 7;
    const cols = r() < 0.4 ? 2 : 1;
    const x = najdiZed(r, st, lo, hi, cols * 3);
    if (x === null) continue;
    postavZed(st, x, cols, 1 + ((r() * 3) | 0), led);
  }
  opravZdi();
  // nejvyšší místo (úr. 3, 4, 10) je nejvíc na ráně: kryt (2 bloky) na straně, kde je většina soupeřů
  if (c === 3 || c === 4 || c === 10) {
    let hi = 0; mista.forEach((m, i) => { if (m.y > mista[hi].y) hi = i; });
    const m = mista[hi]; let nl = 0, nr = 0;
    mista.forEach((q, i) => { if (i !== hi) { if (q.x < m.x) nl++; else nr++; } });
    const dir = nr >= nl ? 1 : -1;
    const kryt = st.zdi.some((w) => { const cx = w.x + 1.5 * w.sloupce.length; return (cx - m.x) * dir > 0 && Math.abs(cx - m.x) < 12 && w.y + 3 * w.sloupce[0].length >= m.y + 5.5; });
    let hotovo = kryt;
    if (c === 10) for (let d = 4; d <= 12 && !hotovo; d += 0.25) if (heightAt(st.h, m.x + dir * d) >= m.y + 4.5) hotovo = true;   // stromek: kryje už poduška sněhu na konci patra
    if (!hotovo && st.zdi.length < cap) {
      for (let d = 6.4; d <= 11.5 && !hotovo; d += 0.5) {
        const x = dir > 0 ? m.x + d : m.x - d - 3;
        if (x < 3 || x + 3 > W - 3) continue;
        const pl = zedMisto(st, x, 3, 3.5);
        if (!pl || pl.base > m.y + 2 || pl.base < m.y - 4) continue;
        if (postavZed(st, x, 1, Math.max(2, Math.ceil((m.y + 5.7 - pl.base) / 3)), led, true, 3.5)) hotovo = true;
      }
    }
    if (!hotovo) { // okraj z terénu (zaoblený kopeček): nejvýš tolik, kolik dovolí strop a rovina u místa
      const kand = [];
      for (let d = 4.6; d <= 11.5; d += 0.5) {
        const x = m.x + dir * d, T = Math.min(m.y + 5, hrbPovol(st.mista, zak, x, st.h, 14, 0.3));
        if (T > heightAt(st.h, x) + 1.5) kand.push({ x, T, pen: d * 0.2 });
      }
      const best = kand.length ? kopecVyber(st, zak, kand) : null;
      if (best) kopecPostav(st, best);
    }
    opravZdi();
  }
  // cíle
  const he = hEfektivni(h, st.zdi);
  const cile = [];
  if (B.cileFix) {
    const volne = (B.bankaSloty || []).filter((p) => mista.every((m) => Math.abs(m.x - p[0]) >= 6.5));   // úr. 10: baňky jen tam, kde nestojí zvíře
    B.cileFix.forEach((q) => {
      if (q.typ === 'banka' && volne.length) { const p = volne.shift(); cile.push({ typ: 'banka', x: p[0], y: p[1] }); return; }
      cile.push({ typ: q.typ, x: q.x, y: q.typ === 'darek' || q.typ === 'snehulak' ? heightAt(h, q.x) : q.y });
    });
  } else {
    const pool = POOL[c - 1];
    // nanečisto stejné usazení jako ve hře (pravidla.js: usadCil ±4 u, případně police) – cíl, který by skončil nad svahem
    // nebo vrcholem kupy (rozpětí terénu pod ním > 1,5 u), se bere až nakonec
    const uu = { h, pevny, mista, led: B.led || [], objekty: st.objekty, zdi: st.zdi, cile: [] };
    const hS = Float32Array.from(h), h0S = Float32Array.from(h), pS = Float32Array.from(pevny), pozS = [], chrS = chraneneUseky(uu);
    const usad = (typ, x, uloz) => {
      if (typ === 'zvonek') return true;
      const pol = typ === 'snehulak' ? 2.0 : typ === 'stromek' ? 2.2 : 1.5;
      const hh = uloz ? hS : Float32Array.from(hS), us = usadCil(hh, { typ, x }, uu, [], pozS, 4);
      if (us.police) vyrovnaPolice(hh, uloz ? h0S : null, pS, us.x, pol, chrS);   // pevné dno (pS) se nemění, police ho neodkope
      if (uloz) { pozS.push(us.x); chrS.push([us.x - 3, us.x + 3]); }
      // rozpětí terénu pod cílem jako v inspektoru (kontrola.js minMaxTer: i krajní vzorky těsně za okrajem)
      const pw = typ === 'snehulak' ? 2.0 : 1.5, i0 = Math.max(0, Math.floor((us.x - pw) / DX)), i1 = Math.min(N - 1, Math.ceil((us.x + pw) / DX));
      let lo = 1e9, hi = -1e9; for (let i = i0; i <= i1; i++) { if (hh[i] < lo) lo = hh[i]; if (hh[i] > hi) hi = hh[i]; }
      return hi - lo <= (typ === 'snehulak' ? 1.8 : 1.5);
    };
    const vyber = (typ) => {
      let best = null; const vsechny = [];
      for (let t = 0, got = 0; t < 160 && got < 8; t++) {
        const x = rr(r, 8, W - 8);
        const pr = t < 70;   // nejdřív přísná pravidla (rovina, odstupy 8 u od stanovišť, 4 u od zdí a smrků), při nezdaru mírnější
        if (mista.some((m) => Math.abs(m.x - x) < (pr ? 8.5 : 7))) continue;
        if (st.zdi.some((w) => x > w.x - (pr ? 8 : 4.5) && x < w.x + 3 * w.sloupce.length + (pr ? 8 : 4.5))) continue;   // cíl ≥ 8 u od ledu a zdí (ne namačkané)
        if (st.objekty.some((o) => o.typ === 'smrk' && Math.abs(o.x - x) < (pr ? 7.5 : 4.5))) continue;
        if (B.vrchyVeze && B.vrchyVeze.some((q) => x > q[0] && x < q[1])) continue;                // ne na vrcholu skalní věže
        if (pr && typ !== 'zvonek' && rozptylTer(h, x, 2).rozdil > 1.2) continue;                   // cíl na zemi stojí na rovině, ne na svahu
        if (st.zakaz.some((z) => x > z[0] && x < z[1])) continue;
        if (cile.some((q) => Math.abs(q.x - x) < 10)) continue;
        let y = heightAt(h, x);
        if (typ === 'zvonek') y += 12 + r() * 6;
        if (y + (typ === 'zvonek' ? 3 : 1.2 + (CIL_V[typ] || 5)) > (c === 10 ? 83 : 62)) continue;      // celý cíl pod stuhou událostí (nad ~62 u se schová)
        if (typ !== 'zvonek' && (jeVrchol(h, x, 6, 1.2) || jeVrchol(h, x, 3, 0.4) || (pr && jeVrchol(h, x, 9, 1.5))) && (pr || t < 130)) continue;   // cíl na zemi nikdy na vrcholu
        got++;
        if (typ === 'darek') { // dárek musí jít zasáhnout lobem z aspoň dvou míst
          const Tg = losTvar(st.objekty); let kolik = 0;
          for (let q = 0; q < n && kolik < Math.min(2, n); q++) if (dopadne(he, Tg, mista[q], x, 3.3)) kolik++;
          if (kolik < Math.min(2, n)) continue;
        }
        const ploch = typ === 'zvonek' || rozptylTer(h, x, 2).rozdil <= 1.2;                         // rovné místo má přednost před vyšším
        // nejrovnější místo (ne nejvyšší): sněhulák a dárek nestojí namačkaní na vrcholech. Rozptyl se měří přes celou patku cíle
        // i s okrajem (jako při usazení ve hře), oblé temeno kupy dostane přirážku – jinak by se cíl usadil na svah
        const okr = (typ === 'snehulak' ? 2.0 : typ === 'stromek' ? 2.2 : 1.5) + 0.7;
        const sk = Math.max(rozptylTer(h, x, 2).rozdil, rozptylTer(h, x, okr).rozdil) + (typ !== 'zvonek' && (jeVrchol(h, x, 4, 1.0) || jeVrchol(h, x, 7, 1.2)) ? 1.5 : 0) + r() * 0.6;
        vsechny.push({ typ, x, y, ploch, sk });
      }
      vsechny.sort((p, q) => (p.ploch === q.ploch ? p.sk - q.sk : p.ploch ? -1 : 1));
      for (let i = 0; i < vsechny.length && !best; i++) if (usad(typ, vsechny[i].x, false)) best = vsechny[i];
      return { best: best || vsechny[0] || null, ok: !!best };
    };
    for (let k = 0; k < D.cile; k++) {
      const typ = pool[k % pool.length];
      let v = vyber(typ);
      // stromek se nesmí usadit na vrchol kupy; když mu (husté osazení) nezbude rovné místo, stojí tu jiný cíl z nabídky úrovně
      if (!v.ok && typ === 'stromek') for (const t2 of pool) { if (t2 === 'stromek') continue; const v2 = vyber(t2); if (v2.ok) { v = v2; break; } }
      const best = v.best;
      if (best) { usad(best.typ, best.x, true); delete best.ploch; delete best.sk; cile.push(best); }
      else vady += 1;
    }
  }
  const u = { h, pevny, mista, led: B.led || [], objekty: st.objekty, zdi: st.zdi, cile };
  const ov = overFer(u, { rychle: true });
  ov.zasahy.forEach((s) => { vady += Math.max(0, ov.potreba - s.length); });
  vady += ov.ploche.length;
  u.los = losPary(hEfektivni(h, st.zdi), losTvar(st.objekty), mista).length;
  vady += 3 * u.los;
  { // plošina pod zvířetem musí být rovná (jinak se pokus zahodí a vezme se jiný)
    const RP = n >= 6 ? 3.0 : 3.5, tol = c === 10 ? 0.55 : 0.4;
    for (const m of mista) for (let d = -RP; d <= RP + 1e-9; d += 0.5) if (Math.abs(heightAt(h, m.x + d) - m.y) > tol) { vady += 5; d = 99; break; }
  }
  u.hrb = st.hrb;
  u.slotyDekor = najdiSloty(h, mista, st.zdi, st.objekty, B);
  u.vady = vady;
  return u;
}

export function genUroven(cislo, pocetHracu, rnd) {
  const c = clamp(cislo | 0, 1, 10), n = clamp(pocetHracu | 0, 2, 8), D = UROVNE[c - 1];
  let best = null, pokusu = 0;
  for (let t = 0; t < 30; t++) {
    pokusu++;
    const u = pokus(c, n, rnd, D);
    if (!best || u.vady < best.vady) best = u;
    if (u.vady === 0) break;
  }
  best.pokusy = pokusu;
  best.cislo = c;
  return best;
}

// ---- pomocné funkce pro pravidla: laviny a krátery respektující pevné dno ----
export function omezPevny(h, pevny) {
  for (let i = 0; i < N; i++) if (h[i] < pevny[i]) h[i] = pevny[i];
}

// Jako relax(), ale materiál se bere jen ze sněhu nad `pevny`. Vrací největší překročení sklonu.
export function relaxP(h, pevny, limit, iters, rate) {
  limit = limit || MAX_SLOPE; iters = iters || 1; rate = rate || 0.5;
  const lim = limit * DX;
  let worst = 0;
  for (let it = 0; it < iters; it++) {
    worst = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let q = 0; q < N - 1; q++) {
        const i = pass ? N - 2 - q : q;
        const d = h[i] - h[i + 1], ex = Math.abs(d) - lim;
        if (ex > 0) {
          if (ex > worst) worst = ex;
          const hi = d > 0 ? i : i + 1, lo = d > 0 ? i + 1 : i;
          const m = Math.min(ex * 0.5 * rate, Math.max(0, h[hi] - pevny[hi]));
          h[hi] -= m; h[lo] += m;
        }
      }
    }
    if (worst < 1e-4) break;
  }
  return worst;
}
