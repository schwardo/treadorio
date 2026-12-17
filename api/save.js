import { get, put } from '@vercel/blob';
import { makeHandlers } from './_lib/saves.js';

const handlers = makeHandlers({
  async read(path) {
    const r = await get(path, { access: 'private', useCache: false });
    return r && r.statusCode === 200 ? await new Response(r.stream).text() : null;
  },
  async write(path, text) {
    await put(path, text, { access: 'private', allowOverwrite: true, contentType: 'application/json' });
  },
});
const guard = fn => async request => {
  try { return await fn(request); }
  catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: 'The save service failed.' }), { status: 500, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
};
export const GET = guard(handlers.GET);
export const PUT = guard(handlers.PUT);
