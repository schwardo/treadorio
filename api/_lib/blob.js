// Where the deployed functions keep things: a private Vercel Blob store.
import { del, get, list, put } from '@vercel/blob';

export const blob = {
  async read(path) {
    const r = await get(path, { access: 'private', useCache: false });
    return r && r.statusCode === 200 ? await new Response(r.stream).text() : null;
  },
  async write(path, text) { await put(path, text, { access: 'private', allowOverwrite: true, contentType: 'application/json' }); },
  async list(prefix) { return (await list({ prefix, limit: 1000 })).blobs.map(b => b.pathname); },
  async remove(path) { await del(path); },
};
