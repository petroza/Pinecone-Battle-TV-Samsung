// Test relé: node test/relay.test.mjs  (server musí běžet na 127.0.0.1:8791)
import WebSocket from "ws";

const HOST = process.env.HOST || "127.0.0.1:8791";
const room = "test" + Math.random().toString(36).slice(2, 8);
let chyb = 0;
const ok = (c, t) => {
  if (c) console.log("  ok   " + t);
  else { console.log("  FAIL " + t); chyb++; }
};
const cekej = (ms) => new Promise((r) => setTimeout(r, ms));

function klient(role) {
  const ws = new WebSocket(`ws://${HOST}/ws?role=${role}&m=${room}`);
  const k = { ws, zpravy: [], zav: false };
  ws.on("message", (d) => k.zpravy.push(JSON.parse(d.toString())));
  ws.on("close", () => (k.zav = true));
  k.otevreno = new Promise((r, j) => { ws.on("open", r); ws.on("error", j); });
  k.posli = (o) => ws.send(typeof o === "string" ? o : JSON.stringify(o));
  k.posledni = (t) => [...k.zpravy].reverse().find((m) => m.t === t);
  k.vsechny = (t) => k.zpravy.filter((m) => m.t === t);
  k.cekejNa = async (t, pred = () => true, ms = 3000) => {
    const do_ = Date.now() + ms;
    while (Date.now() < do_) {
      const m = k.zpravy.find((x) => x.t === t && pred(x));
      if (m) return m;
      await cekej(30);
    }
    return null;
  };
  return k;
}
async function fon(jmeno, pid, barva, zvire) {
  const k = klient("hrac");
  await k.otevreno;
  k.posli({ t: "ahoj", pid, jmeno, barva, zvire });
  await k.cekejNa("vitej");
  return k;
}

console.log("místnost", room);
const tv = klient("tv");
await tv.otevreno;
await cekej(150);
ok(tv.posledni("lobby") && tv.posledni("lobby").tv === true, "TV dostane lobby s tv:true");

console.log("join + barvy");
const a = await fon("Anežka", "pidAAAA1", 1, 5);
const b = await fon("Béďa", "pidBBBB2", 1, 99); // střet barvy, neplatné zvíře
const c = await fon("Čeňda s moc dlouhým jménem", "pidCCCC3", 0);
ok(a.posledni("vitej").barva === 1, "A dostane přání (1)");
ok(b.posledni("vitej").barva !== 1, "B při střetu dostane jinou barvu (" + b.posledni("vitej").barva + ")");
ok(c.posledni("vitej").barva === 0, "C dostane 0");
await cekej(200);
const lob = tv.posledni("lobby");
ok(lob.hraci.length === 3 && lob.hraci.every((h) => h.on), "lobby: 3 hráči online");
ok(lob.hraci.find((h) => h.pid === "pidCCCC3").jmeno.length <= 12, "jméno oříznuto na 12");
ok(new Set(lob.hraci.map((h) => h.barva)).size === 3, "barvy jsou různé");
ok(a.posledni("lobby").hraci.length === 3, "telefon dostane lobby");
ok(lob.hraci.find((h) => h.pid === "pidAAAA1").zvire === 5, "lobby: zvire 5 (sova)");
ok(lob.hraci.find((h) => h.pid === "pidBBBB2").zvire === 9, "lobby: zvire mimo rozsah oříznuto na 9");
ok(lob.hraci.find((h) => h.pid === "pidCCCC3").zvire === 0, "lobby: výchozí zvire 0");

console.log("od forwarding");
a.posli({ t: "mir", a: 1.2, p: 0.5 });
await cekej(100);
a.posli({ t: "pal", a: 0.9, p: 0.7, s: "b" });
b.posli({ t: "sber" });
c.posli({ t: "smajl", e: 4 });
a.posli({ t: "start" });
b.posli({ t: "znovu" });
a.posli({ t: "neznamy", x: 1 });
a.posli("neni json");
await cekej(300);
const od = tv.vsechny("od");
const naj = (t, pid) => od.find((m) => m.z.t === t && m.pid === pid);
ok(naj("mir", "pidAAAA1") && naj("mir", "pidAAAA1").z.a === 1.2, "mir přeposlán");
ok(naj("pal", "pidAAAA1") && naj("pal", "pidAAAA1").z.s === "b" && naj("pal", "pidAAAA1").z.p === 0.7, "pal přeposlán");
ok(naj("sber", "pidBBBB2"), "sber přeposlán");
ok(naj("smajl", "pidCCCC3") && naj("smajl", "pidCCCC3").z.e === 4, "smajl přeposlán");
ok(naj("start", "pidAAAA1"), "start přeposlán");
ok(naj("znovu", "pidBBBB2"), "znovu přeposlán");
ok(!od.find((m) => m.z.t === "neznamy"), "neznámé t zahozeno");
ok(!od.find((m) => m.z.t === "ahoj"), "ahoj se nepřeposílá");
ok(b.vsechny("od").length === 0, "telefony nedostávají od");
for (const s of "xakp") a.posli({ t: "pal", a: 0.5, p: 0.5, s });
a.posli({ t: "tuk" });
await cekej(150);
ok("xakp".split("").every((s) => tv.vsechny("od").some((m) => m.z.t === "pal" && m.z.a === 0.5 && m.z.s === s)), "pal: nové šišky x a k p povoleny");
ok(tv.vsechny("od").some((m) => m.z.t === "tuk" && m.pid === "pidAAAA1" && Object.keys(m.z).length === 1), "tuk přeposlán TV jako {t:tuk}");
for (const s of "ngchjuiefl") a.posli({ t: "pal", a: 0.4, p: 0.4, s });
a.posli({ t: "uroven", d: -5 });
a.posli({ t: "uroven", d: 1 });
await cekej(200);
ok("ngchjuiefl".split("").every((s) => tv.vsechny("od").some((m) => m.z.t === "pal" && m.z.a === 0.4 && m.z.s === s)), "pal: vánoční šišky n g c h j u i a nové e f l povoleny");
const ur = tv.vsechny("od").filter((m) => m.z.t === "uroven");
ok(ur.length === 2 && ur[0].z.d === -1 && ur[1].z.d === 1 && ur[0].pid === "pidAAAA1", "uroven přeposlána TV (d oříznuto na -1/1)");
tv.posli({ t: "znovu", pid: "pidAAAA1", duvod: "darek" });
await cekej(200);
ok(a.vsechny("znovu").length === 1 && a.posledni("znovu").duvod === "darek", "TV událost znovu dojde jen cílovému hráči");
ok(b.vsechny("znovu").length === 0, "ostatní telefony znovu nedostanou");
a.posli({ t: "pal", a: "x", p: 99, s: "?" });
await cekej(150);
const p2 = tv.vsechny("od").filter((m) => m.z.t === "pal").pop();
ok(p2.z.p === 1 && p2.z.s === "s" && isFinite(p2.z.a), "pal: neplatná čísla ošetřena");
a.posli(JSON.stringify({ t: "mir", a: 1, p: 1, vata: "x".repeat(3000) }));
await cekej(150);
ok(tv.vsechny("od").filter((m) => m.z.t === "mir").length === 1, "zpráva > 2 kB zahozena");

console.log("stav");
const S = { faze: "hra", kolo: 1, poradi: ["pidAAAA1", "pidBBBB2"], naTahu: "pidAAAA1", zbyva: 40, let: false, vitr: 0.3, hraci: {} };
tv.posli({ t: "stav", s: S });
await cekej(250);
ok(a.posledni("stav") && a.posledni("stav").s.naTahu === "pidAAAA1", "stav rozeslán telefonům");
ok(!tv.posledni("stav"), "TV svůj stav nedostane zpět");
const d = await fon("Dáša", "pidDDDD4", 3);
await cekej(200);
ok(d.posledni("stav") && d.posledni("stav").s.vitr === 0.3, "pozdní hráč dostane poslední stav");
tv.posli({ t: "stav", s: { faze: "hra", x: "y".repeat(17000) } });
await cekej(150);
ok(a.vsechny("stav").length === 1, "stav > 16 kB zahozen");
a.posli({ t: "stav", s: { faze: "konec" } });
await cekej(150);
ok(b.vsechny("stav").length === 1, "stav z telefonu ignorován");

console.log("reconnect se stejným pid");
a.ws.close();
await cekej(300);
ok(tv.posledni("lobby").hraci.find((h) => h.pid === "pidAAAA1").on === false, "A po odpojení on:false, zůstává v lobby");
const a2 = await fon("Anežka", "pidAAAA1", 1);
await cekej(200);
const l2 = tv.posledni("lobby");
ok(l2.hraci.length === 4 && l2.hraci.find((h) => h.pid === "pidAAAA1").on === true, "A zpět, pořád 4 hráči");
ok(a2.posledni("vitej").barva === 1, "A má pořád svou barvu");
ok(l2.hraci.find((h) => h.pid === "pidAAAA1").zvire === 0, "A se vrátil bez zvire → 0 (ahoj zvire přepisuje)");
ok(a2.posledni("stav") && a2.posledni("stav").s.kolo === 1, "A po návratu dostane stav");

console.log("9. hráč");
const extra = [];
for (let i = 5; i <= 8; i++) extra.push(await fon("H" + i, "pidXXXX" + i, i));
await cekej(200);
ok(tv.posledni("lobby").hraci.length === 8, "8 hráčů v lobby");
const k9 = klient("hrac");
await k9.otevreno;
k9.posli({ t: "ahoj", pid: "pidXXXX9", jmeno: "Devátý", barva: 0 });
ok(!!(await k9.cekejNa("plno")), "9. hráč dostane plno");
await cekej(150);
ok(tv.posledni("lobby").hraci.length === 8, "lobby zůstává na 8");

console.log("vyhod");
tv.posli({ t: "vyhod", pid: "pidXXXX8" });
await cekej(250);
ok(tv.posledni("lobby").hraci.length === 7 && !tv.posledni("lobby").hraci.find((h) => h.pid === "pidXXXX8"), "vyhod odstraní hráče");
const k9b = await fon("Devátý", "pidXXXX9", 0);
ok(!!k9b.posledni("vitej"), "po uvolnění místa se 9. vejde");

console.log("pryc");
c.posli({ t: "pryc" });
await cekej(250);
ok(!tv.posledni("lobby").hraci.find((h) => h.pid === "pidCCCC3"), "pryc odstraní hráče");

console.log("výměna TV");
const tv2 = klient("tv");
await tv2.otevreno;
ok(!!(await tv.cekejNa("nahrazen")), "stará TV dostane nahrazen");
await cekej(300);
ok(tv.zav, "stará TV zavřena");
ok(tv2.posledni("lobby") && tv2.posledni("lobby").tv === true, "nová TV dostane lobby");
ok(tv2.posledni("stav") && tv2.posledni("stav").s.kolo === 1, "nová TV dostane poslední stav");
a2.posli({ t: "smajl", e: 2 });
await cekej(200);
ok(tv2.vsechny("od").some((m) => m.z.t === "smajl"), "nová TV dostává od");
ok(a2.posledni("lobby").tv === true, "telefony vidí tv:true i po výměně");

console.log("ping");
a2.posli({ t: "ping" });
ok(!!(await a2.cekejNa("pong")), "ping → pong");

for (const k of [tv, tv2, a, a2, b, c, d, k9, k9b, ...extra]) try { k.ws.close(); } catch (e) {}
console.log(chyb ? "\nSELHALO: " + chyb : "\nVŠE OK");
process.exit(chyb ? 1 : 0);
