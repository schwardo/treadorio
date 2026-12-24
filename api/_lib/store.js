// The deployed functions' saves: a private Vercel Blob store.
import { del, get, list, put } from '@vercel/blob';
import { makeHandlers } from './saves.js';
import { auth } from './live.js';

export const { save, games } = makeHandlers({
  async read(path) {
    const r = await get(path, { access: 'private', useCache: false });
    return r && r.statusCode === 200 ? await new Response(r.stream).text() : null;
  },
  async write(path, text) { await put(path, text, { access: 'private', allowOverwrite: true, contentType: 'application/json' }); },
  async list(prefix) { return (await list({ prefix, limit: 1000 })).blobs.map(b => b.pathname); },
  async remove(path) { await del(path); },
}, { player: auth.player });
