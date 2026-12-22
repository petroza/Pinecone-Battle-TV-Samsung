import WebSocket from 'ws'; import fs from 'node:fs';
const ws = new WebSocket(process.argv[2]); let id=0; const pend={};
const send=(m,p)=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method:m,params:p}));});
ws.on('message',d=>{const m=JSON.parse(d); if(m.id&&pend[m.id]) pend[m.id](m);});
ws.on('open',async()=>{ const r=await send('Page.captureScreenshot',{format:'jpeg',quality:80}); if(r.result&&r.result.data){fs.writeFileSync(process.argv[3],Buffer.from(r.result.data,'base64')); console.log('ok');} else console.log(JSON.stringify(r).slice(0,300)); process.exit(0); });
