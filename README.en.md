# Pinecone Battle (Šišková bitva)

[Česká verze](README.md)

A Christmas party game for the whole family: **the TV is the playing field, the phones are slingshots**.
2–8 players in one room, nothing to install – everyone scans the QR code on the TV and plays in the phone's browser.
A single player gets three computer opponents – they can be switched off in the lobby, then only as many animals play as people joined (at least two).

It is a turn-based artillery game with its own old-Christmas-postcard look: ten forest animals in knitted
hats and scarves stand on snowy hills and shoot pinecones at each other with slingshots. Lose all your hats
and you are out. The last one still wearing a hat wins.

The game texts are in Czech.

![Icon](docs/screenshots/00-ikona.png)

## Screenshots

| TV | |
|---|---|
| ![Lobby](docs/screenshots/01-lobby.jpg) Lobby: QR code, how to play, players | ![Intro](docs/screenshots/02-intro.jpg) Level intro picture |
| ![Level 1](docs/screenshots/03-paseka.jpg) Level 1 Meadow | ![Level 5](docs/screenshots/04-smrkovy-les.jpg) Level 5 Spruce forest |
| ![Level 8](docs/screenshots/05-snehova-pevnost.jpg) Level 8 Snow fortress, 8 players | ![Level 9](docs/screenshots/06-pulnocni-hreben.jpg) Level 9 Midnight ridge |
| ![Level 10](docs/screenshots/07-vanocni-stromecek.jpg) Level 10 – finale on the Christmas tree | ![Angel and piglet](docs/screenshots/08-jezisek-prasatko.jpg) The Christmas angel brings a gift; golden piglet bonus |
| ![Finale](docs/screenshots/09-finale.jpg) Christmas Champion | |

| Phone | | |
|---|---|---|
| ![Slingshot](docs/screenshots/10-mobil-prak.jpg) | ![Waiting](docs/screenshots/11-mobil-cekani.jpg) | ![Win](docs/screenshots/12-mobil-vyhra.jpg) |
| Your turn – pull the slingshot | Waiting for your turn | End of level |

## How to play

1. Open the game on the TV (the Samsung app, or `/tv/` in any browser). It shows a QR code.
2. Each player scans it, types a name and picks an animal and a colour.
3. Turns follow a fixed order (shuffled once at the start), so nobody waits longer than the others. The player on turn pulls the slingshot down on the phone and lets go. The pinecone flies on the TV; mind the wind (windsock).
4. A hit knocks off a hat. Explosions bite into the hills; ice blocks and trees fall.
5. Bonus targets (gifts, bells, a feeder, the golden piglet) give better ammo:
   snowball, magic snowflake, coal, freezing icicle, rolling snowball…
6. From round 5 a hit takes two hats, from round 7 it is "the last candle" (sudden death) – one hit and you are out. After 12 rounds the hat count decides.
7. Ten levels, the last one is a giant Christmas tree. At the end the Christmas Champion is crowned.

## Architecture

```mermaid
flowchart LR
  subgraph TV["TV (Samsung Tizen / browser)"]
    W["tv-app/<br/>app wrapper<br/>(icon, redirect)"] --> G["/tv/ – the game<br/>tv-src/*.js → public/tv/hra.js<br/>physics, rules, drawing, sound"]
  end
  subgraph CF["Cloudflare Worker siskova-bitva"]
    A["static files<br/>public/"]
    R["Durable Object Mistnost<br/>(one room = one game)<br/>message relay"]
  end
  subgraph M["Players' phones"]
    P["/ – slingshot controller<br/>public/index.html"]
  end
  W -- "HTTPS" --> A
  G <-- "WebSocket /ws?role=tv&m=room" --> R
  P <-- "WebSocket /ws?role=hrac&m=room" --> R
  P -- "QR code from the TV" -.-> A
```

- **The TV is the game authority.** It simulates pinecone flight, terrain, hits, rules and bots, and sends
  the game state as snapshots to all phones.
- **The Worker with the `Mistnost` Durable Object** only relays messages between the TV and the phones of
  one room (`m` = `[a-z0-9]{1,12}`). It stores nothing and knows no rules.
- **The phone** is a thin controller: join, choose ammo, pull the slingshot (angle and power), and show the
  state the TV sends.

```mermaid
sequenceDiagram
  participant M as Phone on turn
  participant R as Worker (Mistnost)
  participant T as TV
  participant O as Other phones
  T->>R: snapshot (on turn: player X, wind, timer)
  R->>M: snapshot
  R->>O: snapshot
  M->>R: shot {angle, power, ammo}
  R->>T: shot
  T->>T: flight, impact, hits, craters
  T->>R: snapshot (flight → settle → next player)
  R->>M: snapshot
  R->>O: snapshot
```

## Repository layout

| Path | Contents |
|---|---|
| `tv-src/` | TV game source (ES modules): `hra.js` loop, `pravidla.js` rules and state, `fyzika.js`, `urovne.js` hill generator, `plocha.js`/`kresba.js` drawing, `hud.js` overlays, `hudba.js`/`zvuk.js` music and sound |
| `public/tv/` | built TV game (`hra.js` from esbuild) and `tv.css` |
| `public/index.html` | phone controller (plain ES5, runs on older phones too) |
| `public/spr/`, `public/tex/`, `public/zvuk/` | character and scenery images, textures, sound effects |
| `src/worker.js` | Cloudflare Worker + Durable Object `Mistnost` |
| `tv-app/` | Samsung TV app wrapper (Tizen `.wgt`) |
| `test/` | tests (physics, levels, relay, music) and tools for automated play and screenshots |
| `nastroje/` | image and sound preparation scripts |
| `SPEC.md` | technical spec of the protocol and rules |

## Running

```bash
npm install
npm run build                 # tv-src → public/tv/hra.js (esbuild, target Chrome 63)
npx wrangler dev --port 8791  # local: TV http://localhost:8791/tv/ , phone http://<PC-IP>:8791/?m=<room>
npx wrangler deploy           # deploy to your own Cloudflare account
```

Tests: `node test/fyzika.test.mjs`, `node test/urovne.test.mjs`, `node test/relay.test.mjs`,
`node test/kontrola.test.mjs`, `node test/hudba.test.mjs`.

Useful TV parameters: `?demo=4` (game with bots), `?uroven=5`, `?q=nizka|stredni|vysoka`, `?m=<room>`.

## Samsung TV

The game runs on the TV as a standalone app, no PC needed. The app in `tv-app/` just opens `/tv/` from the web,
so every new version of the game appears on the TV automatically.

1. Change the URL in `tv-app/config.xml` and `tv-app/app.js` to your deployed Worker.
2. On the TV: Apps → press `1 2 3 4 5` on the remote → Developer mode ON, Host PC IP = your PC → restart the TV.
3. Tizen Studio CLI: `tizen package -t wgt -s <profile> -- tv-app` and `tizen install -n <file>.wgt -s <TV-IP>:26101`.

Note: Tizen blocks inline `<script>` and `<style>` in the app wrapper (you get a black screen), which is why
they live in `app.js` and `app.css`. The TV (Tizen 5) runs Chromium 63, so the game is built for that target.
Turn developer mode off again after installing.

## Sources and licensing

- **Music** is composed in code (`tv-src/hudba.js`, Web Audio). No recordings, no carols.
- **Sound effects** in `public/zvuk/` were generated with Adobe Firefly (Sound Effects); more sounds are
  synthesized by `tv-src/zvuk.js`.
- **Images** (animals, scenery, intro pictures, icon) were generated with AI (Adobe Firefly, ChatGPT)
  and processed by the scripts in `nastroje/`.
- **No music from Hudební banka or any other paid library is included.** If you want to add music from
  Hudební banka (hudebnibanka.cz) or another library, you must arrange a licence with its owner yourself.
  Otherwise use your own music or freely licensed music (e.g. CC0, or CC BY with attribution).

This is a non-commercial family game.
