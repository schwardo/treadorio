import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHandlers } from '../api/_lib/saves.js';

const A = 'ABCDE-FGHJK-LMNPQ-RSTUV', B = '23456-789AB-CDEFG-HJKLM';
const factory = n => ({ S: { v: 1, slots: [], belt: [], credits: n }, ideas: [], log: {} });
function setup() {
  const files = new Map(); let clock = 1000;
  const h = makeHandlers({ read: async p => files.get(p) ?? null, write: async (p, t) => { files.set(p, t); } }, { now: () => clock++, player: async r => { const id = r.headers.get('x-player'); return id ? { id } : null; } });
  const call = async (method, code, body) => {
    const r = await h[method](new Request('https://x/api/save', { method, headers: code ? { authorization: 'Bearer ' + code } : {}, body: body && JSON.stringify(body) }));
    return { status: r.status, body: await r.json() };
  };
  const as = async (id, method, body) => {
    const r = await h[method](new Request('https://x/api/save', { method, headers: { 'x-player': id }, body: body && JSON.stringify({ player: id, ...body }) }));
    return { status: r.status, body: await r.json() };
  };
  return { files, call, as };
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
  assert.equal((await call('PUT', A, { prev: null, data: { ...factory(1), pad: 'x'.repeat(1_000_001) } })).status, 413);
});

test('each player has their own save, apart from every code', async () => {
  const { call, as } = setup();
  await call('PUT', A, { prev: null, data: factory(1) });
  assert.equal((await as('ann', 'GET')).status, 404);
  assert.equal((await as('ann', 'PUT', { prev: null, data: factory(2) })).status, 200);
  assert.equal((await as('bob', 'GET')).status, 404);
  assert.equal((await as('ann', 'GET')).body.data.S.credits, 2);
  assert.equal((await call('GET', A)).body.data.S.credits, 1);
});

test('a page open for one player cannot save over another', async () => {
  const { as } = setup();
  assert.equal((await as('bob', 'PUT', { player: 'ann', prev: null, data: factory(1) })).status, 401);
  assert.equal((await as('bob', 'GET')).status, 404);
});

test('achievements stay with the player when the factory is replaced', async () => {
  const { as } = setup();
  const one = await as('ann', 'PUT', { prev: null, data: { ...factory(1), ach: { order1: 50, 'bad id': 1, ring: 'x' } } });
  await as('ann', 'PUT', { prev: one.body.at, data: { ...factory(2), ach: { order1: 90, loop: 95 } } });
  assert.deepEqual((await as('ann', 'GET')).body.data.ach, { order1: 50, loop: 95 });
});

test('an old to-do list and walking log are kept when the new game saves over them', async () => {
  const { call } = setup();
  const old = await call('PUT', A, { prev: null, data: { ...factory(1), ideas: [{ id: 'i1' }], log: { s1: { miles: 2 } } } });
  await call('PUT', A, { prev: old.body.at, data: { S: factory(2).S } });
  const d = (await call('GET', A)).body.data;
  assert.equal(d.S.credits, 2); assert.equal(d.ideas.length, 1); assert.equal(d.log.s1.miles, 2);
});
