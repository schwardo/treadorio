import { get, put } from '@vercel/blob';
import { makeHandlers } from './_lib/saves.js';
import { auth, guard } from './_lib/live.js';

const handlers = makeHandlers({
  async read(path) {
    const r = await get(path, { access: 'private', useCache: false });
    return r && r.statusCode === 200 ? await new Response(r.stream).text() : null;
  },
  async write(path, text) {
    await put(path, text, { access: 'private', allowOverwrite: true, contentType: 'application/json' });
  },
}, { player: auth.player });
export const GET = guard(handlers.GET);
export const PUT = guard(handlers.PUT);
