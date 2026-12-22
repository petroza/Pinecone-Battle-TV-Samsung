// pomocný figurant pro ruční zkoušky: node test/_bot.mjs mistnost jmeno pid barva
import WebSocket from "ws";
const [,, room, jm, pid, barva] = process.argv;
function pripoj() {
  const ws = new WebSocket(`ws://127.0.0.1:8791/ws?role=hrac&m=${room}`);
  ws.on("open", () => { ws.send(JSON.stringify({ t: "ahoj", pid, jmeno: jm, barva: +barva })); ws.p = setInterval(() => ws.send('{"t":"ping"}'), 20000); });
  ws.on("message", (d) => { const m = JSON.parse(d); if (m.t === "stav") { console.log("stav", m.s.faze, m.s.naTahu); if (m.s.faze === "hra" && m.s.naTahu === pid && !m.s.let) setTimeout(() => ws.readyState === 1 && ws.send(JSON.stringify({ t: "pal", a: 1.1, p: 0.6, s: "s" })), 4000); } });
  ws.on("close", () => { clearInterval(ws.p); setTimeout(pripoj, 1000); });
  ws.on("error", () => {});
}
pripoj();
