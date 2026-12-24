// Zkouška odpojení: node test/_odpoj.mjs mistnost  (TV musí běžet na /tv/?m=mistnost)
// Ema se na 1. tahu na 10 s odpojí a vrátí (nesmí být přeskočena), na 2. tahu se odpojí natrvalo (přeskočit po ~25 s).
import WebSocket from "ws";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
const exe = path.join(os.homedir(), "AppData/Local/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-win64/chrome-headless-shell.exe");
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "odpoj-"));
const WSB = process.env.WSB || "ws://127.0.0.1:8791";
const tv = process.env.NOTV ? null : spawn(exe, ["--user-data-dir=" + prof, "--window-size=1280,720", "--autoplay-policy=no-user-gesture-required", "--no-first-run", "--remote-debugging-port=9377", "http://127.0.0.1:8791/tv/?uvod=0&m=" + process.argv[2]], { stdio: "ignore" });
process.on("exit", () => { try { tv && tv.kill(); } catch (e) {} });
const room = process.argv[2], t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + "s", ...a);
await new Promise((r) => setTimeout(r, 4000));
const hraci = [["Ema", "ema00001", 0], ["Tom", "tom00001", 1], ["Babi", "babi0001", 2]];
let emaTahu = 0, emaKolo = -1, emaPryc = false, startnuto = false, posl = null, tahZac = 0;
function hrac(jm, pid, barva) {
  const o = { ws: null };
  function pripoj() {
    if (pid === "ema00001" && emaPryc) return;
    const ws = new WebSocket(`${WSB}/ws?role=hrac&m=${room}`); o.ws = ws;
    ws.on("open", () => ws.send(JSON.stringify({ t: "ahoj", pid, jmeno: jm, barva })));
    ws.on("message", (d) => {
      const m = JSON.parse(d);
      if (m.t === "lobby" && pid === "babi0001" && !startnuto && (m.hraci || []).filter((h) => h.on).length === 3) { startnuto = true; setTimeout(() => ws.send('{"t":"start"}'), 1500); }
      if (m.t !== "stav") return;
      const s = m.s;
      if (pid === "babi0001" && s.naTahu !== posl) { if (posl) log("tah skončil:", posl, "po", ((Date.now() - tahZac) / 1000).toFixed(1), "s"); posl = s.naTahu; tahZac = Date.now(); if (s.naTahu) log("na tahu:", s.naTahu, "kolo", s.kolo); }
      if (s.faze === "konec" && pid === "babi0001") { log("KONEC"); process.exit(0); }
      if (s.faze !== "hra" || s.naTahu !== pid || s.let || s.pod !== "mir" || o.cekam) return;
      o.cekam = true;
      if (pid === "ema00001") {
        if (s.kolo !== emaKolo) { emaKolo = s.kolo; emaTahu++; }
        if (emaTahu === 1 && !o.byla) { o.byla = true; log("Ema: zamčený telefon na 10 s"); ws.removeAllListeners("close"); ws.close(); o.cekam = false; setTimeout(() => { log("Ema: odemkla"); pripoj(); }, 10000); return; }
        if (emaTahu === 2) { log("Ema: odchází natrvalo"); emaPryc = true; ws.removeAllListeners("close"); ws.close(); return; }
      }
      setTimeout(() => { o.cekam = false; if (ws.readyState === 1) { ws.send(JSON.stringify({ t: "pal", a: 1.2, p: 0.5, s: "s" })); if (pid === "ema00001") log("Ema vystřelila"); } }, 2500);
    });
    ws.on("close", () => setTimeout(pripoj, 800));
    ws.on("error", () => {});
  }
  pripoj(); return o;
}
hraci.forEach((h) => hrac(...h));
setTimeout(() => { log("časový limit"); process.exit(0); }, +(process.env.LIMIT || 240000));
