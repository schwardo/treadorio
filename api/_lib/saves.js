// Server saves, keyed by a save code the game makes up in the browser. The code is the only
// credential: whoever holds it can read and replace that factory. (Google sign-in is planned;
// codes can be attached to accounts then.) The store only ever sees a hash of the code.
import { createHash } from 'node:crypto';

export const CODE = /^[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){3}$/;
export const MAX_BYTES = 1_000_000;

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});
const pathFor = code => 'saves/' + createHash('sha256').update(code).digest('hex') + '.json';
function codeOf(request) {
  const m = /^Bearer (\S+)$/.exec(request.headers.get('authorization') || '');
  return m && CODE.test(m[1]) ? m[1] : null;
}

// store: { read(path) -> text or null, write(path, text) }
export function makeHandlers(store, now = Date.now) {
  async function current(path) {
    const text = await store.read(path);
    if (text == null) return null;
    try { const d = JSON.parse(text); return d && typeof d.at === 'number' ? d : null; } catch (e) { return null; }
  }
  return {
    async GET(request) {
      const code = codeOf(request);
      if (!code) return json(401, { error: 'A save code is needed.' });
      const doc = await current(pathFor(code));
      return doc ? json(200, doc) : json(404, { error: 'Nothing is saved under that code.' });
    },
    // Body: { prev, data }. prev is the `at` of the save this browser last saw (null for none).
    // If the stored save is a different one, somebody else wrote in between: answer 409 with
    // its `at` and leave it alone, so one browser cannot silently wipe out another's progress.
    async PUT(request) {
      const code = codeOf(request);
      if (!code) return json(401, { error: 'A save code is needed.' });
      const text = await request.text();
      if (Buffer.byteLength(text) > MAX_BYTES) return json(413, { error: 'That save is too large.' });
      let body = null; try { body = JSON.parse(text); } catch (e) {}
      const S = body && body.data && body.data.S;
      if (!S || S.v !== 1 || !Array.isArray(S.slots) || !Array.isArray(S.belt)) return json(400, { error: 'That is not a Treadorio factory.' });
      const path = pathFor(code), have = await current(path);
      if (have && have.at !== body.prev) return json(409, { error: 'A different save is stored under that code.', at: have.at });
      let at = now(); if (have && at <= have.at) at = have.at + 1;
      await store.write(path, JSON.stringify({ at, data: body.data }));
      return json(200, { at });
    },
  };
}
