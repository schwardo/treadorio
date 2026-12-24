// The check on a save, which stands between any save and the page, against the real game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from './load-game.js';

const game = loadGame(), { good, ...check } = globalThis.treadorioCheck, copy = x => JSON.parse(JSON.stringify(x));

test('the lists the check goes by are the game\'s own', () => {
  assert.deepEqual(check.ITEMS, Object.keys(game.ITEMS));
  assert.deepEqual(check.ITEM_NAMES, Object.values(game.ITEMS).map(i => i.name));
  assert.deepEqual([...check.MADE].sort(), Object.keys(game.RECIPES).sort());
  assert.deepEqual([...check.TYPES].sort(), Object.keys(game.TYPE).sort());
  assert.deepEqual(check.ACH, game.ACH.map(a => a.id));
  assert.equal(check.PER_PLOT, game.K);
});

test('a new factory is a good save, and still is after a round trip', () => assert.equal(game.goodS(copy(game.init())), true));

test('saves from older versions, which lack some fields, are good', () => {
  const S = copy(game.init());
  for (const k of ['pw', 'unl', 'incline', 'payAcc', 'scrapped']) delete S[k];
  for (const sl of S.slots) if (sl.m) { delete sl.m.stock; delete sl.m.on; sl.m.held = false; }
  assert.equal(good(copy(S)), true);
  game.load(S); game.ui.paused = false; for (let i = 0; i < 100; i++) game.advance(0.1);
  assert.equal(good(copy(game.S)), true);
});

// A player pressing keys at random, rich enough to build everything: whatever they get to can be saved.
for (const seed of [1, 2, 3]) test('any factory the game can get to is a good save, run ' + seed, () => {
  const { init, choose, advance, menu, mk, orderAt, wireAhead, connectHere, ui } = loadGame();
  let x = seed * 7919; const rnd = n => (x = (x * 48271) % 2147483647) % n;
  const game = init(), made = { smelter: 'plate', assembler: 'gear', mill: 'steel', store: 'gear', market: 'wire' };
  game.credits = 1e7; game.order = orderAt(12); game.unl = { store: true, market: true }; game.incline = 5; game.mph = 6;
  check.TYPES.filter(type => type !== 'hq').forEach((type, i) => { game.slots[i + 1].m = mk(type, made[type]); if (type === 'mine') game.slots[i + 1].terrain = 'ore'; });   // one of everything to begin with
  for (let i = 0; i < 700; i++) {
    for (let j = 0; j < 3; j++) { const k = rnd(4), o = menu().opts[k]; if (o && !(o.sub === 'demo' && rnd(6))) choose(k); }
    if (!rnd(9)) wireAhead(); if (!rnd(9)) connectHere(); if (!rnd(40)) game.dir = -game.dir;
    for (let j = 0; j < 8; j++) advance(0.1);
    if (i % 20 === 0) {
      const S = copy(game); if (!good(S)) assert.fail('refused at step ' + i + ': ' + JSON.stringify(S).slice(0, 3000));
    }
  }
});

test('a factory holding markup is not a good save', () => {
  const img = '<img src=x onerror=alert(1)>';
  for (const spoil of [S => { S.credits = img; }, S => { S.credits = [img]; }, S => { S.slots[1].m.type = img; }, S => { S.order.item = 'a&b'; }, S => { S.slots[1].m.miss = img; },
    S => { S.unl[img] = true; }, S => { S.view = '"x"'; }, S => { S.mph = "3' "; }, S => { S.belt[0] = '`'; }, S => { S.anything = { at: [img] }; }]) {
    const S = copy(game.init()); spoil(S);
    assert.equal(good(S), false, spoil.toString());
  }
});

test('a factory that would stop the page is not a good save', () => {
  for (const spoil of [S => { S.slots = []; S.belt = []; }, S => { S.mph = 'x'; }, S => { S.mph = null; }, S => { S.order = null; }, S => { S.order.item = 'constructor'; }, S => { S.order.idx = 1e9; },
    S => { S.beltT = 1e11; }, S => { S.payAcc = 1e11; }, S => { S.slots[3] = null; }, S => { S.slots[1].terrain = null; }, S => { S.slots[1].m.inb = null; }, S => { S.slots[1].m.level = 9; },
    S => { S.slots[1].m = { ...S.slots[1].m, type: 'smelter', recipe: null }; }, S => { S.belt.pop(); }, S => { S.belt2 = 5; }, S => { S.belt3 = S.belt; }, S => { S.belt[0] = 'toString'; },
    S => { S.stats = {}; }, S => { S.pst = { acc: 0, cur: {}, hist: [null] }; }, S => { S.had = 'ring'; }, S => { S.dir = 0; }, S => { S.slots[0].m = null; }]) {
    const S = copy(game.init()); spoil(S);
    assert.equal(good(S), false, spoil.toString());
  }
  for (const v of [null, undefined, 1, 'x', [], {}, { v: 1 }]) assert.equal(good(v), false);
});

test('machine state and miss are restricted to real game values, and miss is escaped in HTML', () => {
  for (const ok of ['', 'coal', 'iron plate and wire', 'coal and wire and generator']) {
    const S = copy(game.init()); S.slots[1].m.state = 'starved'; S.slots[1].m.miss = ok;
    assert.equal(good(S), true, ok);
  }
  for (const bad of ['visit evil.example', 'iron ore and bogus', 'coal and coal and coal and coal and coal', 'iron ore and ']) {
    const S = copy(game.init()); S.slots[1].m.state = 'starved'; S.slots[1].m.miss = bad;
    assert.equal(good(S), false, bad);
  }
  for (const st of check.STATES) {
    const S = copy(game.init()); S.slots[1].m.state = st;
    assert.equal(good(S), true, st);
  }
  const badState = copy(game.init()); badState.slots[1].m.state = 'bogus';
  assert.equal(good(badState), false);

  const S = copy(game.init());
  S.slots[3].m = game.mk('smelter', 'plate');
  S.slots[3].m.state = 'starved'; S.slots[3].m.miss = '<img src=x>';
  game.load(S);
  assert.match(game.statusOf(3), /&lt;img src=x&gt;/);
  assert.doesNotMatch(game.statusOf(3), /<img/);
  const row = game.bldRow({ type: 'smelter', item: 'plate', plots: [3] });
  assert.match(row, /&lt;img src=x&gt;/);
  assert.doesNotMatch(row, /<img/);
});

test('no page has a script or a handler written into it, which the headers forbid', () => {
  for (const f of ['index.html', 'play/index.html', 'rules/index.html', 'about/index.html']) {
    const html = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) { assert.match(m[1], /\bsrc="[^":]+"/, f); assert.equal(m[2], '', f); }
    assert.doesNotMatch(html, /<[^>]+\son[a-z]+\s*=/i, f);
  }
  const { value } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).headers[0].headers.find(h => h.key === 'Content-Security-Policy');
  assert.match(value, /script-src 'self';/);
});

test('the card shows what a machine on the wire or a battery takes, and the most its circuit can make', () => {
  const { init, mk, beltUse } = loadGame(), S = init(), put = (i, type, recipe, level = 1) => { S.slots[i].m = mk(type, recipe); S.slots[i].m.level = level; };
  put(3, 'smelter', 'plate'); put(4, 'plant', null, 2); put(5, 'solar'); put(6, 'wind'); put(7, 'battery', null, 3); put(9, 'plant');
  for (const i of [3, 4, 5, 6]) S.slots[i].w = true;           // plot 9 is on no wire
  const power = i => beltUse(i).find(r => r.item === 'power');
  assert.equal(power(3), undefined);                           // burning coal
  S.slots[3].m.on = true;
  assert.deepEqual(power(3), { dir: 'in', item: 'power', kw: 90, coal: 480, free: 160, level: 'ink' });
  assert.deepEqual(beltUse(3).map(r => r.item), ['ore', 'power', 'plate']);
  assert.deepEqual(power(7), { dir: 'in', item: 'power', kw: 375, coal: 480, free: 160, level: 'ink' });
  for (const i of [4, 5, 6, 0]) assert.equal(power(i), undefined);
  S.slots[3].w = false;
  assert.equal(power(3).level, 'bad'); assert.equal(power(3).coal + power(3).free, 0);
});

test('the loop extends to 52 plots and no further, and that is a good save', () => {
  const game = loadGame(), S = game.init(); S.credits = 1e6;
  for (let i = 0; i < 20; i++) { S.pos = S.slots.findIndex(sl => sl.m && sl.m.type === 'hq') * game.SPACING; game.ui.sub = null; game.choose(0); }
  assert.equal(S.slots.length, 52); assert.equal(good(copy(S)), true);
  assert.equal(game.ACH.find(a => a.id === 'loop').need, 52);
});

test('a space center, open from order 11, builds the dish in stages and then beams spare power for ever', () => {
  const game = loadGame(), { init, orderAt, mk, menu, choose, advance, ui, STAGES } = game, S = init(), P = 3;
  const find = re => { for (let pg = 0; pg < 3; pg++) { ui.pg = pg; const i = menu().opts.findIndex(o => o && re.test(o.label)); if (i >= 0) return i; } return -1; };
  const at = (p, sub = null) => { S.pos = p * game.SPACING; ui.sub = sub; ui.pg = 0; };
  S.credits = 1e5; at(P, 'more'); S.order = orderAt(9); assert.equal(find(/Space center/), -1);
  S.order = orderAt(10); at(0); assert.equal(find(/project|Space/i), -1); assert.equal(menu().opts.length, 4);      // nothing at the depot
  at(P, 'more'); const was = S.credits; choose(find(/Space center/));
  assert.equal(was - S.credits, 5000); assert.equal(S.slots[P].m.type, 'space');
  at(4, 'more'); assert.equal(find(/Space center/), -1);                                  // only one
  S.order.item = 'gear'; S.order.need = 1e6; at(P);
  S.belt.fill('drill'); for (let k = 0; k < 30; k++) advance(0.1); at(P);
  assert.ok(S.proj.got.drill > 0); choose(0); assert.equal(S.proj.hold, true);           // paused, it takes nothing
  const got = S.proj.got.drill; for (let k = 0; k < 30; k++) advance(0.1); assert.equal(S.proj.got.drill, got); at(P); choose(0);
  const cash = S.credits; at(P, 'demo'); choose(0); assert.equal(S.slots[P].m, null); assert.equal(S.credits, cash);
  S.belt.fill('drill'); for (let k = 0; k < 30; k++) advance(0.1); assert.equal(S.proj.got.drill, got);      // no building, nothing taken
  S.belt.fill(null); at(P, 'more'); choose(find(/Space center/)); assert.equal(S.credits, cash); assert.equal(S.slots[P].m.type, 'space');
  STAGES.slice(0, 3).forEach((st, n) => {
    assert.equal(S.proj.stage, n);
    for (const X of Object.keys(st.need)) for (let k = 0; k < 400 && S.proj.stage === n && (S.proj.got[X] || 0) < st.need[X]; k++) { S.belt.fill(null); S.belt[P * 4 - 1] = X; for (let q = 0; q < 6; q++) advance(0.1); }
    assert.equal(good(copy(S)), true);
  });
  assert.equal(S.proj.stage, 3); S.belt.fill(null);
  for (let k = 0; k < 50; k++) advance(0.1); assert.equal(S.proj.sent, 0);              // no wire yet
  S.slots[4].m = mk('plant'); S.slots[4].m.energy = 1000; S.slots[P].w = true; S.slots[P].m.on = true;
  advance(1); assert.equal(S.proj.sent, 0); assert.equal(S.slots[4].m.energy, 1000);    // coal is not burned for it
  S.slots[4].m = mk('wind');
  for (let k = 0; k < 600; k++) advance(1);
  assert.ok(S.proj.sent > 10000); assert.ok(Math.abs(S.proj.sent - S.exported) < 1e-6); assert.equal(good(copy(S)), true);
  const row = game.beltUse(P).find(q => q.item === 'power'); assert.ok(row.kw > 0 && row.kw <= 100); assert.equal(row.free, 100); assert.equal(row.coal, 0);
  assert.ok(game.ACH.find(a => a.id === 'space').have() > 1);
  const sent = S.proj.sent; for (let k = 0; k < 600; k++) advance(1);
  assert.ok(S.proj.sent > sent + 10000); assert.equal(S.proj.stage, 3);                   // it goes on for ever
  for (const spoil of [q => { q.proj.stage = 9; }, q => { q.proj.got = null; }, q => { q.proj.sent = 'x'; }]) { const q = copy(S); spoil(q); assert.equal(good(q), false); }
});
