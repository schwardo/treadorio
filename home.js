// Signed in: New Game and the account's games. Signed out: New Game, and Continue for the game this
// browser last had. Every game has an address of its own, play/#ID.
const $ = id => document.getElementById(id), saved = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
function news(text) { $('news').textContent = text; $('news').hidden = !text; }
// Signed-out games this browser had before its present one. play/game.js puts them by (keepOld).
function olds() {
  const OLD = 'treadorio-old-', out = [];
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(OLD) || k === OLD + saved('treadorio-code')) continue;
      let d = null; try { d = JSON.parse(localStorage.getItem(k)); } catch (e) {}
      if (d && [d.when, d.order, d.walked, d.plots].every(Number.isFinite)) out.push({ id: k.slice(OLD.length), at: d.when, order: d.order, walked: d.walked, plots: d.plots });
    }
  } catch (e) {}
  return out.sort((a, b) => b.at - a.at);
}
function entry(g, said) {
  const li = document.createElement('li'), a = document.createElement('a'), when = document.createElement('small');
  a.href = 'play/#' + g.id; a.textContent = about(g);
  when.textContent = said + new Date(g.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); a.append(when);
  li.append(a); return li;
}
function guest() {
  const code = saved('treadorio-code'), has = !!saved('treadline-v1');
  const list = olds(), ul = $('list'); ul.textContent = '';
  for (const g of list) ul.append(entry(g, 'Last open here '));
  $('games').hidden = !list.length; $('copy').hidden = true;
  $('games').querySelector('h2').hidden = false; $('games').querySelector('h2').textContent = 'Earlier games in this browser';
  $('cont').hidden = $('note').hidden = !has; $('cont').href = 'play/' + (code ? '#' + code : '');
}
const about = g => `Order ${g.order}, ${(g.walked / 1609.344).toFixed(1)} mi walked, ${g.plots} plots`;
const failed = () => { $('wait').hidden = true; news('Your games could not be loaded. Reload the page to try again.'); };
async function account(p, again) {
  $('cont').hidden = $('note').hidden = true;
  if (!again) { $('games').hidden = true; $('wait').hidden = false; }   // again: the list is already up, so leave it there
  let games = null; try { const r = await fetch('/api/games', { cache: 'no-store' }); if (r.ok) ({ games } = await r.json()); } catch (e) {}
  if (!games) { failed(); return; }
  $('wait').hidden = true;
  const ul = $('list'); ul.textContent = '';
  for (const g of games) {
    const li = entry(g, 'Saved '), x = document.createElement('button');
    x.type = 'button'; x.textContent = '\u00d7'; x.title = 'Delete this game'; x.setAttribute('aria-label', 'Delete: ' + about(g));
    x.addEventListener('click', () => remove(p, g)); li.append(x); ul.append(li);
  }
  // The signed-out game this browser has, unless it is already in the list as it stands.
  let S = null; try { S = JSON.parse(saved('treadline-v1')); } catch (e) {}
  const t = (saved('treadorio-taken') || '').split('|'), id = t.pop();
  $('copy').hidden = !(S && S.t) || (t.join('|') === [p.id, saved('treadorio-code'), Math.floor(S.t)].join('|') && games.some(g => g.id === id));
  $('games').hidden = !games.length && $('copy').hidden;
  $('games').querySelector('h2').hidden = !games.length; $('games').querySelector('h2').textContent = 'Your games';
}
function sure(g) {
  const text = about(g) + '. This cannot be undone. Your achievements stay.', d = $('sure');
  if (!d.showModal) return Promise.resolve(confirm('Delete this game? ' + text));
  $('which').textContent = text; d.returnValue = ''; d.showModal();
  return new Promise(f => d.addEventListener('close', () => f(d.returnValue === 'yes'), { once: true }));
}
async function remove(p, g) {
  if (!await sure(g)) return;
  let ok = false; try { ok = (await fetch(`/api/games?id=${g.id}&player=${p.id}`, { method: 'DELETE' })).ok; } catch (e) {}
  if (!ok) { news('That game could not be deleted. Reload the page and try again.'); return; }
  try { localStorage.removeItem('treadorio-game-' + g.id); } catch (e) {}
  news(''); account(p, true);
}
if (!saved('treadorio-player')) guest(); else $('wait').hidden = false;   // wait for the server, so the buttons do not jump
document.addEventListener('account', e => { if (e.detail) account(e.detail); else { $('wait').hidden = true; guest(); } });
document.addEventListener('noaccount', () => { if (!$('wait').hidden) failed(); });   // the server did not say who is signed in
const said = { missing: 'That game is not in your account. It may have been deleted.', needed: 'Sign in to open that game.', nolink: 'Nothing is saved under that link.', offline: 'The server could not be reached, so that game could not be opened. Try again.' }[new URLSearchParams(location.search).get('why')];
if (said) { news(said); history.replaceState(null, '', location.pathname); }
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });   // back from a game: show it as it is now
