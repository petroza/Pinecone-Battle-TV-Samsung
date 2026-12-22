import { DurableObject } from "cloudflare:workers";

// Šišková bitva – relay server. Žádná herní pravidla, jen místnost (lobby),
// poslední stav od TV a přeposílání zpráv.

const MAX_HRACU = 8;
const MAX_ZPRAVA = 2048; // B, zprávy z telefonů
const MAX_STAV = 16384; // B, stav z TV
const OFFLINE_MS = 60000; // jak dlouho smí hráč být offline, než ho lobby uklidí
const POVOLENE_SISKY = "sbozrmxakpngchjuiefl";

const json = (o) => JSON.stringify(o);
const cislo = (v, min, max, vychozi) => {
  v = typeof v === "number" ? v : Number(v);
  if (!isFinite(v)) return vychozi;
  return Math.min(max, Math.max(min, v));
};
const ciste = (s, max) =>
  typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, max) : "";
const platnePid = (p) => typeof p === "string" && /^[A-Za-z0-9_-]{4,40}$/.test(p);

export class Mistnost extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.hraci = {}; // pid -> {jmeno, barva, off}
    this.stav = null;
    this.posledniMir = {}; // pid -> ms (jen v paměti)
    ctx.blockConcurrencyWhile(async () => {
      this.hraci = (await ctx.storage.get("hraci")) || {};
      this.stav = (await ctx.storage.get("stav")) || null;
    });
    // ping z klientů odpoví Cloudflare samo, místnost se kvůli tomu nebudí
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  // ---------- pomocné ----------
  soubory() {
    return this.ctx.getWebSockets().map((ws) => ({ ws, a: ws.deserializeAttachment() || {} }));
  }
  tvSocket(vyjma) {
    for (const x of this.soubory()) if (x.ws !== vyjma && x.a.role === "tv") return x.ws;
    return null;
  }
  jePripojen(pid, vyjma) {
    for (const x of this.soubory()) if (x.ws !== vyjma && x.a.role === "hrac" && x.a.pid === pid) return true;
    return false;
  }
  posli(ws, o) {
    try { ws.send(typeof o === "string" ? o : json(o)); } catch (e) {}
  }
  async ulozHrace() {
    await this.ctx.storage.put("hraci", this.hraci);
  }

  // Hráči, kteří jsou dlouho offline, se v lobby uklidí (jen když se nehraje).
  uklid(vyjma) {
    if (this.stav && this.stav.faze && this.stav.faze !== "lobby") return false;
    const ted = Date.now();
    let zmena = false;
    for (const pid of Object.keys(this.hraci)) {
      const h = this.hraci[pid];
      if (!this.jePripojen(pid, vyjma) && h.off && ted - h.off > OFFLINE_MS) {
        delete this.hraci[pid];
        zmena = true;
      }
    }
    return zmena;
  }

  lobbyZprava(vyjma) {
    const hraci = Object.keys(this.hraci).map((pid) => ({
      pid,
      jmeno: this.hraci[pid].jmeno,
      barva: this.hraci[pid].barva,
      zvire: this.hraci[pid].zvire || 0,
      on: this.jePripojen(pid, vyjma),
    }));
    return { t: "lobby", hraci, tv: !!this.tvSocket(vyjma) };
  }

  async vysliLobby(vyjma) {
    if (this.uklid(vyjma)) await this.ulozHrace();
    const z = json(this.lobbyZprava(vyjma));
    for (const x of this.soubory()) if (x.ws !== vyjma) this.posli(x.ws, z);
  }

  volnaBarva(pid, prani) {
    const zabrane = new Set();
    for (const p of Object.keys(this.hraci)) if (p !== pid) zabrane.add(this.hraci[p].barva);
    for (let d = 0; d < 8; d++) {
      const a = (prani + d) % 8;
      const b = (prani - d + 8) % 8;
      if (!zabrane.has(a)) return a;
      if (!zabrane.has(b)) return b;
    }
    return -1;
  }

  // ---------- spojení ----------
  async fetch(req) {
    if (req.headers.get("upgrade") !== "websocket") return new Response("Čekám WebSocket", { status: 426 });
    const url = new URL(req.url);
    const role = url.searchParams.get("role") === "tv" ? "tv" : "hrac";
    const [klient, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ role, pid: "" });

    if (role === "tv") {
      // druhá TV nahradí první
      for (const x of this.soubory()) {
        if (x.ws !== server && x.a.role === "tv") {
          x.ws.serializeAttachment({ role: "x", pid: "" });
          this.posli(x.ws, { t: "nahrazen" });
          try { x.ws.close(4000, "nahrazen"); } catch (e) {}
        }
      }
      this.posli(server, this.lobbyZprava());
      if (this.stav) this.posli(server, { t: "stav", s: this.stav });
      await this.vysliLobby(server);
    } else {
      this.posli(server, this.lobbyZprava());
      if (this.stav) this.posli(server, { t: "stav", s: this.stav });
    }
    return new Response(null, { status: 101, webSocket: klient });
  }

  async webSocketMessage(ws, data) {
    if (typeof data !== "string") return;
    const a = ws.deserializeAttachment() || {};
    const limit = a.role === "tv" ? MAX_STAV : MAX_ZPRAVA;
    if (data.length > limit) return;
    let m;
    try { m = JSON.parse(data); } catch (e) { return; }
    if (!m || typeof m !== "object" || typeof m.t !== "string") return;
    if (m.t === "ping") return this.posli(ws, '{"t":"pong"}');
    if (a.role === "tv") return this.odTv(ws, m);
    if (a.role === "hrac") return this.odHrace(ws, a, m);
  }

  async odTv(ws, m) {
    if (m.t === "stav") {
      if (!m.s || typeof m.s !== "object" || Array.isArray(m.s)) return;
      this.stav = m.s;
      await this.ctx.storage.put("stav", m.s);
      const z = json({ t: "stav", s: m.s });
      for (const x of this.soubory()) if (x.ws !== ws) this.posli(x.ws, z);
      // po změně fáze může přijít na řadu úklid offline hráčů
      if (this.uklid()) {
        await this.ulozHrace();
        await this.vysliLobby();
      }
    } else if (m.t === "znovu") {
      // událost „dárek – střílíš ještě jednou“ pro telefon jednoho hráče
      if (!platnePid(m.pid)) return;
      const z = json({ t: "znovu", pid: m.pid, duvod: ciste(m.duvod, 20) });
      for (const x of this.soubory()) if (x.a.role === "hrac" && x.a.pid === m.pid) this.posli(x.ws, z);
    } else if (m.t === "ack") {
      // potvrzení televize, že přijala požadavek telefonu (např. „znovu“)
      if (!platnePid(m.pid)) return;
      const z = json({ t: "ack", pid: m.pid, k: ciste(m.k, 12), faze: ciste(m.faze, 12) });
      for (const x of this.soubory()) if (x.a.role === "hrac" && x.a.pid === m.pid) this.posli(x.ws, z);
    } else if (m.t === "vyhod") {
      if (!platnePid(m.pid) || !this.hraci[m.pid]) return;
      delete this.hraci[m.pid];
      await this.ulozHrace();
      for (const x of this.soubory()) if (x.a.pid === m.pid) x.ws.serializeAttachment({ role: x.a.role, pid: "" });
      await this.vysliLobby();
    }
  }

  async odHrace(ws, a, m) {
    if (m.t === "ahoj") return this.pripoj(ws, m);
    const pid = a.pid;
    if (!pid || !this.hraci[pid]) return;
    let z = null;
    switch (m.t) {
      case "mir": {
        const ted = Date.now();
        if (ted - (this.posledniMir[pid] || 0) < 60) return;
        this.posledniMir[pid] = ted;
        z = { t: "mir", a: cislo(m.a, -7, 7, 0), p: cislo(m.p, 0, 1, 0) };
        break;
      }
      case "pal": {
        const s = typeof m.s === "string" && m.s.length === 1 && POVOLENE_SISKY.indexOf(m.s) >= 0 ? m.s : "s";
        z = { t: "pal", a: cislo(m.a, -7, 7, 0), p: cislo(m.p, 0, 1, 0), s };
        break;
      }
      case "tuk":
      case "sber":
      case "start":
        z = { t: m.t };
        break;
      case "znovu":
        z = { t: "znovu", id: Math.floor(cislo(m.id, 0, 2000000000, 0)) };
        break;
      case "uroven":
        z = { t: "uroven", d: cislo(m.d, -1, 1, 1) < 0 ? -1 : 1 };
        break;
      case "boti":
        z = { t: "boti", on: m.on === true };
        break;
      case "smajl":
        z = { t: "smajl", e: Math.floor(cislo(m.e, 0, 5, 0)) };
        break;
      case "pryc": {
        delete this.hraci[pid];
        await this.ulozHrace();
        ws.serializeAttachment({ role: "hrac", pid: "" });
        await this.vysliLobby();
        return;
      }
      default:
        return;
    }
    const tv = this.tvSocket();
    if (tv) this.posli(tv, { t: "od", pid, z });
  }

  async pripoj(ws, m) {
    if (!platnePid(m.pid)) return;
    const pid = m.pid;
    const jmeno = ciste(m.jmeno, 12) || "Hráč";
    const prani = Math.floor(cislo(m.barva, 0, 7, 0));
    const zvire = Math.floor(cislo(m.zvire, 0, 9, 0));
    const ex = this.hraci[pid];
    if (!ex && Object.keys(this.hraci).length >= MAX_HRACU) {
      this.posli(ws, { t: "plno" });
      return;
    }
    let barva;
    if (ex) {
      // stejný hráč se vrací: barvu drží, pokud nechce jinou volnou
      barva = prani !== ex.barva ? this.volnaBarva(pid, prani) : ex.barva;
      if (barva < 0) barva = ex.barva;
      // přání jiné barvy se splní jen když je přesně ta volná
      if (prani !== ex.barva && barva !== prani) barva = ex.barva;
    } else {
      barva = this.volnaBarva(pid, prani);
    }
    this.hraci[pid] = { jmeno, barva, zvire, off: 0 };
    await this.ulozHrace();
    ws.serializeAttachment({ role: "hrac", pid });
    this.posli(ws, { t: "vitej", pid, barva });
    await this.vysliLobby();
    if (this.stav) this.posli(ws, { t: "stav", s: this.stav });
  }

  async odpojeno(ws) {
    const a = ws.deserializeAttachment() || {};
    if (a.role === "hrac" && a.pid && this.hraci[a.pid] && !this.jePripojen(a.pid, ws)) {
      this.hraci[a.pid].off = Date.now();
      await this.ulozHrace();
    }
    await this.vysliLobby(ws);
  }

  async webSocketClose(ws, code) {
    try { ws.close(code && code !== 1005 && code !== 1006 ? code : 1000, "bye"); } catch (e) {}
    await this.odpojeno(ws);
  }

  async webSocketError(ws) {
    await this.odpojeno(ws);
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/ws") {
      let m = (url.searchParams.get("m") || "doma").toLowerCase();
      if (!/^[a-z0-9]{1,12}$/.test(m)) m = "doma";
      const stub = env.MISTNOST.get(env.MISTNOST.idFromName(m));
      return stub.fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};
