import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** Emits a service worker that precaches the program, so the installed app works with no connection. The build before it stays too, for a page that is still running it.
 *  Places are large, so each is kept only once somebody has sailed there: the page says which files it uses, and they stay until their contents change. */
function offline(): Plugin {
  return {
    name: 'offline', apply: 'build',
    generateBundle(_, bundle) {
      const pub = fs.readdirSync('public', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.replace(/\\/g, '/').replace(/^public\//, '')).filter((f) => !f.startsWith('compare/'));
      const data = pub.filter((f) => f.startsWith('data/') || f.startsWith('sounds/') || f.startsWith('models/') || f.startsWith('textures/')), film = pub.filter((f) => /^title\/.*\.(webm|mp4)$/.test(f)) /* the title's film is only for show and large, so it is never kept; its still is */, sum = (d: string | Uint8Array) => createHash('sha256').update(d).digest('hex').slice(0, 12), D = Object.fromEntries(data.map((f) => [f, sum(fs.readFileSync(`public/${f}`))]));
      D['models.html'] = sum(fs.readFileSync('models.html'));
      for (const [file, entry] of Object.entries(bundle)) {
        if (/^assets\/(pier|model-loaders|basis_transcoder)-/.test(file)) D[file] = sum(entry.type === 'chunk' ? entry.code : entry.source);
      }
      const files = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html' && !D[f]), ...pub.filter((f) => !D[f] && !film.includes(f))], h = createHash('sha256');
      for (const f of Object.values(bundle)) h.update(f.type === 'chunk' ? f.code : f.source); h.update(fs.readFileSync('index.html')); /* not in the bundle yet at this point */ for (const f of pub) h.update(D[f] ?? fs.readFileSync(`public/${f}`));
      const v = `boat-${h.digest('hex').slice(0, 12)}`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const V=${JSON.stringify(v)},F=${JSON.stringify(files)},D=${JSON.stringify(D)},P='places',inflight=new Map(),CONCURRENCY=4;
const name=u=>{const s=new URL(registration.scope).pathname,p=new URL(u).pathname;return p.startsWith(s)?p.slice(s.length):''},tag=f=>new URL(f+'?v='+D[f],registration.scope).href;
const keep=async f=>{const c=await caches.open(P),k=tag(f);const r=await c.match(k,{ignoreVary:true});if(r)return r;let p=inflight.get(f);if(!p){p=(async()=>{const res=await fetch(new URL(f,registration.scope).href,{cache:'no-cache'});if(res.ok)await c.put(k,res.clone());return res})().finally(()=>inflight.delete(f));inflight.set(f,p)}return(await p).clone()};
const keepBatch=async(list,src)=>{let idx=0,done=0;const total=list.length;const work=async()=>{while(idx<total){const f=list[idx++];try{await keep(f)}catch{}done++;if(src&&src.postMessage)try{src.postMessage({type:'offline-progress',done,total})}catch{}}};await Promise.all(Array.from({length:Math.min(CONCURRENCY,total)},work))};
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{const k=await caches.keys();await Promise.all(k.filter(x=>x.startsWith('boat-')&&x!==V).slice(0,-1).map(x=>caches.delete(x)));const c=await caches.open(P),ok=new Set(Object.keys(D).map(tag));for(const q of await c.keys())if(!ok.has(q.url))await c.delete(q);await self.clients.claim()})()));
self.addEventListener('message',e=>{const l=e.data?.keepModels?Object.keys(D).filter(f=>/^(models|assets\\/(model-loaders|pier|basis_transcoder)-)/.test(f)):(e.data&&e.data.keep||[]).filter(f=>D[f]);if(l.length)e.waitUntil(keepBatch(l,e.data?.progress?e.source:null))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||e.request.headers.has('range')||new URL(e.request.url).origin!==location.origin)return;const f=name(e.request.url);if(D[f]){e.respondWith(keep(f));return}const o={ignoreSearch:true,ignoreVary:true};e.respondWith(caches.open(V).then(c=>c.match(e.request,o)).then(r=>r||caches.match(e.request,o)).then(r=>r||fetch(e.request)))});
` });
    },
  };
}
export default defineConfig({
  base: './',
  plugins: [offline()],
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      input: { index: 'index.html', pier: 'models.html' },
      output: {
        codeSplitting: {
          groups: [
            { name: 'model-loaders', includeDependenciesRecursively: false, priority: 10, test: /GLTFLoader|KTX2Loader|ktx-parse|zstd|meshopt_decoder|RoomEnvironment|OrbitControls/ },
            { name: 'three', test: /[\\/]node_modules[\\/]three[\\/]/ },
          ],
        },
      },
    },
  },
});
