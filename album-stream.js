// Only a play request from the tab holding this temporary ID can read its video.
// No credential, Drive ID or media is placed in the URL, cache or worker storage.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
const prefix=new URL('__album_play__/',self.registration.scope).href;
function ask(tab,key,offset){
 return new Promise((resolve,reject)=>{
  const ch=new MessageChannel(),end=()=>{clearTimeout(timer);ch.port1.close();};
  const timer=setTimeout(()=>{end();reject(Error('timeout'));},85000);
  ch.port1.onmessage=e=>{end();e.data?resolve(e.data):reject(Error('closed'));};
  tab.postMessage({type:'album-range',key,offset},[ch.port2]);
 });
}
async function movie(e,key){
 const tab=e.clientId&&await self.clients.get(e.clientId);
 if(!tab)return new Response(null,{status:403});
 const {size,mime}=await ask(tab,key,-1);
 const range=e.request.headers.get('Range');
 const m=/^bytes=(\d*)-(\d*)$/.exec(range||'');
 const start=m?m[1]?Number(m[1]):Math.max(0,size-Number(m[2])):0;
 const last=m&&m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1;
 if(start>last||range&&!m)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
 const headers={'Accept-Ranges':'bytes','Content-Length':String(last-start+1),'Content-Type':mime,'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin'};
 if(m)headers['Content-Range']='bytes '+start+'-'+last+'/'+size;
 let offset=start,stopped=false;
 const body=new ReadableStream({
  async pull(ctrl){
   const bytes=await ask(tab,key,offset);
   if(stopped)return;
   const part=bytes.subarray(0,last-offset+1);
   if(!part.length)throw Error('empty');
   ctrl.enqueue(part);offset+=part.length;
   if(offset>last)ctrl.close();
  },cancel(){stopped=true;}
 });
 return new Response(body,{status:m?206:200,headers});
}
self.addEventListener('fetch',e=>{
 const u=e.request.url;
 if(e.request.method!=='GET'||!u.startsWith(prefix))return;
 const key=u.slice(prefix.length);
 if(/^[a-f0-9]{32}$/.test(key))e.respondWith(movie(e,key).catch(()=>new Response(null,{status:403})));
});
