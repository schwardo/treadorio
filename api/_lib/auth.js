// Sign-in with an outside provider, with no user database. A player is a provider plus that
// provider's id for them ("google:1234"), kept in an encrypted cookie. Signing in with two
// providers makes two separate players. A provider is offered once its two keys are set.
// Each sign-in has an id of its own (sid), which renewing the cookie keeps. Signing out writes that id
// down as ended, so a copy of the cookie taken earlier stops working too, not just this browser's.
//   ended/<sid hash>.json   { at }   a sign-in that was signed out of
import { createHash, randomUUID } from 'node:crypto';
import { EncryptJWT, jwtDecrypt } from 'jose';
import * as oauth from 'oauth4webapi';

const DAY = 86400, SESSION_DAYS = 90, SESSION = 'treadorio_session', FLOW = 'treadorio_signin';

const PROVIDERS = {
  google: {
    label: 'Google', scope: 'openid profile', oidc: true,
    as: { issuer: 'https://accounts.google.com', authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth', token_endpoint: 'https://oauth2.googleapis.com/token' },
    who: c => ({ id: c.sub, name: c.name }),
  },
  discord: {
    label: 'Discord', scope: 'identify', profile: 'https://discord.com/api/users/@me',
    as: { issuer: 'https://discord.com', authorization_endpoint: 'https://discord.com/oauth2/authorize', token_endpoint: 'https://discord.com/api/oauth2/token' },
    who: u => ({ id: u.id, name: u.global_name || u.username }),
  },
  github: {
    label: 'GitHub', scope: '', profile: 'https://api.github.com/user',
    as: { issuer: 'https://github.com/login/oauth', authorization_endpoint: 'https://github.com/login/oauth/authorize', token_endpoint: 'https://github.com/login/oauth/access_token' },
    who: u => ({ id: u.id, name: u.name || u.login }),
  },
};

// The pages a sign-in can start from, and so return to.
const PAGES = { home: '/', play: '/play/', rules: '/rules/', about: '/about/' };
const pageOf = to => Object.hasOwn(PAGES, to) ? PAGES[to] : PAGES.play;

export const playerId = key => createHash('sha256').update(key).digest('hex');

const endedPath = sid => 'ended/' + createHash('sha256').update(sid).digest('hex') + '.json';

// store: { read(path) -> text or null, write(path, text) }. If it fails, nobody counts as signed in or out: it throws.
// devLogin adds a pretend provider for the local server. Nothing under api/ turns it on.
export function makeAuth({ env = process.env, fetch = globalThis.fetch, store, devLogin = false } = {}) {
  const keysOf = name => {
    const id = env[name.toUpperCase() + '_CLIENT_ID'], secret = env[name.toUpperCase() + '_CLIENT_SECRET'];
    return Object.hasOwn(PROVIDERS, name) && id && secret && env.AUTH_SECRET ? { id, secret } : null;
  };
  const key = () => {
    if (!env.AUTH_SECRET) throw new Error('AUTH_SECRET is not set');
    return createHash('sha256').update(env.AUTH_SECRET).digest();
  };
  const seal = (kind, data, seconds) => new EncryptJWT(data).setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setAudience(kind).setIssuedAt().setExpirationTime(Math.floor(Date.now() / 1000) + seconds).encrypt(key());
  async function open(kind, request) {
    const name = kind === 'session' ? SESSION : FLOW;
    const m = (request.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(name + '='));
    if (!m || !env.AUTH_SECRET) return null;
    try { return (await jwtDecrypt(m.slice(name.length + 1), key(), { audience: kind })).payload; } catch (e) { return null; }
  }
  const originOf = request => env.AUTH_ORIGIN || new URL(request.url).origin;
  const cookie = (request, name, value, seconds) =>
    `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${originOf(request).startsWith('https:') ? '; Secure' : ''}`;
  const sessionCookie = async (request, s) => cookie(request, SESSION, await seal('session', { key: s.key, name: s.name, provider: s.provider, sid: s.sid || randomUUID() }, SESSION_DAYS * DAY), SESSION_DAYS * DAY);
  const go = (to, cookies = []) => {
    const h = new Headers({ location: to, 'cache-control': 'no-store' });
    for (const c of cookies) h.append('set-cookie', c);
    return new Response(null, { status: 302, headers: h });
  };
  const offered = () => {
    const list = Object.keys(PROVIDERS).filter(keysOf).map(id => ({ id, label: PROVIDERS[id].label }));
    if (devLogin) list.push({ id: 'dev', label: 'a pretend account' });
    return list;
  };
  const chooser = (list, to) => new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in to Treadorio</title><link rel="stylesheet" href="/site.css"></head>
<body><header><a class="brand" href="/">TREADORIO</a></header><main class="hero"><h1 style="font-size:44px">Sign in</h1><p class="tag">Each of these is an account of its own, so use the same one every time.</p><div class="buttons">${
  list.map(p => `<a class="btn" href="/api/auth/login?provider=${p.id}&amp;to=${to}">${p.label}</a>`).join('')}</div></main></body></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  const json = (status, body, cookies = []) => {
    const h = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' });
    for (const c of cookies) h.append('set-cookie', c);
    return new Response(JSON.stringify(body), { status, headers: h });
  };

  async function player(request) {
    const s = await open('session', request);
    if (!s || typeof s.key !== 'string') return null;
    // Cookies from before sign-ins had ids share one per player, so signing out of one ends all of those.
    const sid = typeof s.sid === 'string' ? s.sid : 'before ids ' + s.key;
    if (await store.read(endedPath(sid)) != null) return null;
    return { id: playerId(s.key), key: s.key, name: s.name, provider: s.provider, iat: s.iat, sid };
  }

  return {
    player,
    // Who is signed in, and which providers can be used. Renews a cookie more than a day old.
    async me(request) {
      const p = await player(request);
      const renew = p && Date.now() / 1000 - p.iat > DAY ? [await sessionCookie(request, p)] : [];
      return json(200, { player: p && { id: p.id, name: p.name, provider: PROVIDERS[p.provider]?.label || p.provider }, providers: offered() }, renew);
    },
    // ?to= is the page to come back to. Without ?provider=, a lone provider is used and several are listed.
    async login(request) {
      const url = new URL(request.url), origin = originOf(request), to = Object.hasOwn(PAGES, url.searchParams.get('to')) ? url.searchParams.get('to') : 'play';
      let name = url.searchParams.get('provider') || '';
      // The sign-in cookie must be set on the same site the provider sends the player back to.
      if (url.origin !== origin && env.AUTH_ORIGIN) return go(`${origin}/api/auth/login${url.search}`);
      if (!name) { const list = offered(); if (list.length > 1) return chooser(list, to); if (list.length) name = list[0].id; }
      if (devLogin && name === 'dev') {
        const who = url.searchParams.get('as') || 'tester';
        return go(origin + pageOf(to), [await sessionCookie(request, { key: 'dev:' + who, name: who, provider: 'dev' })]);
      }
      const keys = keysOf(name);
      if (!keys) return json(404, { error: 'That sign-in is not available.' });
      const p = PROVIDERS[name], state = oauth.generateRandomState(), verifier = oauth.generateRandomCodeVerifier(), nonce = p.oidc ? oauth.generateRandomNonce() : undefined;
      const there = new URL(p.as.authorization_endpoint);
      const q = { client_id: keys.id, redirect_uri: `${origin}/api/auth/callback/${name}`, response_type: 'code', state,
        code_challenge: await oauth.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256' };
      if (p.scope) q.scope = p.scope;
      if (nonce) q.nonce = nonce;
      for (const k in q) there.searchParams.set(k, q[k]);
      return go(there.href, [cookie(request, FLOW, await seal('signin', { name, state, verifier, nonce, to }, 600), 600)]);
    },
    async callback(request) {
      const url = new URL(request.url), name = url.pathname.split('/').filter(Boolean).pop(), origin = originOf(request);
      const keys = keysOf(name), flow = await open('signin', request), page = origin + pageOf(flow && flow.to);
      const done = cookie(request, FLOW, '', 0), fail = why => go(`${page}?signin=${why}`, [done]);
      if (!keys || !flow || flow.name !== name) return fail('expired');
      const p = PROVIDERS[name], client = { client_id: keys.id }, opts = { [oauth.customFetch]: fetch };
      try {
        const query = new URLSearchParams(url.searchParams); query.delete('provider');
        const params = oauth.validateAuthResponse(p.as, client, query, flow.state);
        const res = await oauth.authorizationCodeGrantRequest(p.as, client, oauth.ClientSecretPost(keys.secret), params, `${origin}/api/auth/callback/${name}`, flow.verifier, opts);
        const tokens = await oauth.processAuthorizationCodeResponse(p.as, client, res, p.oidc ? { expectedNonce: flow.nonce, requireIdToken: true } : {});
        let about;
        if (p.oidc) about = oauth.getValidatedIdTokenClaims(tokens);
        else {
          const r = await fetch(p.profile, { headers: { authorization: 'Bearer ' + tokens.access_token, accept: 'application/json', 'user-agent': 'treadorio' } });
          if (!r.ok) throw new Error(`${name} profile answered ${r.status}`);
          about = await r.json();
        }
        const who = p.who(about);
        if (who.id == null || who.id === '') throw new Error(`${name} gave no player id`);
        return go(page, [done, await sessionCookie(request, { key: `${name}:${who.id}`, name: String(who.name || 'Player').slice(0, 80), provider: name })]);
      } catch (e) {
        if (e instanceof oauth.AuthorizationResponseError && e.error === 'access_denied') return fail('cancelled');
        console.error('sign-in failed:', name, e.code || '', e.message);
        return fail('failed');
      }
    },
    // The id is written down first: if that fails, the player is told they are still signed in.
    async logout(request) {
      const p = await player(request);
      if (p) await store.write(endedPath(p.sid), JSON.stringify({ at: Date.now() }));
      return json(200, { ok: true }, [cookie(request, SESSION, '', 0)]);
    },
  };
}
