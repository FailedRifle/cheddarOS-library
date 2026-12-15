importScripts('./parts-manifest.js');
const manifest=self.CHUCHEL_PARTS;
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{if(event.data?.type==='build-version')event.ports[0]?.postMessage(manifest.build);});
async function notify(data){for(const client of await self.clients.matchAll())client.postMessage(data);}
async function readPart(part){
 let cache=null;try{cache=await caches.open('chuchel-parts-v1');}catch{}
 const url=new URL(part.url,self.registration.scope);
 let response=null;try{response=await cache?.match(url);}catch{}
 let cached=!!response;
 for(let attempt=0;attempt<2;attempt++){
  if(!response)response=await fetch(url,{cache:'no-store'});
  if(!response.ok)throw Error('Download failed ('+response.status+'): '+part.url);
  const bytes=new Uint8Array(await response.arrayBuffer());
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(bytes.byteLength===part.size&&sha===part.sha256){if(!cached&&cache){try{await cache.put(url,new Response(bytes));}catch{}}return bytes;}
  try{await cache?.delete(url);}catch{}response=null;cached=false;
 }
 throw Error('Checksum or size mismatch: '+part.url);
}
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url),base=new URL(self.registration.scope);
 if(url.origin!==base.origin||event.request.method!=='GET')return;
 const name=decodeURIComponent(url.pathname.slice(base.pathname.length)),asset=manifest.assets[name];
 if(!asset)return;
 event.respondWith((async()=>{
  let index=0,loaded=0;
  const stream=new ReadableStream({async pull(controller){
   try{
    if(index===asset.parts.length){controller.close();return;}
    const bytes=await readPart(asset.parts[index++]);loaded+=bytes.byteLength;
    controller.enqueue(bytes);
    await notify({type:'asset-progress',name,loaded,total:asset.size});
   }catch(error){await notify({type:'asset-error',message:error.message});controller.error(error);}
  }});
  return new Response(stream,{headers:{'Content-Type':'application/octet-stream','Content-Length':String(asset.size),'Cache-Control':'no-store'}});
 })());
});
