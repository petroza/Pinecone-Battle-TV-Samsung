// Falešná TV pro ruční zkoušení telefonu: node test/falesna-tv.mjs [mistnost] [host]
// Příkazy z konzole (stdin): konec | lobby | zasyp <jmeno> | sisky | tuk (stav.tuk zap/vyp) | robot <jmeno> | naTahu (naTahu:null) | minule <a> <p>
import WebSocket from "ws";

const room = process.argv[2] || "test1";
const host = process.argv[3] || "127.0.0.1:8791";
let hraci = []; // lobby
let S = { faze: "lobby" };
let ws;

const log = (...a) => console.log(new Date().toLocaleTimeString("cs"), ...a);
const posli = (o) => ws && ws.readyState === 1 && ws.send(JSON.stringify(o));
const publikuj = () => posli({ t: "stav", s: S });
const nahodna = () => "bozrmxakp"[Math.floor(Math.random() * 9)];

function zacniHru() {
  const aktivni = hraci.filter((h) => h.on);
  if (aktivni.length < 2) return log("málo hráčů");
  const poradi = aktivni.map((h) => h.pid).sort(() => Math.random() - 0.5);
  S = {
    faze: "hra", kolo: 1, poradi, naTahu: poradi[0], tahKonec: Date.now() + 40000, zbyva: 40, let: false,
    vitr: 0.4, vitez: null, hraci: {}, pocetTahu: 0,
  };
  poradi.forEach((pid, i) => {
    S.hraci[pid] = {
      cepice: 3, x: (i + 0.5) / poradi.length, vpravo: i < poradi.length / 2,
      sisky: { b: 1, o: i % 2, z: 0, r: 1, m: 1, x: i === 0 ? 1 : 0, a: i === 0 ? 2 : 0, k: i === 0 ? 1 : 0, p: i === 0 ? 1 : 0 }, sber: true,
      minule: { a: 0.9 + i * 0.1, p: 0.55 },
    };
  });
  publikuj();
  log("START, na tahu", jmeno(S.naTahu));
}
const jmeno = (pid) => (hraci.find((h) => h.pid === pid) || {}).jmeno || pid;

function dalsi() {
  S.pocetTahu++;
  if (S.pocetTahu >= S.poradi.length * 2) {
    S.faze = "konec"; S.naTahu = null; S.let = false; S.vitez = S.poradi[0];
    publikuj();
    return log("KONEC, vítěz", jmeno(S.vitez));
  }
  const i = S.poradi.indexOf(S.naTahu);
  S.naTahu = S.poradi[(i + 1) % S.poradi.length];
  if ((i + 1) % S.poradi.length === 0) {
    S.kolo++;
    S.vitr = Math.round((Math.random() * 2 - 1) * 100) / 100;
    for (const pid of S.poradi) { S.hraci[pid].sber = true; }
  }
  S.let = false; S.tuk = false; S.zbyva = 40; S.tahKonec = Date.now() + 40000;
  publikuj();
  log("na tahu", jmeno(S.naTahu));
}

function pripoj() {
  ws = new WebSocket(`ws://${host}/ws?role=tv&m=${room}`);
  ws.on("open", () => { log("TV připojena, místnost", room); setInterval(() => posli({ t: "ping" }), 25000).unref(); });
  ws.on("message", (d) => {
    const m = JSON.parse(d.toString());
    if (m.t === "lobby") { hraci = m.hraci; log("lobby:", hraci.map((h) => h.jmeno + (h.on ? "" : "(off)")).join(", ")); return; }
    if (m.t === "stav") { S = m.s; return log("stav z paměti:", S.faze); }
    if (m.t === "od") {
      const z = m.z;
      if (z.t !== "mir") log("od", jmeno(m.pid), JSON.stringify(z));
      else if (!pripoj.posledniMir || Date.now() - pripoj.posledniMir > 700) { pripoj.posledniMir = Date.now(); log("mir", jmeno(m.pid), "a=" + z.a.toFixed(2), "p=" + z.p.toFixed(2)); }
      if (z.t === "start" && S.faze !== "hra") zacniHru();
      else if (z.t === "znovu") zacniHru();
      else if (z.t === "pal" && S.faze === "hra" && m.pid === S.naTahu && !S.let) {
        const h = S.hraci[m.pid];
        if (z.s !== "s" && h.sisky[z.s] > 0) h.sisky[z.s]--;
        h.minule = { a: z.a, p: z.p };
        S.let = true; S.tuk = "xakpr".includes(z.s); publikuj();
        setTimeout(dalsi, 2000);
      } else if (z.t === "tuk") {
        pripoj.tuky = (pripoj.tuky || 0) + 1;
        log("TUK #" + pripoj.tuky, "od", jmeno(m.pid));
        S.tuk = false; publikuj();
      } else if (z.t === "sber" && S.hraci && S.hraci[m.pid] && S.hraci[m.pid].sber) {
        S.hraci[m.pid].sber = false;
        const k = nahodna();
        S.hraci[m.pid].sisky[k] = (S.hraci[m.pid].sisky[k] || 0) + 1;
        publikuj();
        log("sběr:", jmeno(m.pid), "+1", k);
      }
    }
  });
  ws.on("close", () => { log("odpojeno, zkouším znovu"); setTimeout(pripoj, 1500); });
  ws.on("error", () => {});
}
pripoj();

process.stdin.setEncoding("utf8");
process.stdin.on("data", (txt) => {
  for (const r of txt.split(/\r?\n/).filter(Boolean)) {
    const [p, ...arg] = r.trim().split(/\s+/);
    if (p === "konec") { S.faze = "konec"; S.naTahu = null; S.vitez = (S.poradi || [])[0] || null; publikuj(); }
    else if (p === "tuk") { S.tuk = !S.tuk; S.let = S.tuk ? true : S.let; publikuj(); log("tuk =", S.tuk); }
    else if (p === "robot") { const h = hraci.find((x) => x.jmeno === arg[0]); if (h && S.hraci && S.hraci[h.pid]) { S.hraci[h.pid].robot = true; publikuj(); } }
    else if (p === "naTahu") { S.naTahu = null; publikuj(); }
    else if (p === "minule") { for (const x of Object.values(S.hraci || {})) x.minule = { a: +arg[0], p: +arg[1] }; publikuj(); }
    else if (p === "lobby") { S = { faze: "lobby" }; publikuj(); }
    else if (p === "zasyp") {
      const h = hraci.find((x) => x.jmeno === arg[0]);
      if (h && S.hraci && S.hraci[h.pid]) { S.hraci[h.pid].cepice = 0; publikuj(); }
    } else if (p === "sisky" && S.hraci) { for (const x of Object.values(S.hraci)) x.sisky = { b: 2, o: 1, z: 1, r: 3, m: 0, x: 1, a: 1, k: 1, p: 1 }; publikuj(); }
  }
});
