# Šišková bitva (Pinecone Battle)

[English version](README.en.md)

Vánoční party hra pro celou rodinu: **televize je herní plocha, mobily jsou praky**.
2–8 hráčů v jedné místnosti, nic se neinstaluje – každý naskenuje QR kód z televize a hraje v prohlížeči mobilu.
Kdo hraje sám, dostane tři počítačové soupeře – v úvodním menu je jde vypnout, pak hraje jen tolik zvířátek, kolik se připojí lidí (aspoň dva).

Hra je tahová „dělostřelecká“ hra s vlastním vzhledem staré vánoční pohlednice: deset lesních zvířátek
v čepicích a šálách stojí na zasněžených kopcích a střílí po sobě šiškami z praku. Kdo přijde o všechny
čepice, vypadává. Vyhrává ten, kdo si čepici udrží jako poslední.

![Ikona](docs/screenshots/00-ikona.png)

## Snímky

| Televize | |
|---|---|
| ![Lobby s QR kódem](docs/screenshots/01-lobby.jpg) Lobby: QR kód, návod, hráči | ![Úvodní cedule](docs/screenshots/02-intro.jpg) Úvodní obrázek úrovně |
| ![Paseka](docs/screenshots/03-paseka.jpg) 1. úroveň Paseka | ![Smrkový les](docs/screenshots/04-smrkovy-les.jpg) 5. úroveň Smrkový les |
| ![Sněhová pevnost](docs/screenshots/05-snehova-pevnost.jpg) 8. úroveň Sněhová pevnost, 8 hráčů | ![Půlnoční hřeben](docs/screenshots/06-pulnocni-hreben.jpg) 9. úroveň Půlnoční hřeben |
| ![Vánoční stromeček](docs/screenshots/07-vanocni-stromecek.jpg) 10. úroveň – finále na stromě | ![Ježíšek a zlaté prasátko](docs/screenshots/08-jezisek-prasatko.jpg) Ježíšek nese dárek, zlaté prasátko |
| ![Finále](docs/screenshots/09-finale.jpg) Šampion Vánoc | |

| Mobil | | |
|---|---|---|
| ![Prak](docs/screenshots/10-mobil-prak.jpg) | ![Čekání](docs/screenshots/11-mobil-cekani.jpg) | ![Výhra](docs/screenshots/12-mobil-vyhra.jpg) |
| Tvůj tah – natáhni prak | Čekání na tah | Konec úrovně |

## Jak se hraje

1. Na televizi se otevře hra (aplikace na Samsungu nebo adresa `/tv/` v prohlížeči). Ukáže QR kód.
2. Každý hráč naskenuje kód, zadá jméno, vybere zvířátko a barvu.
3. Hraje se v pevném pořadí (zamíchá se jen na začátku hry), takže nikdo nečeká déle než ostatní. Kdo je na tahu, natáhne prstem prak na mobilu dolů a pustí. Šiška letí na televizi, fouká vítr (větrný rukáv).
4. Zásah sundá čepici. Výbuchy ukusují kopce, ledové bloky a stromy padají.
5. Bonusové cíle (dárky, rolničky, krmelec, zlaté prasátko) dávají lepší střelivo:
   sněhová koule, kouzelná vločka, uhlík, mrazivý rampouch, valící se koule…
6. Od 5. kola sundá zásah dvě čepice, od 7. kola platí „Poslední svíčka“ – jediný zásah vyřadí. Po 12 kolech rozhoduje počet čepic.
7. Deset úrovní, poslední je velký vánoční strom. Na konci se vyhlásí Šampion Vánoc.

## Schéma

```mermaid
flowchart LR
  subgraph TV["Televize (Samsung Tizen / prohlížeč)"]
    W["tv-app/<br/>obal aplikace<br/>(ikona, přesměrování)"] --> G["/tv/ – hra<br/>tv-src/*.js → public/tv/hra.js<br/>fyzika, pravidla, kreslení, zvuk"]
  end
  subgraph CF["Cloudflare Worker siskova-bitva"]
    A["statické soubory<br/>public/"]
    R["Durable Object Mistnost<br/>(jedna místnost = jedna hra)<br/>přeposílá zprávy"]
  end
  subgraph M["Mobily hráčů"]
    P["/ – ovladač s prakem<br/>public/index.html"]
  end
  W -- "HTTPS" --> A
  G <-- "WebSocket /ws?role=tv&m=místnost" --> R
  P <-- "WebSocket /ws?role=hrac&m=místnost" --> R
  P -- "QR kód z televize" -.-> A
```

**Kdo co dělá**

- **Televize je autorita hry.** Simuluje let šišek, terén, zásahy, pravidla a roboty. Stav hry posílá ve
  snímcích (`snapshot`) všem mobilům.
- **Worker s Durable Objectem `Mistnost`** je jen přeposílač zpráv mezi televizí a mobily jedné místnosti
  (místnost `m` = `[a-z0-9]{1,12}`). Nic neukládá, nepočítá a nezná pravidla.
- **Mobil** je hloupý ovladač: přihlášení do hry, výběr střeliva, natažení praku (úhel a síla) a zobrazení
  stavu, který pošle televize.

**Průběh jednoho tahu**

```mermaid
sequenceDiagram
  participant M as Mobil hráče na tahu
  participant R as Worker (Mistnost)
  participant T as Televize
  participant O as Ostatní mobily
  T->>R: snapshot (na tahu: hráč X, vítr, odpočet)
  R->>M: snapshot
  R->>O: snapshot
  M->>R: tah {úhel, síla, šiška}
  R->>T: tah
  T->>T: let šišky, dopad, zásahy, krátery
  T->>R: snapshot (fáze let → usazení → další hráč)
  R->>M: snapshot
  R->>O: snapshot
```

## Struktura repozitáře

| Cesta | Obsah |
|---|---|
| `tv-src/` | zdroj televizní hry (ES moduly): `hra.js` smyčka, `pravidla.js` pravidla a stav, `fyzika.js`, `urovne.js` generátor kopců, `plocha.js`/`kresba.js` kreslení, `hud.js` nápisy, `hudba.js`/`zvuk.js` hudba a zvuky |
| `public/tv/` | sestavená televizní hra (`hra.js` z esbuild) a `tv.css` |
| `public/index.html` | ovladač pro mobil (čisté ES5, běží i na starších telefonech) |
| `public/spr/`, `public/tex/`, `public/zvuk/` | obrázky postav a kulis, textury, zvukové efekty |
| `src/worker.js` | Cloudflare Worker + Durable Object `Mistnost` |
| `tv-app/` | obal aplikace pro televizi Samsung (Tizen `.wgt`) |
| `test/` | testy (fyzika, úrovně, přeposílání, hudba) a nástroje na automatické hraní a snímky |
| `nastroje/` | skripty na přípravu obrázků a zvuků |
| `SPEC.md` | technická specifikace protokolu a pravidel |

## Spuštění

```bash
npm install
npm run build                 # tv-src → public/tv/hra.js (esbuild, cíl Chrome 63)
npx wrangler dev --port 8791  # místně: televize http://localhost:8791/tv/ , mobil http://<IP-PC>:8791/?m=<místnost>
npx wrangler deploy           # nasazení na vlastní Cloudflare účet
```

Testy: `node test/fyzika.test.mjs`, `node test/urovne.test.mjs`, `node test/relay.test.mjs`,
`node test/kontrola.test.mjs`, `node test/hudba.test.mjs`.

Užitečné parametry televize: `?demo=4` (hra s roboty), `?uroven=5`, `?q=nizka|stredni|vysoka`, `?m=<místnost>`.

## Televize Samsung

Hra běží v televizi jako samostatná aplikace bez počítače. Aplikace v `tv-app/` jen otevře `/tv/` z webu,
takže každá nová verze hry se v televizi objeví sama.

1. Upravte v `tv-app/config.xml` a `tv-app/app.js` adresu na svůj nasazený Worker.
2. Na televizi: Aplikace → na ovladači `1 2 3 4 5` → Developer mode ON, Host PC IP = IP počítače → restart TV.
3. Tizen Studio CLI: `tizen package -t wgt -s <profil> -- tv-app` a `tizen install -n <soubor>.wgt -s <IP-TV>:26101`.

Pozor: Tizen zakazuje vložené `<script>` a `<style>` v obalu aplikace (jinak je černá obrazovka),
proto jsou v `app.js` a `app.css`. Televize (Tizen 5) má Chromium 63 – hra se proto sestavuje pro tento cíl.
Po instalaci doporučujeme vývojářský režim zase vypnout.

## Zdroje a licence

- **Hudba** se skládá přímo v kódu (`tv-src/hudba.js`, Web Audio). Nepoužívá žádné nahrávky ani koledy.
- **Zvukové efekty** v `public/zvuk/` byly vygenerovány v Adobe Firefly (Sound Effects), další zvuky
  syntetizuje `tv-src/zvuk.js`.
- **Obrázky** (zvířátka, kulisy, úvodní obrázky, ikona) byly vygenerovány AI (Adobe Firefly, ChatGPT)
  a upraveny skripty v `nastroje/`.
- **Hudba z Hudební banky ani jiná placená hudba ve hře není.** Pokud byste do hry chtěli přidat
  hudbu z Hudební banky (hudebnibanka.cz) nebo jiné knihovny, musíte si sami dojednat licenci
  s jejím vlastníkem. Jinak použijte vlastní hudbu nebo hudbu s volnou licencí (např. CC0, CC BY
  s uvedením autora).

Projekt je rodinná, nekomerční hra.
