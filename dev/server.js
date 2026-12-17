// Local stand-in for the hosted site: serves index.html and /api/save with saves held in memory.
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
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(await readFile(new URL('../index.html', import.meta.url))); return; }
  res.writeHead(404); res.end();
}).listen(port, () => console.log('http://localhost:' + port));
