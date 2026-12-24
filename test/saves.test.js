import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeHandlers, firstGame, MAX_GAMES, MAX_BYTES, plain } from '../api/_lib/saves.js';

const A = 'ABCDE-FGHJK-LMNPQ-RSTUV', B = '23456-789AB-CDEFG-HJKLM';
const factory = n => ({ S: { v: 1, slots: [], belt: [], credits: n }, ideas: [], log: {} });
const G = 'aaaaaaaaaa', H = 'bbbbbbbbbb';
function setup() {
  const files = new Map(); let clock = 1000;
  const { save, games } = makeHandlers({
    read: async p => files.get(p) ?? null, write: async (p, t) => { files.set(p, t); },
    list: async x => [...files.keys()].filter(k => k.startsWith(x)), remove: async p => { files.delete(p); },
  }, { now: () => clock++, player: async r => { const id = r.headers.get('x-player'); return id ? { id } : null; } });
  const run = async (h, path, method, headers, body) => {
    const r = await h[method](new Request('https://x' + path, { method, headers, body: body && JSON.stringify(body) }));
    return { status: r.status, body: await r.json() };
  };
  const call = (method, code, body) => run(save, '/api/save', method, code ? { authorization: 'Bearer ' + code } : {}, body);
  const old = (id, method, body) => run(save, '/api/save', method, { 'x-player': id }, body && { player: id, ...body });
  const as = (id, method, game, body) => run(games, '/api/games' + (game ? `?id=${game}&player=${id}` : ''), method, id ? { 'x-player': id } : {}, body && { player: id, ...body });
  return { files, call, old, as };
}

test('a new code has nothing, then round-trips a save', async () => {
  const { call, files } = setup();
  assert.equal((await call('GET', A)).status, 404);
  const put = await call('PUT', A, { prev: null, data: factory(5) });
  assert.equal(put.status, 200);
  const got = await call('GET', A);
  assert.equal(got.status, 200);
  assert.equal(got.body.at, put.body.at);
  assert.equal(got.body.data.S.credits, 5);
  assert.ok(![...files.keys()].some(k => k.includes(A)), 'the code itself is never a file name');
});

test('codes are separate from each other', async () => {
  const { call } = setup();
  await call('PUT', A, { prev: null, data: factory(1) });
  assert.equal((await call('GET', B)).status, 404);
});

test('a write from a browser that has not seen the latest save is refused', async () => {
  const { call } = setup();
  const first = await call('PUT', A, { prev: null, data: factory(1) });
  const second = await call('PUT', A, { prev: first.body.at, data: factory(2) });
  assert.equal(second.status, 200);
  const stale = await call('PUT', A, { prev: first.body.at, data: factory(99) });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.at, second.body.at);
  assert.equal((await call('GET', A)).body.data.S.credits, 2);
  const forced = await call('PUT', A, { prev: stale.body.at, data: factory(99) });
  assert.equal(forced.status, 200);
});

test('bad requests are turned away', async () => {
  const { call } = setup();
  assert.equal((await call('GET', null)).status, 401);
  assert.equal((await call('GET', 'short')).status, 401);
  assert.equal((await call('GET', 'abcde-fghjk-lmnpq-rstuv')).status, 401);
  assert.equal((await call('PUT', A, { prev: null, data: { S: { v: 2 } } })).status, 400);
  assert.equal((await call('PUT', A, { prev: null, data: { ...factory(1), pad: 'x'.repeat(MAX_BYTES + 1) } })).status, 413);
});

test('games are separate from each other, from other players and from codes', async () => {
  const { call, as } = setup();
  await call('PUT', A, { prev: null, data: factory(1) });
  assert.deepEqual((await as('ann', 'GET')).body.games, []);
  await as('ann', 'PUT', G, { prev: null, data: factory(2) });
  await as('ann', 'PUT', H, { prev: null, data: factory(3) });
  assert.deepEqual((await as('ann', 'GET')).body.games.map(g => [g.id, g.credits, g.order]), [[H, 3, 1], [G, 2, 1]]);
  assert.equal((await as('ann', 'GET', G)).body.data.S.credits, 2);
  assert.equal((await as('bob', 'GET', G)).status, 404);
  assert.deepEqual((await as('bob', 'GET')).body.games, []);
  assert.equal((await call('GET', A)).body.data.S.credits, 1);
  assert.equal((await as(null, 'GET')).status, 401);
  for (const bad of ['../x', 'AAAAAAAAAA', 'short']) assert.equal((await as('ann', 'GET', encodeURIComponent(bad))).status, 404);
});

test('a clash in a game is refused', async () => {
  const { as } = setup();
  const one = await as('ann', 'PUT', G, { prev: null, data: factory(1) });
  assert.equal((await as('ann', 'PUT', G, { prev: null, data: factory(9) })).status, 409);
  assert.equal((await as('ann', 'PUT', G, { prev: one.body.at, data: factory(2) })).status, 200);
});

test('a page open for one player cannot save or delete as another', async () => {
  const { as } = setup();
  assert.equal((await as('bob', 'PUT', G, { player: 'ann', prev: null, data: factory(1) })).status, 401);
  await as('bob', 'PUT', G, { prev: null, data: factory(1) });
  assert.equal((await as('bob', 'DELETE', G + '&player=ann')).status, 401);
  assert.equal((await as('ann', 'DELETE', G)).status, 200);
  assert.equal((await as('bob', 'GET', G)).status, 200, "ann's delete does not reach bob's game");
});

test('a deleted game is gone, others stay, and an open page does not bring it back', async () => {
  const { as } = setup();
  const g = await as('ann', 'PUT', G, { prev: null, data: factory(1) });
  await as('ann', 'PUT', H, { prev: null, data: factory(2) });
  await as('ann', 'DELETE', G);
  assert.deepEqual((await as('ann', 'GET')).body.games.map(x => x.id), [H]);
  assert.equal((await as('ann', 'PUT', G, { prev: g.body.at, data: factory(1) })).status, 410);
  assert.equal((await as('ann', 'GET', G)).status, 404);
});

test('achievements belong to the player across games, and outlast them', async () => {
  const { as } = setup();
  await as('ann', 'PUT', G, { prev: null, data: { ...factory(1), ach: { order1: 50, 'bad id': 1, ring: 'x' } } });
  await as('ann', 'PUT', H, { prev: null, data: { ...factory(2), ach: { order1: 90, loop: 95 } } });
  await as('ann', 'DELETE', G);
  assert.deepEqual((await as('ann', 'GET', H)).body.data.ach, { order1: 50, loop: 95 });
});

test('an account from before games: its factory becomes the first game, once', async () => {
  const { files, as, old } = setup(), was = JSON.stringify({ at: 5, data: { S: factory(7).S, ach: { loop: 3 } } });
  files.set('players/ann.json', was);
  const id = firstGame('ann');
  assert.deepEqual((await as('ann', 'GET')).body.games.map(g => [g.id, g.credits, g.at]), [[id, 7, 5]]);
  assert.deepEqual((await as('ann', 'GET', id)).body.data.ach, { loop: 3 });
  assert.equal(files.get('players/ann/before-games.json'), was);
  // A page still open from before goes on saving to that same game.
  assert.equal((await old('ann', 'PUT', { prev: 5, data: factory(8) })).status, 200);
  assert.equal((await old('ann', 'GET')).body.data.S.credits, 8);
  await as('ann', 'DELETE', id);
  assert.deepEqual((await as('ann', 'GET')).body.games, [], 'deleting it does not bring the old save back');
});

test('an account holds a limited number of games', async () => {
  const { as } = setup();
  for (let i = 0; i < MAX_GAMES; i++) await as('ann', 'PUT', String(i).padStart(10, 'a'), { prev: null, data: factory(i) });
  assert.equal((await as('ann', 'PUT', H, { prev: null, data: factory(1) })).status, 403);
});

test('an old to-do list and walking log are kept when the new game saves over them', async () => {
  const { call, files } = setup();
  files.set('saves/' + createHash('sha256').update(A).digest('hex') + '.json', JSON.stringify({ at: 5, data: { ...factory(1), ideas: [{ id: 'i1' }], log: { s1: { miles: 2 } } } }));
  await call('PUT', A, { prev: 5, data: { S: factory(2).S } });
  const d = (await call('GET', A)).body.data;
  assert.equal(d.S.credits, 2); assert.equal(d.ideas.length, 1); assert.equal(d.log.s1.miles, 2);
});

test('a save takes no new to-do list or walking log', async () => {
  const { call } = setup();
  await call('PUT', A, { prev: null, data: { ...factory(1), ideas: [{ id: 'i1' }], log: { s1: { miles: 2 } } } });
  const d = (await call('GET', A)).body.data;
  assert.equal(d.ideas, undefined); assert.equal(d.log, undefined);
});

// The game writes parts of a factory out as HTML, so text in one must not be able to be markup.
test('a factory holding markup is refused, wherever in it the markup is', async () => {
  const { call, as } = setup(), img = '<img src=x onerror=alert(1)>';
  const bad = [
    { credits: img }, { credits: [img] }, { order: { item: img } }, { slots: [{ m: { type: 'mine', miss: 'a&b' } }] },
    { unl: { [img]: true } }, { view: '"quoted"' }, { view: "it's" }, { view: 'x'.repeat(201) },
  ];
  for (const more of bad) {
    const data = { S: { ...factory(1).S, ...more } };
    assert.equal((await call('PUT', A, { prev: null, data })).status, 400, JSON.stringify(more).slice(0, 60));
    assert.equal((await as('ann', 'PUT', G, { prev: null, data })).status, 400);
  }
  assert.equal((await call('GET', A)).status, 404);
  let deep = 'x'; for (let i = 0; i < 20; i++) deep = [deep];
  assert.equal(plain(deep), false, 'too deep to be a factory');
});

test('the factory the game starts with, and the names it uses, pass', async () => {
  const { call } = setup();
  const S = { v: 1, slots: [{ terrain: 'cuore', amount: 80, prospects: 0, m: { type: 'assembler', level: 2, recipe: 'mining_drill', inb: { iron_plate: 2 }, state: 'starved', miss: 'Iron plate and Copper wire', on: false } }], belt: [null, 'iron_ore'], credits: 100.5, order: { idx: 0, item: 'gear' }, view: 'top' };
  assert.equal((await call('PUT', A, { prev: null, data: { S } })).status, 200);
});
