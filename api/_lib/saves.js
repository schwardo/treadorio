// Server saves, of two kinds. A save code the game makes up in the browser is its own key: whoever
// holds it can read and replace that factory. A signed-in player has any number of games of their
// own, reached only through their session cookie. The two never touch: a coded factory gets into an
// account by being read and saved as a new game. The store only sees hashes of codes and player keys.
//   saves/<code hash>.json              { at, data: { S } }
//   players/<player>/games/<game>.json  { at, data: { S } }
//   players/<player>/ach.json           achievements, written only when there is a new one
//   players/<player>/walked.json        metres walked in games since deleted, by game
//   limits/<day>/<address hash>/<code hash>   empty: a new code saved from that address that day
import { createHash } from 'node:crypto';
import '../../play/check.js';

export const CODE = /^[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){3}$/;
export const MAX_BYTES = 200_000;   // a full factory is a few tens of thousands

// What counts as a factory, and the achievements there are: the same file the game uses.
const { good, ACH } = globalThis.treadorioCheck;

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});
const codePath = code => 'saves/' + createHash('sha256').update(code).digest('hex') + '.json';

// Achievements: id -> when it was earned (ms). Once earned they stay, whatever a later save says.
function mergeAch(a, b) {
  const out = {};
  for (const from of [a, b]) for (const id of ACH) {
    const t = from && typeof from === 'object' ? from[id] : null;
    if (Number.isFinite(t)) out[id] = out[id] == null ? t : Math.min(out[id], t);
  }
  return out;
}

export const GAME = /^[a-z0-9]{10}$/;
export const MAX_GAMES = 50;
// Saving by code needs no sign-in and nothing is ever cleared out, so one address can start only so many
// saves a day. Saving again under a code that is already there is not counted.
export const NEW_PER_DAY = 30;
// Whoever has an IPv6 address has the rest of its /64 too, so those count as one.
export function addressKey(ip, day) {
  let a = String(ip || 'unknown').trim().toLowerCase();
  if (a.includes(':') && !a.includes('.')) {
    const [head, tail] = a.split('::'), h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
    a = (tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t]).slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':');
  }
  return createHash('sha256').update(day + ' ' + a).digest('hex').slice(0, 32);
}
const gameDir = p => `players/${p}/games/`, gamePath = (p, g) => gameDir(p) + g + '.json', achPath = p => `players/${p}/ach.json`, walkedPath = p => `players/${p}/walked.json`;
// Accounts first held one factory, at players/<player>.json. It became the game with this id.
export const firstGame = p => createHash('sha256').update('first game of ' + p).digest('hex').slice(0, 10);

// store: { read(path) -> text or null, write(path, text), list(prefix) -> paths, remove(path) }
// player(request) -> { id } or null
export function makeHandlers(store, { now = Date.now, player = async () => null, newPerDay = NEW_PER_DAY } = {}) {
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
  // Metres walked in a player's games other than g, for the achievement that counts them all. Deleted games
  // count by what walked.json kept of them. Not worth failing to open a game over, so 0 if it cannot be had.
  const walkedIn = S => Math.max(0, (S.walked || 0) - ((S.base && S.base.walked) || 0));   // a copied game counts from the copy
  const goneOf = async p => { const d = parse(await store.read(walkedPath(p)) || '{}'); return d && typeof d === 'object' ? d : {}; };
  async function elsewhere(p, g) {
    try {
      const all = await goneOf(p); delete all[g];
      await Promise.all((await store.list(gameDir(p))).map(async path => {
        const id = path.slice(gameDir(p).length, -5), doc = id !== g && GAME.test(id) ? await current(path) : null;
        if (doc && doc.data && doc.data.S) all[id] = walkedIn(doc.data.S);
      }));
      return Object.values(all).reduce((n, m) => n + (Number.isFinite(m) ? m : 0), 0);
    } catch (e) { return 0; }
  }
  const full = () => json(403, { error: `An account holds up to ${MAX_GAMES} games. Delete one first.` });
  const denied = () => json(401, { error: 'Sign in, or use a save code.' });

  // Body: { prev, data, player }. prev is the `at` of the save this browser last saw (null for none).
  // If the stored save is a different one, somebody else wrote in between: answer 409 with
  // its `at` and leave it alone, so one browser cannot silently wipe out another's progress.
  // player is who the page believes is signed in: a page left open while the browser signed in as
  // somebody else must not save into their account.
  async function mayStart(request, path) {
    const day = new Date(now()).toISOString().slice(0, 10), dir = `limits/${day}/${addressKey(request.headers.get('x-real-ip'), day)}/`;
    if ((await store.list(dir)).length >= newPerDay) return false;
    await store.write(dir + path.replace(/^saves\/|\.json$/g, ''), '1');
    return (await store.list(dir)).length <= newPerDay;   // again, for others started at the same moment
  }
  async function put(request, path, p) {
    const text = await request.text();
    if (Buffer.byteLength(text) > MAX_BYTES) return json(413, { error: 'That save is too large.' });
    const body = parse(text), S = body && body.data && body.data.S;
    if (!good(S)) return json(400, { error: 'That is not a Treadorio factory.' });
    if (p && body.player !== p) return json(401, { error: 'This browser is signed in as someone else now.' });
    const have = await current(path);
    if (have && have.at !== body.prev) return json(409, { error: 'A different save is stored there.', at: have.at });
    if (p && !have) {
      if (body.prev != null) return json(410, { error: 'That game was deleted.' });
      if ((await store.list(gameDir(p))).length >= MAX_GAMES) return full();
    }
    if (!p && !have && !await mayStart(request, path)) return json(429, { error: 'Too many new games from your network today. Sign in, or try again tomorrow.' });
    let at = now(); if (have && at <= have.at) at = have.at + 1;
    const data = { S }, old = (have && have.data) || {};
    // The to-do list and walking log are gone from the game. Keep what older saves hold, for player history
    // later, but take no new ones: nothing reads them, so they would only be free storage for anybody.
    if (!p) for (const k of ['ideas', 'log']) if (old[k]) data[k] = old[k];
    await store.write(path, JSON.stringify({ at, data }));
    // Several new games sent at once can each have found room for one more: take this one back.
    if (p && !have && (await store.list(gameDir(p))).length > MAX_GAMES) { await store.remove(path); return full(); }
    if (p) await achAdd(p, body.data.ach);
    // A new game was never opened from here, so its page learns of the others now.
    return json(200, p && !have ? { at, elsewhere: await elsewhere(p, path.slice(gameDir(p).length, -5)) } : { at });
  }
  async function getGame(p, g) {
    const doc = await current(gamePath(p, g));
    if (!doc) return json(404, { error: 'No such game.' });
    [doc.data.ach, doc.data.elsewhere] = await Promise.all([achOf(p), elsewhere(p, g)]);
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
      const doc = await current(gamePath(p, id)), m = doc && doc.data && doc.data.S ? walkedIn(doc.data.S) : 0;
      if (m) await store.write(walkedPath(p), JSON.stringify({ ...await goneOf(p), [id]: m }));   // first, so the miles cannot be lost
      await store.remove(gamePath(p, id));
      return json(200, { ok: true });
    },
  };
  return { save, games };
}
