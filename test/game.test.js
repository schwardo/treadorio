// The game page's own check on a save, which stands between any save and the page's HTML.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const html = readFileSync(new URL('../play/index.html', import.meta.url), 'utf8');
const src = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).sort((a, b) => b.length - a.length)[0];
const mod = { exports: {} };
new Function('module', 'require', src)(mod, createRequire(import.meta.url));
const game = mod.exports;

test('a new factory is a good save, and still is after a round trip', () => {
  const S = JSON.parse(JSON.stringify(game.init()));
  assert.equal(game.goodS(S), true);
});

test('a factory holding markup is not a good save', () => {
  const img = '<img src=x onerror=alert(1)>', fresh = () => JSON.parse(JSON.stringify(game.init()));
  for (const spoil of [S => { S.credits = img; }, S => { S.credits = [img]; }, S => { S.slots[1].m.type = img; }, S => { S.order.item = 'a&b'; },
    S => { S.unl[img] = true; }, S => { S.view = '"x"'; }, S => { S.mph = "3' "; }, S => { S.belt[0] = '`'; }]) {
    const S = fresh(); spoil(S);
    assert.equal(game.goodS(S), false, JSON.stringify(S).slice(0, 80));
  }
});
