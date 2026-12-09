/* Rede primeiro; login e rascunhos não são armazenados neste cache. */
const C='sndj-v2';
self.addEventListener('install',e=>{self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('sndj-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const freshWindowsApp=u.pathname.endsWith('/app.js')&&u.searchParams.has('windows-build');
  const disposable=freshWindowsApp||u.searchParams.has('_sndj_atualizar');
  const key=freshWindowsApp?new URL(u.pathname,u.origin).href:e.request;
  const online=fetch(e.request).then(r=>{
    if(r.ok&&(!disposable||freshWindowsApp)){
      const clone=r.clone();
      caches.open(C).then(c=>c.put(key,clone)).catch(()=>{});
    }
    return r;
  });
  e.respondWith(online.catch(()=>disposable&&!freshWindowsApp?Response.error():caches.match(key).then(r=>r||Response.error())));
});
