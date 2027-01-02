// Newest app first, so an update shows on the first open. If the internet is off or very slow (4 s),
// the phone's saved copy opens instead. The sheet API is never cached.
const CACHE='couplo-att-v187';
const SHELL=['./','index.html','app.js?v=183','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/logo.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).catch(()=>{}));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request,u=new URL(req.url);
  /* Share to Couplo (WhatsApp → Share → Couplo): keep the shared PDF / text for the Money tab, then open the app */
  if(req.method==='POST'&&u.origin===location.origin&&u.searchParams.has('share-target')){
    e.respondWith((async()=>{try{const f=await req.formData(),c=await caches.open('couplo-share');
      const file=f.getAll('file').find(x=>x&&x.size),text=[f.get('title'),f.get('text'),f.get('url')].filter(Boolean).join('\n');
      if(file)await c.put('./__shared-file',new Response(file,{headers:{'content-type':file.type||'application/pdf','x-name':encodeURIComponent(file.name||'statement.pdf')}}));
      if(text)await c.put('./__shared-text',new Response(text));}catch(x){}
      return Response.redirect('./?shared=1',303)})());
    return}
  if(req.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE);
    const net=fetch(req.url,{cache:'no-cache',credentials:'same-origin'}).then(r=>{if(r&&r.ok)c.put(req,r.clone()).catch(()=>{});return r});
    const cached=()=>c.match(req,{ignoreSearch:true});
    /* app.js?v=NNN: the same version opens from the phone at once (and is checked behind it). A new version has a new number,
       so always raise ?v= in index.html AND in SHELL above when app.js changes. */
    if(/\/app\.js$/.test(u.pathname)&&/[?&]v=/.test(u.search)){const same=await c.match(req);if(same){net.catch(()=>{});return same}}
    try{
      const first=await Promise.race([net,new Promise(res=>setTimeout(()=>res(null),4000))]);
      if(first)return first;
      return (await cached())||(await net);
    }catch(err){
      return (await cached())||Response.error();
    }
  })());
});
