const VERSION = 'ryadom-6'
const files = [
  './','./index.html','./app.js','./model.js','./sync.js','./style.css','./weeks.js','./weights.js','./icons.js','./manifest.webmanifest',
  './assets/bloom.svg','./assets/field.webp','./assets/icon180.png','./assets/icon192.png','./assets/icon512.png',
  ...Array.from({length:36},(_,i)=>'./assets/'+(i+6)+'.webp'),
  ...['latin','cyrillic'].flatMap(sub=>['inter-400','inter-500','inter-600','garamond-600'].map(font=>'./fonts/'+font.replace('-','-'+sub+'-')+'.woff2'))
]
const scope=self.registration.scope
const assets=new Set(files.map(path=>new URL(path,scope).href))
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(VERSION)
  await cache.addAll(files.map(path=>new Request(new URL(path,scope),{cache:'reload'})))
  await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith('ryadom-')&&k!==VERSION)await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return
  const url=new URL(e.request.url)
  if(url.origin!==location.origin)return
  url.search=''
  // The home-screen bookmark can include the hash of an open tab.
  url.hash=''
  if(!assets.has(url.href))return
  e.respondWith((async()=>{
    const cache=await caches.open(VERSION)
    const stored=await cache.match(url.href)
    if(stored)return stored
    const res=await fetch(e.request)
    if(res.ok)await cache.put(url.href,res.clone())
    return res
  })())
})
self.addEventListener('message',e=>{
  if(e.data==='verify')e.waitUntil((async()=>{
    const cached=new Set((await (await caches.open(VERSION)).keys()).map(r=>r.url))
    e.ports[0].postMessage([...assets].every(url=>cached.has(url)))
  })())
})
