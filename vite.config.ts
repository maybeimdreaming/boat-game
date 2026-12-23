import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** Emits a service worker that precaches the whole build, so the installed app works with no connection. The build before it stays too, for a page that is still running it. */
function offline(): Plugin {
  return {
    name: 'offline', apply: 'build',
    generateBundle(_, bundle) {
      const pub = fs.readdirSync('public', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.replace(/^public\//, ''));
      const files = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html'), ...pub], h = createHash('sha256');
      for (const f of Object.values(bundle)) h.update(f.type === 'chunk' ? f.code : f.source); for (const f of pub) h.update(fs.readFileSync(`public/${f}`));
      const v = `boat-${h.digest('hex').slice(0, 12)}`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const V=${JSON.stringify(v)},F=${JSON.stringify(files)};
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('boat-')&&x!==V).slice(0,-1).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;const o={ignoreSearch:true,ignoreVary:true};e.respondWith(caches.open(V).then(c=>c.match(e.request,o)).then(r=>r||caches.match(e.request,o)).then(r=>r||fetch(e.request)))});
` });
    },
  };
}
export default defineConfig({ base: './', plugins: [offline()], worker: { format: 'es' }, build: { target: 'es2023', chunkSizeWarningLimit: 900 } });
