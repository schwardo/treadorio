// The one sign-in set-up the deployed functions share, and the wrapper that turns a crash into a 500.
import { makeAuth } from './auth.js';

export const auth = makeAuth();
export const guard = fn => async request => {
  try { return await fn(request); }
  catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: 'The server failed. Try again.' }), { status: 500, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
};
