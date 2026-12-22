import { Hra } from '../tv-src/pravidla.js';
import { rozptylTer } from '../tv-src/dekor.js';
import { heightAt } from '../tv-src/fyzika.js';
for (let s=1;s<=4;s++){
const g = new Hra({seed: s*131+2, uroven: 2}); g.nastavLide(Array.from({length:6},(_, i)=>({pid:'p'+i,jmeno:'J'+i,barva:i}))); g.start();
for (const c of g.cile){ const r=rozptylTer(g.h,c.x,1.5).rozdil; if(r>1.2){ let t=''; for(let x=c.x-5;x<=c.x+5;x++) t+=x.toFixed(0)+':'+heightAt(g.h,x).toFixed(1)+'/'+(g.pevny?g.pevny[Math.round(x/(160/(g.h.length-1)))].toFixed(1):'-')+' '; console.log(c.typ,c.x.toFixed(1),r.toFixed(2),'orig',g.u.cile[c.id-1].x.toFixed(1),t);} }}
