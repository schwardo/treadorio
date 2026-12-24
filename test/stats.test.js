// The page counter: what it may send, and where it runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
function run(hostname) {
  const added = [], window = {};
  vm.runInNewContext(read('stats.js'), { window, location: { hostname }, document: { createElement: () => ({}), head: { append: s => added.push(s) } } });
  return { added, queue: (window.vaq || []).map(a => [...a]) };
}

test('a save code is cut off the address before a page view is sent', () => {
  const { added, queue } = run('treador.io');
  assert.equal(added.length, 1);
  assert.match(added[0].src, /^\/_vercel\//);
  const [name, clean] = queue[0];
  assert.equal(name, 'beforeSend');
  const e = clean({ type: 'pageview', url: 'https://treador.io/play/?utm_source=reddit#ABCDE-FGHJK-LMNPQ-RSTUV' });
  assert.equal(e.url, 'https://treador.io/play/?utm_source=reddit');
  assert.equal(e.type, 'pageview');
});

test('nothing is counted anywhere but the live site', () => {
  for (const h of ['localhost', '', 'treadorio-staging-git-login-don-schwarzs-projects.vercel.app']) assert.equal(run(h).added.length, 0, h);
});

test('every page is counted', () => {
  for (const f of ['index.html', 'play/index.html', 'rules/index.html', 'about/index.html']) assert.match(read(f), /<script src="(\.\.\/)?stats\.js"><\/script>/, f);
});
