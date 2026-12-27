import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { playable, sailing } from './sailing.ts';

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.webm': 'video/webm', '.mp4': 'video/mp4', '.txt': 'text/plain',
};

export function gameServer(root: string, origin?: string) {
  const server = createServer((req, res) => {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
    const url = URL.parse(req.url ?? '', 'http://localhost');
    if (!url) return res.writeHead(400).end();
    if (url.pathname === '/crew') {
      const place = url.searchParams.get('place') ?? 'foghorn';
      if (!playable(place)) return res.writeHead(400).end('Unknown place');
      const room = randomBytes(16).toString('base64url');
      return res.writeHead(302, { 'Cache-Control': 'no-store', Location: '/?title=0&place=' + place + '&room=' + room }).end();
    }
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { return res.writeHead(400).end(); }
    const file = resolve(root, path === '/' ? 'index.html' : '.' + path);
    if (!file.startsWith(resolve(root) + sep) || path.includes('\0')) return res.writeHead(404).end();
    try {
      if (!statSync(file).isFile()) return res.writeHead(404).end();
    } catch { return res.writeHead(404).end(); }
    res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(file);
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
  sailing(server, origin);
  return server;
}

if (import.meta.main) {
  const host = process.env.HOST ?? '127.0.0.1', port = Number(process.env.PORT ?? 8080);
  const origin = process.env.PUBLIC_ORIGIN ? new URL(process.env.PUBLIC_ORIGIN).origin : undefined;
  if (!statSync('dist/index.html', { throwIfNoEntry: false })) throw new Error('Run npm run build first');
  gameServer('dist', origin).listen(port, host, () => {
    console.log('Start a sailing room at ' + (origin ?? 'http://' + host + ':' + port) + '/crew');
  });
}
