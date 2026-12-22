/* Šišková bitva – společný skript (telefon i TV). Čisté ES2015, bez ?. a ??. */
(function (global) {
  "use strict";

  var BARVY = [
    { hex: "#d8342c", jmeno: "červená" },
    { hex: "#2f6fd6", jmeno: "modrá" },
    { hex: "#2f9e4a", jmeno: "zelená" },
    { hex: "#f0c020", jmeno: "žlutá" },
    { hex: "#f08a1c", jmeno: "oranžová" },
    { hex: "#8a4fd0", jmeno: "fialová" },
    { hex: "#f078a8", jmeno: "růžová" },
    { hex: "#f2efe6", jmeno: "bílá" }
  ];

  var SISKY = [
    { id: "s", jmeno: "Smrková", popis: "Obyčejná šiška, nikdy nedojde. Malý kráter." },
    { id: "e", jmeno: "Sněhová koule", kr: "Koule", popis: "Nekonečná. Zásah sundá čepici, když mineš, nalepí na zem hromádku sněhu – postav si kryt.", hint: "Nekonečná. Zásah sundá čepici, když mineš, nalepí na zem hromádku sněhu – postav si kryt.", tap: "" },
    { id: "b", jmeno: "Borová", popis: "Těžká a kulatá. Po dopadu se kutálí z kopce a pak praskne." },
    { id: "o", jmeno: "Obří", popis: "Pomalejší, ale udělá obrovský kráter." },
    { id: "z", jmeno: "Zmrzlá", popis: "Dvakrát se odrazí od sněhu, potřetí praskne. Veverku trefí hned." },
    { id: "r", jmeno: "Rozpadavá", kr: "Rozpad.", popis: "Na vrcholu oblouku se rozletí na pět šupin." },
    { id: "m", jmeno: "Mokrá", popis: "Nedělá kráter, ale sněhovou kupku." },
    { id: "x", jmeno: "Šišková bomba", kr: "Bomba", popis: "Tiká a pak obrovský výbuch. Pozor, zasáhne i tebe!" },
    { id: "a", jmeno: "Žaludový rozptil", kr: "Žaludy", popis: "Šest žaludů naráz do vějíře." },
    { id: "k", jmeno: "Kaštan", popis: "Ťukni za letu: vyrazí rovně a prorazí kostku." },
    { id: "p", jmeno: "Padavka", popis: "Ťukni za letu: spadne kolmo dolů." },
    { id: "n", jmeno: "Rolnička", popis: "Třikrát se odrazí a cinká.", hint: "Třikrát se odrazí a cinká.", tap: "" },
    { id: "g", jmeno: "Perníček", popis: "Ťukni: bouchne hned.", hint: "Jde k soupeři a pak bouchne.", tap: "bouchne hned" },
    { id: "c", jmeno: "Kapr", popis: "Klouže po zemi a shazuje čepice.", hint: "Klouže po zemi a shazuje čepice.", tap: "" },
    { id: "h", jmeno: "Cukrová hůl", kr: "Hůl", popis: "Přitáhne soupeři čepici k tobě.", hint: "Přitáhne soupeři čepici k tobě.", tap: "" },
    { id: "j", jmeno: "Prskavka", popis: "Ťukni: spustí déšť jisker.", hint: "Letí a sype jiskry.", tap: "spustí déšť jisker" },
    { id: "u", jmeno: "Valící koule", kr: "Valí se", popis: "Kutálí se z kopce a roste.", hint: "Kutálí se z kopce a roste.", tap: "" },
    { id: "i", jmeno: "Mrznoucí rampouch", kr: "Led", popis: "Zmrazí zasaženého na jedno kolo.", hint: "Zmrazí zasaženého na jedno kolo.", tap: "" },
    { id: "f", jmeno: "Kouzelná vločka", kr: "Vločka", popis: "Letí líně, vítr ji nechává. První zeď nebo strom projde skrz.", hint: "Letí líně, vítr ji nechává. První zeď nebo strom projde skrz.", tap: "" },
    { id: "l", jmeno: "Uhlík", popis: "Těžký a rychlý. Zasažený ztratí čepici i jednu speciální šišku.", hint: "Těžký a rychlý. Zasažený ztratí čepici i jednu speciální šišku.", tap: "" }
  ];
  var VSECHNY_SISKY = "sebozrmxakpngchjuifl";

  var ZVIRATA = [
    { id: "veverka", jmeno: "Veverka" }, { id: "liska", jmeno: "Liška" }, { id: "zajic", jmeno: "Zajíc" },
    { id: "jezek", jmeno: "Ježek" }, { id: "medved", jmeno: "Medvídek" }, { id: "sova", jmeno: "Sova" },
    { id: "jelen", jmeno: "Jelínek" }, { id: "jezevec", jmeno: "Jezevec" }, { id: "vlk", jmeno: "Vlček" },
    { id: "divocak", jmeno: "Divočák" }
  ];

  var EMOJI = ["\uD83D\uDC4F", "\uD83D\uDE02", "\uD83D\uDE31", "\uD83C\uDF84", "\u2744\uFE0F", "\uD83D\uDC3F\uFE0F"];

  function esc(s) {
    return String(s === undefined || s === null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function mistnost() {
    var m = "doma";
    try {
      var r = /[?&]m=([^&#]*)/.exec(location.search);
      if (r) m = decodeURIComponent(r[1]).toLowerCase();
    } catch (e) {}
    return /^[a-z0-9]{1,12}$/.test(m) ? m : "doma";
  }

  function sisku(id) {
    for (var i = 0; i < SISKY.length; i++) if (SISKY[i].id === id) return SISKY[i];
    return SISKY[0];
  }

  // role: "tv" | "hrac". handlers: {lobby(m), stav(s), zprava(m), spojeni(bool)}
  function pripoj(role, mistn, handlers) {
    handlers = handlers || {};
    var ws = null;
    var obj = { pripojeno: false, posli: posli, zavri: zavri };
    var pokus = 0;
    var pingCasovac = 0;
    var obnovCasovac = 0;
    var konec = false;
    var nahrazen = false;

    function adresa() {
      var proto = location.protocol === "https:" ? "wss:" : "ws:";
      return proto + "//" + location.host + "/ws?role=" + (role === "tv" ? "tv" : "hrac") + "&m=" + encodeURIComponent(mistn || "doma");
    }

    function nastavSpojeni(v) {
      if (obj.pripojeno === v) return;
      obj.pripojeno = v;
      if (handlers.spojeni) { try { handlers.spojeni(v); } catch (e) { if (global.console) console.error(e); } }
    }

    function posli(o) {
      if (!ws || ws.readyState !== 1) return false;
      try { ws.send(typeof o === "string" ? o : JSON.stringify(o)); return true; } catch (e) { return false; }
    }

    function zavri() {
      konec = true;
      clearInterval(pingCasovac);
      clearTimeout(obnovCasovac);
      if (ws) { try { ws.close(); } catch (e) {} }
    }

    function naplanuj() {
      if (konec || nahrazen) return;
      clearTimeout(obnovCasovac);
      var cekani = Math.min(8000, 400 * Math.pow(1.7, pokus)) + Math.random() * 300;
      pokus++;
      obnovCasovac = setTimeout(otevri, cekani);
    }

    function otevri() {
      if (konec) return;
      if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
      var s;
      try { s = new WebSocket(adresa()); } catch (e) { naplanuj(); return; }
      ws = s;
      s.onopen = function () {
        if (ws !== s) return;
        pokus = 0;
        nastavSpojeni(true);
        clearInterval(pingCasovac);
        pingCasovac = setInterval(function () { posli('{"t":"ping"}'); }, 25000);
      };
      s.onmessage = function (ev) {
        if (ws !== s) return;
        var m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || typeof m.t !== "string") return;
        try {
          if (m.t === "pong") return;
          if (m.t === "lobby" && handlers.lobby) handlers.lobby(m);
          else if (m.t === "stav" && handlers.stav) handlers.stav(m.s);
          else if (m.t === "nahrazen") nahrazen = true;
          if (handlers.zprava) handlers.zprava(m);
        } catch (e) { if (global.console) console.error(e); }
      };
      s.onclose = function () {
        if (ws !== s) return;
        clearInterval(pingCasovac);
        nastavSpojeni(false);
        naplanuj();
      };
      s.onerror = function () { /* onclose následuje */ };
    }

    if (global.document && document.addEventListener) {
      document.addEventListener("visibilitychange", function () {
        if (document.hidden || konec || nahrazen) return;
        if (!ws || ws.readyState > 1) { pokus = 0; clearTimeout(obnovCasovac); otevri(); }
        else if (ws.readyState === 1) posli('{"t":"ping"}');
      });
    }
    if (global.addEventListener) {
      global.addEventListener("online", function () {
        if (!konec && !nahrazen && (!ws || ws.readyState > 1)) { pokus = 0; clearTimeout(obnovCasovac); otevri(); }
      });
    }

    otevri();
    return obj;
  }

  global.Sisky = { BARVY: BARVY, SISKY: SISKY, VSECHNY_SISKY: VSECHNY_SISKY, ZVIRATA: ZVIRATA, EMOJI: EMOJI, esc: esc, mistnost: mistnost, sisku: sisku, pripoj: pripoj };
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this);
