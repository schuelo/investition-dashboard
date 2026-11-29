// Cache the public shell only. Never cache API responses, auth tokens or portfolio records.
const CACHE='investition-neubau-shell-1.0.0';
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(c=>c.addAll(['./style.css','./icon.svg','./manifest.json'])));self.skipWaiting();});
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('investition-neubau-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const u=new URL(event.request.url);if(event.request.method!=='GET'||u.origin!==location.origin||u.pathname.includes('/functions/')||!['style.css','icon.svg','manifest.json'].includes(u.pathname.split('/').at(-1)))return;event.respondWith(fetch(event.request).catch(()=>caches.match(event.request)));});
