const scope=self.registration.scope;
const name='strng-shell:'+scope+':v21';
const assets=["./app.js", "./boot.js", "./apple-touch-icon.png", "./coach.js", "./icon-192.png", "./icon-512.png", "./index.html", "./logging.js", "./manifest.webmanifest", "./model.js", "./pages.js", "./storage.js", "./strng.css", "./strng-fitness.png", "./training-data.js", "./ui.js"];
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.addAll(assets.map(x=>new Request(new URL(x,scope),{cache:'reload'}))))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('strng-shell:'+scope+':')&&k!==name).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||!u.href.startsWith(scope))return;
const file='./'+u.pathname.slice(new URL(scope).pathname.length);
const key=e.request.mode==='navigate'&&(file==='./'||file==='./index.html')?'./index.html':file;
if(assets.includes(key))e.respondWith(caches.open(name).then(async c=>(await c.match(new URL(key,scope)))||fetch(e.request)));});
