// The account links at the top right of every page but the game, which has its own.
// The page says where sign-in should come back to with data-page on the script tag.
(() => {
  const HINT = 'treadorio-player';   // who the game should open as, before the server has answered
  const page = document.currentScript.dataset.page, box = document.createElement('div');
  box.id = 'acct';
  box.innerHTML = '<span id="said" role="status"></span><span id="who" hidden></span><a id="signIn" hidden>Sign in</a><button id="signOut" type="button" hidden>Sign out</button>';
  document.querySelector('header').append(box);
  const $ = id => document.getElementById(id), say = text => { $('said').textContent = text; };
  $('signIn').href = '/api/auth/login?to=' + page;
  const ready = new Promise(f => document.addEventListener('DOMContentLoaded', f));   // the page's own script is listening by then
  fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(async me => {
    await ready;
    if (!me) throw 0;
    const p = me.player;
    try { if (p) localStorage.setItem(HINT, JSON.stringify(p)); else localStorage.removeItem(HINT); } catch (e) {}
    $('who').textContent = p ? p.name : ''; $('who').title = p ? 'Signed in with ' + p.provider : '';
    $('who').hidden = $('signOut').hidden = !p; $('signIn').hidden = !!p || !me.providers.length;
    document.dispatchEvent(new CustomEvent('account', { detail: p }));
  }).catch(async () => { await ready; document.dispatchEvent(new CustomEvent('noaccount')); });
  $('signOut').addEventListener('click', async () => {
    let ok = false; try { ok = (await fetch('/api/auth/logout', { method: 'POST' })).ok; } catch (e) {}
    if (!ok) { say('Could not reach the server. Try again.'); return; }
    try {
      localStorage.removeItem(HINT); localStorage.removeItem('treadorio-player-save');
      // This browser's copies of the account's games, but for any the server has not got yet.
      for (const k of Object.keys(localStorage)) if (k.startsWith('treadorio-game-') && JSON.parse(localStorage.getItem(k)).synced) localStorage.removeItem(k);
    } catch (e) {}
    location.reload();
  });
  const why = new URLSearchParams(location.search).get('signin');
  if (why) {
    say(why === 'cancelled' ? 'Sign-in was cancelled.' : why === 'expired' ? 'That sign-in took too long. Try again.' : 'Sign-in did not work. Try again.');
    history.replaceState(null, '', location.pathname + location.hash);
  }
})();
