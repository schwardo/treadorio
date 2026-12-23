// Server saves, of two kinds. A save code the game makes up in the browser is its own key: whoever
// holds it can read and replace that factory. A signed-in player has one save of their own, reached
// only through their session cookie. The two never touch: a player imports a coded factory by
// reading it and saving a copy. The store only ever sees hashes of codes and player keys.
import { createHash } from 'node:crypto';

export const CODE = /^[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){3}$/;
export const MAX_BYTES = 1_000_000;

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});
const codePath = code => 'saves/' + createHash('sha256').update(code).digest('hex') + '.json';

// Achievements: id -> when it was earned (ms). Once earned they stay, whatever a later save says.
function mergeAch(a, b) {
  const out = {};
  for (const from of [a, b]) for (const id in from && typeof from === 'object' ? from : {}) {
    const t = from[id];
    if (/^[a-z0-9]{1,20}$/.test(id) && Number.isFinite(t)) out[id] = out[id] == null ? t : Math.min(out[id], t);
  }
  return out;
}

// store: { read(path) -> text or null, write(path, text) }; player(request) -> { id } or null
export function makeHandlers(store, { now = Date.now, player = async () => null } = {}) {
  async function current(path) {
    const text = await store.read(path);
    if (text == null) return null;
    try { const d = JSON.parse(text); return d && typeof d.at === 'number' ? d : null; } catch (e) { return null; }
  }
  // A code, when one is sent, always decides; the cookie counts only without one.
  async function target(request) {
    const h = request.headers.get('authorization');
    if (h != null) { const m = /^Bearer (\S+)$/.exec(h); return m && CODE.test(m[1]) ? { path: codePath(m[1]) } : null; }
    const p = await player(request);
    return p ? { path: 'players/' + p.id + '.json', player: p.id } : null;
  }
  const denied = () => json(401, { error: 'Sign in, or use a save code.' });
  return {
    async GET(request) {
      const t = await target(request);
      if (!t) return denied();
      const doc = await current(t.path);
      return doc ? json(200, doc) : json(404, { error: 'Nothing is saved there.' });
    },
    // Body: { prev, data, player }. prev is the `at` of the save this browser last saw (null for none).
    // If the stored save is a different one, somebody else wrote in between: answer 409 with
    // its `at` and leave it alone, so one browser cannot silently wipe out another's progress.
    // player is who the page believes is signed in: a page left open while the browser signed in as
    // somebody else must not save its factory over theirs.
    async PUT(request) {
      const t = await target(request);
      if (!t) return denied();
      const text = await request.text();
      if (Buffer.byteLength(text) > MAX_BYTES) return json(413, { error: 'That save is too large.' });
      let body = null; try { body = JSON.parse(text); } catch (e) {}
      const S = body && body.data && body.data.S;
      if (!S || S.v !== 1 || !Array.isArray(S.slots) || !Array.isArray(S.belt)) return json(400, { error: 'That is not a Treadorio factory.' });
      if (t.player && body.player !== t.player) return json(401, { error: 'This browser is signed in as someone else now.' });
      const have = await current(t.path);
      if (have && have.at !== body.prev) return json(409, { error: 'A different save is stored there.', at: have.at });
      let at = now(); if (have && at <= have.at) at = have.at + 1;
      const data = { S }, old = (have && have.data) || {};
      if (t.player) data.ach = mergeAch(old.ach, body.data.ach);
      // The to-do list and walking log are gone from the game. Keep what older saves hold, for player history later.
      else for (const k of ['ideas', 'log']) { const v = body.data[k] ?? old[k]; if (v) data[k] = v; }
      await store.write(t.path, JSON.stringify({ at, data }));
      return json(200, { at });
    },
  };
}
