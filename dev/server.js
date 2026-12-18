// Local stand-in for the hosted site: serves the pages and /api/save with saves held in memory.
// Run with: node dev/server.js [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { makeHandlers } from '../api/_lib/saves.js';

const files = new Map();
const h = makeHandlers({ read: async p => files.get(p) ?? null, write: async (p, t) => { files.set(p, t); } });
const port = +process.argv[2] || 4173;
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/save' && h[req.method]) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await h[req.method](new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text()); return;
  }
  // The site's own files: index.html for a folder, else the file itself.
  const rel = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
  const ext = rel.split('.').pop(), type = { html: 'text/html', css: 'text/css' }[ext];
  if (type && !rel.includes('..')) {
    try { const body = await readFile(new URL('..' + rel, import.meta.url)); res.writeHead(200, { 'content-type': type }); res.end(body); return; } catch (e) {}
  }
  res.writeHead(404); res.end();
}).listen(port, () => console.log('http://localhost:' + port));
