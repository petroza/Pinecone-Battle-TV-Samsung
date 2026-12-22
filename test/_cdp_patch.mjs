import WebSocket from 'ws';
const [,, url, mode] = process.argv;
const ws = new WebSocket(url); let id = 0; const pend = {};
const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.on('message', d => { const m = JSON.parse(d); if (m.id && pend[m.id]) pend[m.id](m); });
const PATCH = `(function(){var P=CanvasRenderingContext2D.prototype,o=P.drawImage,C=new Map();P.drawImage=function(im,sx,sy,sw,sh,dx,dy,dw,dh){if(arguments.length===9&&im instanceof HTMLImageElement&&im.naturalWidth*im.naturalHeight>2e6&&im.complete){var bw=Math.max(1,Math.ceil(dw/2)*2),bh=Math.max(1,Math.ceil(dh*bw/dw)),k=im.src+'|'+sx+','+sy+','+bw,c=C.get(k);if(!c){c=document.createElement('canvas');c.width=bw;c.height=bh;o.call(c.getContext('2d'),im,sx,sy,sw,sh,0,0,bw,bh);C.set(k,c);}return o.call(this,c,dx,dy,dw,dh);}return o.apply(this,arguments);};})();`;
ws.on('open', async () => {
  await send('Page.enable');
  if (mode === 'patch') { const r = await send('Page.addScriptToEvaluateOnNewDocument', { source: PATCH }); console.log('add', JSON.stringify(r).slice(0, 200)); }
  const r2 = await send('Page.navigate', { url: process.argv[4] || 'https://siskova-bitva.petrzavorka.workers.dev/tv/?demo=8&m=tvtest8' }); console.log('nav', JSON.stringify(r2).slice(0, 200));
  process.exit(0);
});
