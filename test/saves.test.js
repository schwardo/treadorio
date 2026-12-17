import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHandlers } from '../api/_lib/saves.js';

const A = 'ABCDE-FGHJK-LMNPQ-RSTUV', B = '23456-789AB-CDEFG-HJKLM';
const factory = n => ({ S: { v: 1, slots: [], belt: [], credits: n }, ideas: [], log: {} });
function setup() {
  const files = new Map(); let clock = 1000;
  const h = makeHandlers({ read: async p => files.get(p) ?? null, write: async (p, t) => { files.set(p, t); } }, () => clock++);
  const call = async (method, code, body) => {
    const r = await h[method](new Request('https://x/api/save', { method, headers: code ? { authorization: 'Bearer ' + code } : {}, body: body && JSON.stringify(body) }));
    return { status: r.status, body: await r.json() };
  };
  return { files, call };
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
