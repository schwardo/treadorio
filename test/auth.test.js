import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EncryptJWT } from 'jose';
import { makeAuth as make } from '../api/_lib/auth.js';

const memory = () => { const files = new Map(); return { files, read: async p => files.get(p) ?? null, write: async (p, t) => { files.set(p, t); } }; };
const makeAuth = o => make({ store: memory(), ...o });

const env = { AUTH_SECRET: 's', GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gs', DISCORD_CLIENT_ID: 'did', DISCORD_CLIENT_SECRET: 'ds', GITHUB_CLIENT_ID: 'hid', GITHUB_CLIENT_SECRET: 'hs' };
const site = 'https://site.test', b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const ask = (path, cookie, base = site) => new Request(base + path, { headers: cookie ? { cookie } : {} });
const jar = r => r.headers.getSetCookie().map(c => c.split(';')[0]).filter(c => !c.endsWith('=')).join('; ');
const reply = o => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });

// Walks one provider's whole sign-in against a pretend provider.
async function signIn(name, { nonce, state, claims } = {}) {
  let sent;
  const auth = makeAuth({ env, fetch: async (url, init) => {
    url = String(url);
    if (url.includes('users/@me')) return reply({ id: '77', username: 'dee', global_name: 'Dee' });
    if (url === 'https://api.github.com/user') return reply({ id: 88, login: 'gee', name: null });
    sent = new URLSearchParams(init.body);
    const t = Math.floor(Date.now() / 1000);
    return reply(name === 'google'
      ? { access_token: 'a', token_type: 'Bearer', id_token: `${b64({ alg: 'RS256' })}.${b64({ iss: 'https://accounts.google.com', aud: 'gid', sub: '66', name: 'Goo', iat: t, exp: t + 60, nonce: nonce || to.searchParams.get('nonce'), ...claims })}.${b64({})}` }
      : { access_token: 'a', token_type: 'bearer', scope: '' });
  } });
  const start = await auth.login(ask('/api/auth/login?provider=' + name)), to = new URL(start.headers.get('location'));
  const back = await auth.callback(ask(`/api/auth/callback/${name}?code=c&state=${state || to.searchParams.get('state')}`, jar(start)));
  return { auth, to, back, sent, start, me: await (await auth.me(ask('/api/auth/me', jar(back)))).json() };
}

for (const [name, player] of [['google', 'Goo'], ['discord', 'Dee'], ['github', 'gee']]) test(`${name} sign-in`, async () => {
  const r = await signIn(name);
  assert.equal(r.to.searchParams.get('redirect_uri'), `${site}/api/auth/callback/${name}`);
  assert.equal(r.to.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(r.sent.get('code_verifier'));
  assert.equal(r.back.headers.get('location'), site + '/play/');
  assert.equal(r.me.player.name, player);
  const c = r.back.headers.getSetCookie().find(x => x.startsWith('treadorio_session='));
  assert.match(c, /HttpOnly/); assert.match(c, /Secure/); assert.match(c, /SameSite=Lax/);
  assert.equal((await signIn(name)).me.player.id, r.me.player.id, 'the same player every time');
});

test('a wrong state, nonce or audience signs nobody in', async t => {
  t.mock.method(console, 'error', () => {});
  for (const bad of [{ state: 'x' }, { nonce: 'x' }, { claims: { aud: 'other' } }]) {
    const r = await signIn('google', bad);
    assert.equal(r.back.headers.get('location'), site + '/play/?signin=failed');
    assert.equal(r.me.player, null);
  }
});

test('a callback without the sign-in cookie, or for another provider, is refused', async () => {
  const { auth, start, to } = await signIn('google');
  const q = '?code=c&state=' + to.searchParams.get('state');
  assert.match((await auth.callback(ask('/api/auth/callback/google' + q))).headers.get('location'), /signin=expired/);
  assert.match((await auth.callback(ask('/api/auth/callback/github' + q, jar(start)))).headers.get('location'), /signin=expired/);
});

test('cookies that were tampered with, made with another secret, or of the other kind do not count', async () => {
  const { back, start } = await signIn('google');
  const who = async (cookie, e = env) => (await (await makeAuth({ env: e }).me(ask('/x', cookie))).json()).player;
  assert.ok(await who(jar(back)));
  assert.equal(await who(jar(back).slice(0, -3) + 'abc'), null);
  assert.equal(await who(jar(back), { ...env, AUTH_SECRET: 'other' }), null);
  assert.equal(await who(jar(start).replace('treadorio_signin', 'treadorio_session')), null);
});

test('only providers with keys are offered, and the pretend one never by default', async () => {
  const auth = makeAuth({ env: { AUTH_SECRET: 's', GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' } });
  assert.deepEqual((await (await auth.me(ask('/x'))).json()).providers, [{ id: 'google', label: 'Google' }]);
  for (const p of ['dev', 'discord', 'constructor']) assert.equal((await auth.login(ask('/api/auth/login?provider=' + p))).status, 404);
  assert.deepEqual((await (await makeAuth({ env: {} }).me(ask('/x'))).json()), { player: null, providers: [] });
});

test('sign-in moves to the main address first', async () => {
  const auth = makeAuth({ env: { ...env, AUTH_ORIGIN: site } });
  assert.equal((await auth.login(ask('/api/auth/login?provider=google', '', 'https://other.test'))).headers.get('location'), site + '/api/auth/login?provider=google');
});

test('one sign-in link: straight to a lone provider, a list of several, and back to the page it began on', async () => {
  const lone = makeAuth({ env: { AUTH_SECRET: 's', GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' } });
  const r = await lone.login(ask('/api/auth/login?to=home'));
  assert.match(r.headers.get('location'), /^https:\/\/accounts\.google\.com/);
  const back = q => lone.callback(ask('/api/auth/callback/google?error=access_denied&state=' + new URL(q.headers.get('location')).searchParams.get('state'), jar(q))).then(x => x.headers.get('location'));
  assert.equal(await back(r), site + '/?signin=cancelled');
  assert.equal(await back(await lone.login(ask('/api/auth/login?to=//evil.test'))), site + '/play/?signin=cancelled');
  assert.equal(await back(await lone.login(ask('/api/auth/login?to=rules'))), site + '/rules/?signin=cancelled');
  const list = await (await makeAuth({ env }).login(ask('/api/auth/login?to=home'))).text();
  for (const p of ['google', 'discord', 'github']) assert.ok(list.includes(`provider=${p}&amp;to=home`));
});

const who = async (auth, cookie) => (await (await auth.me(ask('/x', cookie))).json()).player;
const session = r => jar(r).split('; ').find(c => c.startsWith('treadorio_session='));
// A session cookie as it would have been made some time ago, with or without an id.
const cookieFrom = async (secondsAgo, extra) => 'treadorio_session=' + await new EncryptJWT({ key: 'google:66', name: 'Goo', provider: 'google', ...extra }).setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
  .setAudience('session').setIssuedAt(Math.floor(Date.now() / 1000) - secondsAgo).setExpirationTime('1h').encrypt(createHash('sha256').update('s').digest());

test('signing out ends that sign-in for every copy of its cookie, and no other', async () => {
  const auth = make({ env, store: memory(), devLogin: true }), signIn = async () => session(await auth.login(ask('/api/auth/login?provider=dev')));
  const here = await signIn(), there = await signIn();
  assert.ok(await who(auth, here));
  const out = await auth.logout(ask('/x', here));
  assert.equal(out.status, 200); assert.match(out.headers.getSetCookie()[0], /^treadorio_session=;.*Max-Age=0/);
  assert.equal(await who(auth, here), null);
  assert.equal(await auth.player(ask('/x', here)), null, 'the saves ask this');
  assert.ok(await who(auth, there), 'signed in elsewhere');
  assert.ok(await who(auth, await signIn()), 'and can sign in again');
});

test('a renewed cookie is the same sign-in: ending either ends both', async () => {
  for (const extra of [{ sid: 'one' }, {}]) {
    const auth = makeAuth({ env }), old = await cookieFrom(2 * 86400, extra), renewed = session(await auth.me(ask('/x', old)));
    assert.ok(renewed && renewed !== old); assert.ok(await who(auth, renewed));
    await auth.logout(ask('/x', old));
    assert.equal(await who(auth, renewed), null); assert.equal(await who(auth, old), null);
    assert.equal((await auth.me(ask('/x', old))).headers.getSetCookie().length, 0, 'an ended one is not renewed');
  }
});

test('signing out without being signed in stores nothing', async () => {
  const store = memory(), auth = make({ env, store });
  assert.equal((await auth.logout(ask('/x'))).status, 200);
  assert.equal((await auth.logout(ask('/x', 'treadorio_session=junk'))).status, 200);
  assert.equal(store.files.size, 0);
});

test('if the store cannot be reached, sign-out does not claim to have worked and nobody is let in', async () => {
  const store = memory(), auth = make({ env, store }), c = await cookieFrom(5, { sid: 'x' });
  store.write = async () => { throw new Error('down'); };
  await assert.rejects(auth.logout(ask('/x', c)));
  store.read = async () => { throw new Error('down'); };
  await assert.rejects(auth.player(ask('/x', c)));
});
