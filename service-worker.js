importScripts('https://cdn.jsdelivr.net/npm/idb@7/build/iife/index-min.js');

const STATIC_CACHE = 'static-cache-v4';
const DYNAMIC_CACHE = 'dynamic-cache-v2';
const DATA_CACHE = 'data-cache-v2';

const APP_SHELL = [
  '/',
  '/index.html',
  '/styles.css',
  '/main.js',
  '/offline.html',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];

// --- Install
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(STATIC_CACHE).then(cache => cache.addAll(APP_SHELL))
  );
});

// --- Activate
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => ![STATIC_CACHE, DYNAMIC_CACHE, DATA_CACHE].includes(k))
            .map(k => caches.delete(k))
      )
    )
  );
});

// --- Fetch
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);

  // 1️⃣ API / datos dinámicos -> network-first
  if(url.origin === location.origin && url.pathname.startsWith('/api')){
    e.respondWith(networkFirst(req, DATA_CACHE));
    return;
  }

  // 2️⃣ App Shell -> cache-first
  if(APP_SHELL.includes(url.pathname)){
    e.respondWith(cacheFirst(req, STATIC_CACHE));
    return;
  }

  // 3️⃣ Imágenes -> stale-while-revalidate
  if(req.destination === 'image'){
    e.respondWith(staleWhileRevalidate(req, DYNAMIC_CACHE));
    return;
  }

  // 4️⃣ Cualquier otra ruta -> fallback offline
  e.respondWith(
    fetch(req).catch(() => caches.match('/offline.html'))
  );
});

// --- Estrategias ---
async function cacheFirst(req, cacheName){
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  return cached || fetch(req).then(res => {
    cache.put(req, res.clone());
    return res;
  }).catch(()=> caches.match('/offline.html'));
}

async function staleWhileRevalidate(req, cacheName){
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  const fetchPromise = fetch(req).then(res => {
    cache.put(req, res.clone());
    return res;
  }).catch(()=>{});
  return cached || fetchPromise || caches.match('/offline.html');
}

async function networkFirst(req, cacheName){
  const cache = await caches.open(cacheName);
  try{
    const fresh = await fetch(req);
    cache.put(req, fresh.clone());
    return fresh;
  }catch(err){
    const cached = await cache.match(req);
    return cached || caches.match('/offline.html');
  }
}

// --- Background Sync ---
self.addEventListener('sync', event=>{
  if(event.tag==='sync-activities'){
    console.log('📡 Background Sync recibido en SW');
    event.waitUntil(syncActividades());
  }
});

// --- IndexedDB funciones para sync ---
async function syncActividades(){
  const db = await openDB();
  const pendientes = await leerPendientes(db);
  if(pendientes.length===0) return;

  try{
    const res = await fetch('http://localhost:3000/api/sync',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(pendientes)
    });
    if(res.ok){
      await marcarSincronizadas(db,pendientes);
      console.log('✅ Actividades sincronizadas desde SW');
    }
  }catch(err){ console.error('❌ Error SW sync',err);}
}

function openDB(){
  return new Promise((resolve,reject)=>{
    const req = indexedDB.open('ActividadesDB',2);
    req.onsuccess = ()=>resolve(req.result);
    req.onerror = e=>reject(e);
  });
}

function leerPendientes(db){
  return new Promise(resolve=>{
    const tx = db.transaction('actividades','readonly');
    const store = tx.objectStore('actividades');
    const data = [];
    store.openCursor().onsuccess = e=>{
      const cursor = e.target.result;
      if(cursor){
        if(!cursor.value.sincronizado) data.push(cursor.value);
        cursor.continue();
      } else resolve(data);
    };
  });
}

function marcarSincronizadas(db,act){
  return new Promise(resolve=>{
    const tx=db.transaction('actividades','readwrite');
    const store=tx.objectStore('actividades');
    act.forEach(a=>{ a.sincronizado=true; store.put(a); });
    tx.oncomplete=resolve;
  });
}

// --- Push Notifications ---
self.addEventListener('push', event => {
  console.log('📩 Push recibido:', event);
  let data = { title: 'Notificación', body: 'Tienes un mensaje', url: '/' };

  if (event.data) {
    data = event.data.json();
  }

  const options = {
    body: data.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: data.url }
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if (client.url === event.notification.data.url && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(event.notification.data.url);
      }
    })
  );
});
