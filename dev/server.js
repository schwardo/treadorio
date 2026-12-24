// Local stand-in for the hosted site: serves the pages and the API with saves held in memory.
// It offers a pretend account to sign in with; /api/auth/login?provider=dev&as=NAME picks another.
// Run with: node dev/server.js [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { makeHandlers } from '../api/_lib/saves.js';
import { makeAuth } from '../api/_lib/auth.js';

const files = new Map();
const store = {
  read: async p => files.get(p) ?? null, write: async (p, t) => { files.set(p, t); },
  list: async prefix => [...files.keys()].filter(k => k.startsWith(prefix)), remove: async p => { files.delete(p); },
};
const auth = makeAuth({ env: { AUTH_SECRET: 'local only', ...process.env }, store, devLogin: true });
const { save, games } = makeHandlers(store, { player: auth.player, newPerDay: Infinity });
const routes = { 'GET /api/save': save.GET, 'PUT /api/save': save.PUT, 'GET /api/games': games.GET, 'PUT /api/games': games.PUT, 'DELETE /api/games': games.DELETE, 'GET /api/auth/me': auth.me, 'GET /api/auth/login': auth.login, 'POST /api/auth/logout': auth.logout };
const port = +process.argv[2] || 4173;
// The headers the hosted site sends with everything (vercel.json), so a page that they break breaks here too.
const sent = Object.fromEntries(JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8')).headers[0].headers.map(h => [h.key.toLowerCase(), h.value]));
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost:' + port);
  const route = routes[req.method + ' ' + url.pathname] || (url.pathname.startsWith('/api/auth/callback/') && auth.callback);
  if (route) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await route(new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    const head = { ...sent, ...Object.fromEntries(r.headers) }, set = r.headers.getSetCookie(); if (set.length) head['set-cookie'] = set;
    res.writeHead(r.status, head); res.end(await r.text()); return;
  }
  // The site's own files: index.html for a folder, else the file itself.
  const rel = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
  const ext = rel.split('.').pop(), type = { html: 'text/html', css: 'text/css', js: 'text/javascript' }[ext];
  if (type && !rel.includes('..')) {
    try { const body = await readFile(new URL('..' + rel, import.meta.url)); res.writeHead(200, { ...sent, 'content-type': type }); res.end(body); return; } catch (e) {}
  }
  res.writeHead(404); res.end();
}).listen(port, () => console.log('http://localhost:' + port));
