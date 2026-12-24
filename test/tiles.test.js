// The pictures of the buildings, drawn on a canvas that only checks what it is given.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../play/tiles.js';
import { loadGame } from './load-game.js';

const { draw, TYPES } = globalThis.treadorioTiles, game = loadGame();
function canvas() {
  let depth = 0;
  return new Proxy({}, {
    get: (o, k) => k === 'depth' ? depth : k in o ? o[k] : (...a) => {
      if (k === 'save') depth++; if (k === 'restore') depth--;
      for (const v of a.flat()) if (typeof v !== 'string') assert.ok(Number.isFinite(v), `${String(k)}(${a})`);
    },
    set: (o, k, v) => { assert.ok(v !== undefined && !Number.isNaN(v), String(k)); o[k] = v; return true; },
  });
}

test('every building has a picture', () => assert.deepEqual([...TYPES].sort(), Object.keys(game.TYPE).sort()));

test('every picture can be drawn at any level, moment and state, with every item', () => {
  for (const type of TYPES) for (const item of [null, ...Object.values(game.ITEMS)]) for (const level of [1, 3]) for (const w of [true, false]) for (const a of [0, 1.37, 5000.9]) for (const f of [0, 0.5, 1]) {
    const c = canvas(); draw(c, type, 50, 50, 46, { a, w, level, item, edge: '#74d391', lw: 3, fill: f, sale: f, day: a + f });
    assert.equal(c.depth, 0);
  }
});
