// měření: kolik stromků po usazení stojí na hřebeni (terén ±6 u klesá o >3 u na obou stranách)
import { heightAt, mulberry32 } from '../tv-src/fyzika.js';
import { genUroven } from '../tv-src/urovne.js';
import { usadCil, vyrovnaPolice, chraneneUseky } from '../tv-src/dekor.js';
let vrcholku = 0; const res = {}; let tot = 0, crest = 0, shelf = 0; const bad = [];
for (let c = 1; c <= 10; c++) for (const n of [2, 4, 8]) for (let s = 1; s <= +(process.env.SEEDS || 30); s++) {
  const u = genUroven(c, n, mulberry32(s * 7919 + c * 31 + n));
  if (!(u.cile || []).some((q) => q.typ === 'stromek')) continue;
  const h = Float32Array.from(u.h), h0 = Float32Array.from(u.h), pevny = u.pevny;
  const poz = [], chr = chraneneUseky(u);
  for (const q of u.cile) {
    if (q.typ === 'banka' || q.typ === 'zvonek' || q.typ === 'hvezda') continue;
    const us = usadCil(h, { typ: q.typ, x: q.x, vzduch: false }, u, [], poz, 4);
    poz.push(us.x);
    if (us.police) vyrovnaPolice(h, h0, pevny, us.x, q.typ === 'snehulak' ? 2.0 : q.typ === 'stromek' ? 2.2 : 1.5, chr);
    chr.push([us.x - 3, us.x + 3]);
    if (q.typ !== 'stromek') continue;
    tot++; if (us.police) shelf++;
    const y = heightAt(h, us.x), dl = y - heightAt(h, us.x - 6), dr = y - heightAt(h, us.x + 6);
    { let mo = -1e9; for (let dd = 2.7; dd <= 10; dd += 0.25) mo = Math.max(mo, heightAt(h, us.x - dd), heightAt(h, us.x + dd)); if (mo - y < 1.5) { vrcholku++; bad.push('VRCHOLEK ' + c + '/' + n + ' s' + s); } }
    const mis = u.mista.reduce((m, p) => Math.min(m, Math.abs(p.x - us.x)), 99);
    const k = c + '/' + n; res[k] = res[k] || { tot: 0, crest: 0 }; res[k].tot++;
    if (dl > 3 && dr > 3) { crest++; res[k].crest++; bad.push(k + ' s' + s + ' x=' + us.x.toFixed(1) + ' dl=' + dl.toFixed(1) + ' dr=' + dr.toFixed(1)); }
    if (mis < 8.6 - 1e-6) bad.push('MISTO ' + c + '/' + n + ' s' + s + ' d=' + mis.toFixed(2));
  }
}
console.log('vrcholků', vrcholku, 'stromků', tot, 'police', shelf, 'hřeben', crest);
for (const k in res) if (res[k].crest) console.log(k, res[k].crest + '/' + res[k].tot);
console.log(bad.slice(0, 40).join('\n'));
// po usazení všech cílů: rozpětí terénu ±1,5 pod stromkem (kontrola hlásí > 1,6)
{ let bad2 = 0, tot2 = 0; const li = [];
for (let c = 1; c <= 10; c++) for (const n of [2, 4, 8]) for (let s = 1; s <= +(process.env.SEEDS || 30); s++) {
  const u = genUroven(c, n, mulberry32(s * 7919 + c * 31 + n));
  const h = Float32Array.from(u.h), h0 = Float32Array.from(u.h), poz = [], chr = chraneneUseky(u), xs = [];
  for (const q of u.cile) { if (q.typ === 'banka' || q.typ === 'zvonek' || q.typ === 'hvezda') continue;
    const us = usadCil(h, { typ: q.typ, x: q.x, vzduch: false }, u, [], poz, 4); poz.push(us.x);
    if (us.police) vyrovnaPolice(h, h0, u.pevny, us.x, q.typ === 'snehulak' ? 2.0 : q.typ === 'stromek' ? 2.2 : 1.5, chr);
    chr.push([us.x - 3, us.x + 3]); xs.push([q.typ, us.x]); }
  for (const [t, x] of xs) if (t === 'stromek') { tot2++; let lo = 1e9, hi = -1e9; for (let xx = x - 1.5; xx <= x + 1.5; xx += 0.1) { const v = heightAt(h, xx); lo = Math.min(lo, v); hi = Math.max(hi, v); } if (hi - lo > 1.6) { bad2++; li.push(c + '/' + n + ' s' + s + ' x=' + x.toFixed(1) + ' r=' + (hi - lo).toFixed(2)); } }
}
console.log('stromek rozpětí ±1.5 > 1.6:', bad2, '/', tot2); console.log(li.slice(0, 15).join('\n')); }
