# Šišková bitva – technical spec (shared contract for all builders)

Christmas party game, 2–8 players in one room. TV = 3D claymation side view (Three.js), phones = slingshots.
Turn-based artillery with our OWN look and rules (do not copy any existing game's names, art or levels).
All UI text in **Czech**. Code comments Czech or English. No external CDNs at runtime: every library is vendored into `public/lib/`.

## Layout (`O:\vanocnihra\hra`)

```
wrangler.jsonc          Cloudflare Worker "siskova-bitva", assets ./public, Durable Object "Mistnost"
src/worker.js           relay server (owner: SERVER builder)
public/index.html       phone client (owner: SERVER builder)
public/spolecne.js      shared WS helper `Sisky.pripoj(...)`, colours, cone table (owner: SERVER builder)
public/lib/             vendored libs (three.module.js [+ three.core.js], qrcode generator)
public/tv/index.html    TV client (owner: TV builder)
public/tv/*.js          TV modules: fyzika.js (pure logic), scena.js, postavy.js, hra.js, zvuk.js …
public/tex/             optional textures (snih.jpg, obloha.jpg) – TV must work WITHOUT them (procedural fallback)
test/                   node test scripts
```
Local run: `npx --yes wrangler@4 dev --port 8791 --ip 0.0.0.0` in `O:\vanocnihra\hra`. Never deploy.

## Roles

- **Server (Durable Object)** is a small relay: keeps the lobby (players), the last game-state blob from the TV, and forwards messages. No game rules on the server.
- **TV is the host and the only authority**: terrain, physics, turns, hats, inventory. It publishes a state blob after every change.
- **Phones** render purely from lobby + state blob and send inputs.

## WebSocket protocol

Connect: `wss://host/ws?role=tv|hrac&m=<room>` (`m` optional, default `doma`; `[a-z0-9]{1,12}`; tests use their own room).
All messages are JSON objects with `t`. Ping: client sends exactly `{"t":"ping"}`, auto-response `{"t":"pong"}`.

Phone → server:
| msg | meaning |
|---|---|
| `{t:"ahoj", pid, jmeno, barva}` | join / rejoin. `pid` = random id stored in localStorage (`sisky_pid`); `jmeno` ≤ 12 chars; `barva` 0–7 wish (server gives nearest free one). Max 8 players → `{t:"plno"}` |
| `{t:"mir", a, p}` | aiming preview, max 12/s |
| `{t:"pal", a, p, s}` | fire. `a` angle in radians (0 = right, π/2 = up, world space), `p` power 0..1, `s` cone id |
| `{t:"sber"}` | finished the waiting mini-game once |
| `{t:"smajl", e}` | emoji cheer, `e` index 0–5 |
| `{t:"start"}` / `{t:"znovu"}` | start game from lobby / play again after the end |
| `{t:"pryc"}` | leave (remove me from lobby) |

Server → phone that said ahoj: `{t:"vitej", pid, barva}` then lobby + last state.
Server → TV for every phone message except ahoj/pryc/ping: `{t:"od", pid, z:<original message>}`.
Server → everyone on any lobby change: `{t:"lobby", hraci:[{pid, jmeno, barva, on}], tv:<bool TV connected>}` (`on` = has an open socket).
TV → server: `{t:"stav", s:<state>}` – server stores it (memory + storage) and broadcasts `{t:"stav", s}` to all phones (and sends it to any newly connected socket, TV included). `{t:"vyhod", pid}` removes a player. A second TV connecting replaces the first (old one gets `{t:"nahrazen"}` and is closed).

State blob `s` (TV decides, phones only read):
```
{ faze: "lobby" | "hra" | "konec",
  kolo: 1,                      // round number
  poradi: [pid…],               // shooting order this round
  naTahu: pid | null,           // whose turn
  tahKonec: <ms epoch, TV clock> | 0,   // turn deadline (phones show remaining = tahKonec - s.ted at receipt… use `zbyva` instead)
  zbyva: 40,                    // seconds left for the turn at the time of sending
  let: false,                   // a cone is flying / world is settling → phones wait
  vitr: -1..1,                  // wind, + = to the right
  vitez: pid | null,
  hraci: { pid: { cepice: 0..3, x: 0..1 (position across the map), vpravo: bool (faces right by default),
                  sisky: { b:n, o:n, z:n, r:n, m:n },   // special cones owned (s is unlimited)
                  sber: bool } } }      // may still do the waiting mini-game this round
```

## Shared constants (`public/spolecne.js`, global `Sisky`, also loadable as plain script on the TV)

Colours (index = `barva`): 0 červená `#d8342c`, 1 modrá `#2f6fd6`, 2 zelená `#2f9e4a`, 3 žlutá `#f0c020`, 4 oranžová `#f08a1c`, 5 fialová `#8a4fd0`, 6 růžová `#f078a8`, 7 bílá `#f2efe6`.

Cones (`Sisky.SISKY`): 
| id | name | behaviour |
|---|---|---|
| `s` | Smrková | basic, unlimited, small crater (r 5) |
| `b` | Borová | heavy and round; after landing rolls downhill up to 3 s, then bursts (crater r 6) |
| `o` | Obří | 0.75× launch speed, huge crater (r 12) |
| `z` | Zmrzlá | bounces off the snow up to 2×, 3rd contact bursts (r 5); direct squirrel hit bursts at once |
| `r` | Rozpadavá | at the top of its arc splits into 5 scales fanned out; each makes a small crater (r 3) |
| `m` | Mokrá | builds a snow mound (r 8, height 6) instead of a crater |

## Game rules (TV)

- World: x 0..160, y up; view 160×90 units (16:9). Terrain = height map, 481 columns (dx = 1/3), rolling hills between y 14 and 48, generated per game from a seed (sum of a few sines + noise), always smooth at start.
- Squirrels ~5 units tall, spread evenly across the map (shuffled), standing on the terrain, each facing the centre.
- Ballistics: gravity 30 u/s², wind acceleration `vitr * 8` u/s² horizontal, launch speed `18 + p*52` u/s (Obří ×0.75), fixed step 1/120 s. Cone leaves from the slingshot ~3.5 u above the squirrel's feet.
- A burst within `r*0.8 + 1.5` of a squirrel's centre knocks off ONE hat (max one per shot per squirrel; the shooter can hit themself). Direct body hit (cone touches the body circle r 2.2 in flight) also counts and bursts there.
- Three hats = lives, worn stacked on the head. Last hat lost → squirrel is "zasypaná": sinks into the snow up to its nose, stays visible, cannot shoot; its player can only send emoji.
- Crater: lowers the height map with a smooth bowl and pushes ~60 % of the removed volume into a raised rim just outside the radius (the "pressed clay" look). Mound: adds a smooth bump.
- Avalanche: after every change, relax slopes steeper than ~50° (move material downhill, a few iterations per frame so that it is visibly sliding). Squirrels ride the terrain down; if snow rises more than 2.5 u above a squirrel's feet in one event (mound or avalanche), it loses a hat and pops back on top.
- Terrain never goes below y 3.
- Rounds: order is shuffled every round; everyone alive shoots once per round. Wind changes every round (first round weak). Turn limit 40 s; on timeout the turn is skipped.
- While aiming (`mir`) the TV shows the stretched slingshot and only the first ~0.35 s of the trajectory as dots.
- Gifts: at the start of every round from round 2, a sleigh flies across the sky and drops one gift that lands on the terrain. A burst within its radius gives the shooter one random special cone. Waiting mini-game (`sber`): once per round per player → +1 random special cone (TV enforces the once-per-round limit via `hraci[pid].sber`). Everyone starts with 1× each of `b`, `m` and one random other.
- End: one squirrel left with a hat (or none – then the last one hit wins… simply: last shooter standing; if all fall at once, the shooter loses and the one hit last… keep it simple: nobody = "remíza"). `faze:"konec"`, winner on the hilltop by the lit tree; `znovu` or OK/Enter on TV → new game with the same players.
- Players joining during a game wait in the lobby list and play from the next game. A disconnected player's turn is skipped after 8 s.
- TV keys: Enter/OK/Space = start (needs ≥ 2 players) / play again; `F` fullscreen; `M` mute.

## Look (TV) – plasticine / claymation

Reference images: `O:\vanocnihra\navrhy\sisky_styl_plastelina_nahled.jpg` (THE look) and `sisky_postavy_nahled.jpg` (squirrels and cones).
- Real 3D, side view, perspective camera with a narrow FOV (≈ 20°) far away so it reads as a diorama; gameplay strictly in the z = 0 plane. Camera eases a little towards the flying cone (max ~15 % zoom/pan) and back.
- Snow terrain = strip of clay with thickness: top surface extends in depth (z about −14 … +6) with gentle noise, plus a front cut face. Vertex normals recomputed after each deformation. White, slightly bluish in the shadows, roughness high, a fingerprint/normal texture (procedural canvas fallback; `tex/snih.jpg` if present).
- Lighting like a warm desk lamp from the upper left plus cool fill; soft shadows (PCFSoft). ACES tone mapping, sRGB output.
- Background: deep-blue clay sky (procedural gradient with visible "smeared" strokes; `tex/obloha.jpg` if present), clay stars (little 5-point extrusions) and a crescent moon, 2 layers of far hills, clay spruce trees with snow caps, a cottage with glowing windows + chimney smoke made of clay balls, a decorated tree with coloured lights, a snowman, a sled. Props are decoration only (not collidable), placed behind the gameplay plane (z < −4) or far in front.
- Squirrels built procedurally from blobs (spheres, capsules, lathe shapes): rust body, cream belly, round head, big glossy eyes, tufted ears, big S-shaped tail, small arms holding a Y slingshot, scarf in the player colour, three stacked knitted hats with pom-pom in the player colour. Slightly uneven "hand-made" (small random scale/rotation offsets).
- Stop-motion: character animation and cone spin are updated at 12 fps (quantised time), camera and physics stay smooth at 60 fps.
- Effects in clay: snow burst = white clay blobs flying and shrinking; hat flies off in an arc and lands on the snow; wind = small clay snowflakes drifting with the wind speed.
- HUD (DOM over the canvas, rounded "clay" look, large type readable from a sofa): turn order with names in player colours and hats left, wind arrow, round number, whose turn + countdown, name tag above each squirrel. Lobby: title "Šišková bitva", big QR code (URL = `location.origin + "/"` + `?m=` if not default) and joined players; squirrels hop onto the hills as people join. End screen with the winner.
- Sound: small WebAudio synth effects (stretch, whoosh, plop, hat pop, jingle), no audio files.
- Performance: target 60 fps at 3840×2160 on a normal PC / Xbox Edge, AND a usable picture on the weak Samsung TV (see "TV compatibility"). Cap render height at 2160. `?q=nizka|stredni|vysoka` forces quality; default auto: start at `stredni` (`nizka` when the UA contains "Tizen" or WebGL2 is missing), raise to `vysoka` if fps stays > 57 for 3 s, drop a level if fps < 40 for 3 s. `nizka` = render height 720, no shadow maps (dark soft blob discs under characters instead), no normal maps, fewer snowflakes, terrain depth rows reduced; `stredni` = 1080, shadow map 1024; `vysoka` = up to 2160, shadow map 2048. Keep draw calls low (merge static geometry, instancing).
- Debug hooks: `window.__hra` exposing state, and `?demo=N` (2–8) that runs a self-playing game with N bots without any server (for screenshots and soak tests).

## TV compatibility (IMPORTANT)

Petr's TV is a Samsung UE70RU7092 (2019, Tizen 5.0 = **Chromium 63**, weak GPU, probably WebGL 1 only). The game will most likely be opened there inside a Tizen web app (like his quiz), alternatively in Xbox Edge or on a PC.
- TV code is written as ES modules in `tv-src/` and **bundled + transpiled with esbuild** (`--bundle --format=iife --target=chrome63`) into `public/tv/hra.js`; `package.json` has `npm run build` (and the build output is committed to `public/`). three.js is an npm devDependency pinned to **0.162.x** (last line with WebGL 1 support), bundled in – not loaded from a CDN.
- `public/tv/index.html` loads, in this order, plain scripts: small polyfills (`globalThis`, `Array.prototype.flat`, `Object.fromEntries`, `Object.entries/values` if missing, `ResizeObserver` not used at all), `/spolecne.js`, `/lib/qrcode.js`, `hra.js`. No `type="module"` at runtime.
- No CSS `gap` for flexbox, no `aspect-ratio`, no `inset`, no `clamp()` in TV CSS (Chromium 63). Fonts: system sans-serif only.
- `public/spolecne.js` and the QR library are plain ES2015 scripts without `?.`, `??`, class fields.
- Tizen remote: OK = keyCode 13, Back = 10009 (→ `history.back()`).
- Must not crash when WebGL context creation fails: show a Czech message.

## Phone client

Portrait, touch first, `touch-action:none`, no zoom, big targets, works on iOS Safari and Android Chrome. Clay look in CSS/canvas.
1. Join: name input + pick one of 8 scarf colours (taken ones disabled) → `ahoj`. Remembers pid, name, colour.
2. Lobby: list of players, "Start" button when ≥ 2.
3. My turn: slingshot across the whole screen (canvas). Drag the pouch back: shot direction = opposite of drag, power = drag length / max. Shows angle/power arc, wind arrow on top, countdown, bottom row of cone buttons with counts. Release with power > 0.08 → `pal`; shorter = cancel. Sends `mir` while dragging (≤ 12/s). Vibrate on fire if available.
4. Waiting: whose turn it is + mini-game: tap a clay tree 12× to shake down cones → `sber` (once per round, only if `hraci[me].sber`); afterwards shows "Máš novou šišku!" with what the inventory holds.
5. Zasypaná: six big emoji buttons → `smajl` (TV shows the emoji floating up from that squirrel).
6. End: winner + "Hrát znovu".
Reconnects automatically (backoff), shows a small "Připojuji…" bar when offline. Screen wake lock if available.
