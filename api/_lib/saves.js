// Server saves, of two kinds. A save code the game makes up in the browser is its own key: whoever
// holds it can read and replace that factory. A signed-in player has any number of games of their
// own, reached only through their session cookie. The two never touch: a coded factory gets into an
// account by being read and saved as a new game. The store only sees hashes of codes and player keys.
//   saves/<code hash>.json              { at, data: { S } }
//   players/<player>/games/<game>.json  { at, data: { S } }
//   players/<player>/ach.json           achievements, written only when there is a new one
import { createHash } from 'node:crypto';

export const CODE = /^[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){3}$/;
export const MAX_BYTES = 200_000;   // a full factory is a few tens of thousands

// The game writes parts of a save out as HTML, and a save code can be handed to anybody. Every text the
// game itself keeps in a factory is a plain name, so text that could be markup means it is not one.
// play/index.html checks the same, since older saves and the browser's own storage never came by here.
export function plain(v, depth = 0) {
  if (typeof v === 'string') return v.length <= 200 && !/[<>&"'`]/.test(v);
  if (v === null || typeof v !== 'object') return true;
  if (depth > 12) return false;
  for (const k in v) if (!plain(k) || !plain(v[k], depth + 1)) return false;
  return true;
}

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

export const GAME = /^[a-z0-9]{10}$/;
export const MAX_GAMES = 50;
const gameDir = p => `players/${p}/games/`, gamePath = (p, g) => gameDir(p) + g + '.json', achPath = p => `players/${p}/ach.json`;
// Accounts first held one factory, at players/<player>.json. It became the game with this id.
export const firstGame = p => createHash('sha256').update('first game of ' + p).digest('hex').slice(0, 10);

// store: { read(path) -> text or null, write(path, text), list(prefix) -> paths, remove(path) }
// player(request) -> { id } or null
export function makeHandlers(store, { now = Date.now, player = async () => null } = {}) {
  const parse = text => { try { return JSON.parse(text); } catch (e) { return null; } };
  async function current(path) {
    const text = await store.read(path), d = text == null ? null : parse(text);
    return d && typeof d.at === 'number' ? d : null;
  }
  const achOf = async p => mergeAch(parse(await store.read(achPath(p)) || '{}'), {});
  async function achAdd(p, more) {
    const have = await achOf(p), all = mergeAch(have, more);
    if (JSON.stringify(all) !== JSON.stringify(have)) await store.write(achPath(p), JSON.stringify(all));
  }
  // Turns an account's old single save into its first game. The old file goes only after the copies are written.
  async function moveOld(p) {
    const old = `players/${p}.json`, text = await store.read(old);
    if (text == null) return;
    const doc = parse(text), to = gamePath(p, firstGame(p));
    if (doc && doc.data && doc.data.S) {
      if (await store.read(to) == null) await store.write(to, JSON.stringify({ at: doc.at, data: { S: doc.data.S } }));
      await achAdd(p, doc.data.ach);
    }
    await store.write(`players/${p}/before-games.json`, text);
    await store.remove(old);
  }
  const denied = () => json(401, { error: 'Sign in, or use a save code.' });

  // Body: { prev, data, player }. prev is the `at` of the save this browser last saw (null for none).
  // If the stored save is a different one, somebody else wrote in between: answer 409 with
  // its `at` and leave it alone, so one browser cannot silently wipe out another's progress.
  // player is who the page believes is signed in: a page left open while the browser signed in as
  // somebody else must not save into their account.
  async function put(request, path, p) {
    const text = await request.text();
    if (Buffer.byteLength(text) > MAX_BYTES) return json(413, { error: 'That save is too large.' });
    const body = parse(text), S = body && body.data && body.data.S;
    if (!S || S.v !== 1 || !Array.isArray(S.slots) || !Array.isArray(S.belt) || !plain(S)) return json(400, { error: 'That is not a Treadorio factory.' });
    if (p && body.player !== p) return json(401, { error: 'This browser is signed in as someone else now.' });
    const have = await current(path);
    if (have && have.at !== body.prev) return json(409, { error: 'A different save is stored there.', at: have.at });
    if (p && !have) {
      if (body.prev != null) return json(410, { error: 'That game was deleted.' });
      if ((await store.list(gameDir(p))).length >= MAX_GAMES) return json(403, { error: `An account holds up to ${MAX_GAMES} games. Delete one first.` });
    }
    let at = now(); if (have && at <= have.at) at = have.at + 1;
    const data = { S }, old = (have && have.data) || {};
    // The to-do list and walking log are gone from the game. Keep what older saves hold, for player history
    // later, but take no new ones: nothing reads them, so they would only be free storage for anybody.
    if (!p) for (const k of ['ideas', 'log']) if (old[k]) data[k] = old[k];
    await store.write(path, JSON.stringify({ at, data }));
    if (p) await achAdd(p, body.data.ach);
    return json(200, { at });
  }
  async function getGame(p, g) {
    const doc = await current(gamePath(p, g));
    if (!doc) return json(404, { error: 'No such game.' });
    doc.data.ach = await achOf(p);
    return json(200, doc);
  }

  // /api/save, by code. A signed-in page from before accounts held several games sends no code: it
  // means the account's first game.
  const code = request => { const m = /^Bearer (\S+)$/.exec(request.headers.get('authorization') || ''); return m && CODE.test(m[1]) ? m[1] : null; };
  const save = {
    async GET(request) {
      if (request.headers.has('authorization')) {
        const c = code(request); if (!c) return denied();
        const doc = await current(codePath(c));
        return doc ? json(200, doc) : json(404, { error: 'Nothing is saved there.' });
      }
      const p = await player(request); if (!p) return denied();
      await moveOld(p.id);
      return getGame(p.id, firstGame(p.id));
    },
    async PUT(request) {
      if (request.headers.has('authorization')) { const c = code(request); return c ? put(request, codePath(c), null) : denied(); }
      const p = await player(request); if (!p) return denied();
      await moveOld(p.id);
      return put(request, gamePath(p.id, firstGame(p.id)), p.id);
    },
  };
  // /api/games: the signed-in player's games. Without ?id= GET lists them, latest first.
  const mine = async request => {
    const p = await player(request), q = new URL(request.url).searchParams, id = q.get('id');
    return { p: p && p.id, id, q, bad: !p ? denied() : id != null && !GAME.test(id) ? json(404, { error: 'No such game.' }) : null };
  };
  const games = {
    async GET(request) {
      const { p, id, bad } = await mine(request); if (bad) return bad;
      if (id) return getGame(p, id);
      await moveOld(p);
      const list = await Promise.all((await store.list(gameDir(p))).map(async path => {
        const g = path.slice(gameDir(p).length, -5), doc = GAME.test(g) ? await current(path) : null, S = doc && doc.data && doc.data.S;
        return S && { id: g, at: doc.at, order: ((S.order && S.order.idx) || 0) + 1, walked: S.walked || 0, plots: S.slots.length, credits: S.credits || 0 };
      }));
      return json(200, { games: list.filter(Boolean).sort((a, b) => b.at - a.at) });
    },
    async PUT(request) {
      const { p, id, bad } = await mine(request); if (bad) return bad;
      return id ? put(request, gamePath(p, id), p) : json(400, { error: 'Which game?' });
    },
    async DELETE(request) {
      const { p, id, q, bad } = await mine(request); if (bad) return bad;
      if (!id) return json(400, { error: 'Which game?' });
      if (q.get('player') !== p) return json(401, { error: 'This browser is signed in as someone else now.' });
      await store.remove(gamePath(p, id));
      return json(200, { ok: true });
    },
  };
  return { save, games };
}
