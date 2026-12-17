#!/usr/bin/env node
// Tiny static server that mirrors GitHub Pages: the repo root is served under /portfolio-demos/,
// so a root-absolute URL that would break on Pages also breaks here.
//   node scripts/serve.mjs [port]   → http://localhost:8080/portfolio-demos/
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASE = '/portfolio-demos/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

export function startServer(port = 8080) {
  const server = createServer(async (req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!url.startsWith(BASE)) { res.writeHead(404).end('Not found (everything lives under /portfolio-demos/)'); return; }
    let file = resolve(join(ROOT, url.slice(BASE.length)));
    if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
    if (/[\\/](notes|node_modules|\.git|\.superpowers|\.claude)([\\/]|$)/.test(file.slice(ROOT.length))) { res.writeHead(404).end(); return; }
    try {
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end('Not found'); }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${port}${BASE}`, close: () => new Promise((r) => server.close(r)) })));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await startServer(Number(process.argv[2]) || 8080);
  console.log(`Serving ${ROOT} at ${url}`);
}
