// Regresní kontrola CSS: node test/_r3hud_css.mjs <vystup.json>  – spočítané styly klíčových prvků HUD ve 4 stavech
import fs from 'node:fs';
import { start, stop, page, sleep } from './_r3hud_lib.mjs';
const OUT = process.argv[2];
const SEL = ['#hKolo', '#hKolo .kl', '#hKolo .ln', '#hKolo .orn.bow', '#hVitr', '#hVitr .vs', '#hVitr .orn', '#hTahC', '#hTahChip', '#hTahChip .dot', '#hTahTx', '#hTahTx .l', '#hTahJm', '#hTimer', '#hCas', '#hRing', '#hPoradi', '.chip', '.chip .nm', '.chip .dot', '.chip .hats', '.chip .win', '.chip .two', '.tag', '.tag .ti', '.tag .tn', '.tag .th',
  '#hTitle', '#hQrCard', '#hQr', '#hUrl', '#hHraci', '#hSeznam', '.slot', '.slot .sj', '.slot .dot', '.slot.volno', '#hNapoveda', '#hLocal', '#hKonecBox', '#hKW', '.kb', '.kb .tx', '.kb .nm', '.kb .tab', '.kb .hv', '.kb .ht', '#hKCol', '#hKT th', '#hKT td', '#hKT td.n', '#hKBtn', '#hKonecN', '.champ', '.cnm', '#hBrd', '#hBrd .tab', '#hBrd .nm', '#hBrd .hv', '#hBrd .ht', '#hBrd .kr', '#hBanner', '#hBanner .rib3', '#hBanner .ribt3', '#hBanner .rt2', '#hBanner .rh', '#hBanner .rd', '#hFloat .floater', '#hToast'];
const states = {
  lobby: 'http://localhost:8791/tv/?demo=3&lobby=1&m=csslob1',
  hra: 'http://localhost:8791/tv/?demo=8&uroven=3&rychle=1&uvod=0&m=csshra1',
  konec: 'http://localhost:8791/tv/?demo=8&uroven=2&rychle=1&uvod=0&m=csskon1',
  finale: 'http://localhost:8791/tv/?demo=8&uroven=10&rychle=1&uvod=0&m=cssfin1',
};
await start(9561);
const out = {};
for (const [k, url] of Object.entries(states)) {
  const p = await page(url);
  await sleep(3500);
  if (k === 'hra') { await p.ev('__hra.freeze(false); __hra.ff(8); hud=__hra.hud; hud.banner("Čepice dole!", "#e0352b"); hud.floater(300,300,"žbuch!",true); hud.plovak(500,400,"+1","sisku"); hud.toast("Test toast",5)'); await sleep(700); }
  if (k === 'konec') { await p.ev('__hra.hra.konecHry(); __hra.ff(1)'); await sleep(1200); }
  if (k === 'finale') { await p.ev('__hra.hra.finale=true; __hra.hra.sampion=Object.keys(__hra.hra.v)[1]; __hra.hra.konecHry(); __hra.ff(1)'); await sleep(1200); }
  const js = '(' + function (SEL) {
    const R = {};
    for (const s of SEL) {
      const el = document.querySelector(s); if (!el) { R[s] = null; continue; }
      const cs = getComputedStyle(el), o = {};
      for (let i = 0; i < cs.length; i++) { const n = cs[i]; if (/^(transition|animation|-webkit-animation|-webkit-transition|perspective|transform-origin|-webkit-transform-origin|inline-size|block-size|min-inline|min-block|max-inline|max-block|-webkit-logical|-webkit-margin|-webkit-padding|-webkit-border-(start|end|before|after)|-webkit-text-fill)/.test(n)) continue; o[n] = cs.getPropertyValue(n); }
      const r = el.getBoundingClientRect(); o.__rect = [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(',');
      R[s] = o;
    }
    return JSON.stringify(R);
  } + ')(' + JSON.stringify(SEL) + ')';
  out[k] = JSON.parse(await p.ev(js));
  await p.close();
}
fs.writeFileSync(OUT, JSON.stringify(out));
stop();
