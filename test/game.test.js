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
  assert.equal(check.STOCKS, game.STOCKS.length);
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
  const { init, choose, advance, menu, mk, orderAt, wireAhead, connectHere, extend, ui } = loadGame();
  let x = seed * 7919; const rnd = n => (x = (x * 48271) % 2147483647) % n;
  const game = init(seed), made = { smelter: 'plate', assembler: 'gear', mill: 'steel', store: 'gear', market: 'wire' };
  game.credits = 1e7; game.order = orderAt(12); game.unl = { store: true, market: true }; game.incline = 5; game.mph = 6;
  extend();                                                    // there are more kinds of building than plots to start with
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
  assert.equal(power(0), undefined);
  S.slots[4].m.kw = 210; assert.deepEqual(beltUse(4).map(r => [r.dir, r.item]), [['in', 'coal'], ['out', 'power']]);
  assert.deepEqual(power(4), { dir: 'out', item: 'power', made: 210, peak: 480, level: 'ink' });
  S.slots[6].m.kw = 41.6; S.slots[5].m.on = false;
  assert.deepEqual(beltUse(6), [{ dir: 'out', item: 'power', made: 42, peak: 100, level: 'ink' }]);
  assert.deepEqual(beltUse(5), [{ dir: 'out', item: 'power', made: 0, peak: 60, level: 'warn' }]);
  S.slots[3].w = false;
  assert.equal(power(3).level, 'bad'); assert.equal(power(3).coal + power(3).free, 0);
});

test('a geothermal generator goes on a bare deposit that was prospected deeper, and always makes 20 kW for each time', () => {
  const game = loadGame(), { init, mk, menu, choose, advance, beltUse } = game, S = init(), P = 2, sl = S.slots[P];
  const at = sub => { S.pos = P * game.SPACING; game.ui.sub = sub || null; }, find = re => menu().opts.findIndex(o => re.test(o.label));
  S.credits = 1e4; sl.terrain = 'ore'; sl.amount = 80; sl.m = null; at();
  assert.equal(find(/Geothermal/), -1);                                   // never prospected
  choose(find(/Build a mine/)); at(); for (let i = 0; i < 3; i++) { choose(find(/Prospect deeper/)); at(); }
  assert.equal(find(/Geothermal/), -1);                                   // the mine is in the way
  at('demo'); choose(0); sl.amount = 0; at(); assert.equal(menu().opts.length, 4);
  const was = S.credits; choose(find(/Geothermal/)); assert.equal(sl.m.type, 'geo'); assert.equal(was - S.credits, 200);
  at(); assert.equal(find(/Upgrade/), -1); assert.equal(good(copy(S)), true);
  const next = S.slots[P + 1]; next.terrain = null; next.m = mk('battery'); sl.w = true;
  for (const t of [120, 360, 400]) { S.t = t; next.m.store = 0; S.pos = 0; advance(0.1); advance(0.5); assert.equal(sl.m.kw, 60, 'at ' + t); }     // noon, midnight
  assert.deepEqual(beltUse(P), [{ dir: 'out', item: 'power', made: 60, peak: 60, level: 'ink' }]);
  assert.equal(beltUse(P + 1).find(r => r.item === 'power').free, 60); assert.match(game.statusOf(P), /Up to 60 kW/);
  at('demo'); choose(0); at(); assert.ok(find(/Build a mine/) >= 0); assert.equal(sl.prospects, 3);
});

test('a seed moves the deposits and the wind, the same way each time, and never changes the totals', () => {
  const game = loadGame(), layout = S => S.slots.map(sl => (sl.terrain || '-') + sl.amount).join(' ');
  const totals = S => { const t = {}; for (const sl of S.slots) if (sl.terrain) t[sl.terrain] = (t[sl.terrain] || 0) + sl.amount; return t; };
  const play = seed => {
    const S = game.init(seed), out = { start: layout(S), totals: [totals(S)], ore: [], wind: [] }; S.order = game.orderAt(6);
    assert.deepEqual(S.slots.slice(0, 3).map(sl => [sl.terrain, sl.amount, sl.m.type]), [[null, 0, 'hq'], ['coal', 500, 'mine'], ['ore', 80, 'mine']]);
    for (let t = 0; t < 40000; t += 7) out.wind.push(game.windNow(t));
    for (let k = 0; k < 10; k++) { const was = totals(S).ore; game.extend(); out.ore.push(totals(S).ore - was); if (k % 2) out.totals.push(totals(S)); }
    assert.equal(good(copy(S)), true); out.end = layout(S); return out;
  };
  const old = play(), mean = a => a.reduce((x, y) => x + y) / a.length, starts = new Set(), ends = new Set();
  assert.equal(old.start, '-0 coal500 ore80 -0 -0 cuore80 -0 -0 ore80 -0 cuore60 -0');      // as it was before seeds
  for (let seed = 1; seed <= 60; seed++) {
    const a = play(seed); assert.deepEqual(a, play(seed));
    assert.deepEqual(a.totals, old.totals); assert.deepEqual(a.ore, old.ore);
    assert.ok(Math.abs(mean(a.wind) - mean(old.wind)) < 0.01); assert.notDeepEqual(a.wind, old.wind);
    starts.add(a.start); ends.add(a.end);
  }
  assert.ok(starts.size > 45, String(starts.size)); assert.equal(ends.size, 60);
  for (const seed of [undefined, 1, 2, 3]) { const S = game.init(seed); game.extend(); game.extend(); assert.deepEqual(totals(S), { coal: 700, ore: 420, cuore: 240 }); }     // at order 1, all but stone
  for (const bad of [0, -1, 1.5, 'x', 1e12]) { const S = copy(game.init()); S.seed = bad; assert.equal(good(S), false); }
});

test('the loop extends to 52 plots and no further, and that is a good save', () => {
  const game = loadGame(), S = game.init(); S.credits = 1e6;
  for (let i = 0; i < 20; i++) { S.pos = S.slots.findIndex(sl => sl.m && sl.m.type === 'hq') * game.SPACING; game.ui.sub = null; game.choose(0); }
  assert.equal(S.slots.length, 52); assert.equal(good(copy(S)), true);
  assert.equal(game.ACH.find(a => a.id === 'loop').need, 52);
});

test('a special project area, open from order 11, builds the dish in stages scans for 2 laps, compresses, and sends a world at a time', () => {
  const game = loadGame(), { init, orderAt, mk, menu, choose, advance, ui, STAGES } = game, S = init(), P = 3;
  const find = re => { for (let pg = 0; pg < 3; pg++) { ui.pg = pg; const i = menu().opts.findIndex(o => o && re.test(o.label)); if (i >= 0) return i; } return -1; };
  const at = (p, sub = null) => { S.pos = p * game.SPACING; ui.sub = sub; ui.pg = 0; };
  S.credits = 1e5; at(P, 'more'); S.order = orderAt(9); assert.equal(find(/Special Project Area/), -1);
  S.order = orderAt(10); at(0); assert.equal(find(/project/i), -1); assert.equal(menu().opts.length, 4);      // nothing at the depot
  at(P, 'more'); const was = S.credits; choose(find(/Special Project Area/));
  assert.equal(was - S.credits, 5000); assert.equal(S.slots[P].m.type, 'space');
  at(4, 'more'); assert.equal(find(/Special Project Area/), -1);                                  // only one
  S.order.item = 'gear'; S.order.need = 1e6; at(P);
  S.belt.fill('drill'); for (let k = 0; k < 30; k++) advance(0.1); at(P);
  assert.ok(S.proj.got.drill > 0); choose(0); assert.equal(S.proj.hold, true);           // paused, it takes nothing
  const got = S.proj.got.drill; for (let k = 0; k < 30; k++) advance(0.1); assert.equal(S.proj.got.drill, got); at(P); choose(0);
  const cash = S.credits; at(P, 'demo'); choose(0); assert.equal(S.slots[P].m, null); assert.equal(S.credits, cash);
  S.belt.fill('drill'); for (let k = 0; k < 30; k++) advance(0.1); assert.equal(S.proj.got.drill, got);      // no building, nothing taken
  S.belt.fill(null); at(P, 'more'); choose(find(/Special Project Area/)); assert.equal(S.credits, cash); assert.equal(S.slots[P].m.type, 'space');
  STAGES.slice(0, 3).forEach((st, n) => {
    assert.equal(S.proj.stage, n);
    for (const X of Object.keys(st.need)) for (let k = 0; k < 400 && S.proj.stage === n && (S.proj.got[X] || 0) < st.need[X]; k++) { S.belt.fill(null); S.belt[P * 4 - 1] = X; for (let q = 0; q < 6; q++) advance(0.1); }
    assert.equal(good(copy(S)), true);
  });
  assert.equal(S.proj.stage, 3); S.belt.fill(null);
  const L = S.slots.length * game.SPACING, walk = m => { let left = m / (S.mph * 0.44704 * (S.dir > 0 ? 1 : 0.75)); for (; left > 0; left -= 0.5) advance(0.5); };
  S.mph = 6; walk(1.5 * L); assert.ok(Math.abs(S.proj.laps - 1.5) < 0.02);
  S.dir = -1; walk(L); assert.ok(Math.abs(S.proj.laps - 0.5) < 0.03); S.dir = 1;           // turning back undoes it
  walk(1.4 * L); assert.equal(S.proj.stage, 3); walk(0.2 * L); assert.equal(S.proj.stage, game.COMP);
  assert.equal(good(copy(S)), true);
  // compression: 6 s of work for each circuit, more power as it goes, and nothing used while it has no circuits or too little power
  const hold = S.slots.map(sl => sl.m); S.slots.forEach(sl => { if (sl.m && sl.m.type !== 'space' && sl.m.type !== 'hq') sl.m = null; }); S.belt.fill(null);
  const feed = n => { for (let k = 0; k < n; k++) { S.belt.fill(null); S.belt[P * 4 - 1] = 'circuit'; for (let q = 0; q < 6; q++) advance(0.1); } S.belt.fill(null); };
  assert.equal(game.flops(game.compFlops()), '1.0 KFLOPS'); assert.equal(Math.round(game.compNeed()), 10);
  feed(2); assert.equal(S.proj.got.circuit, 2); assert.equal(S.proj.up, 0);                    // on no wire
  S.slots[4].m = mk('battery'); S.slots[4].m.level = 3; S.slots[4].m.store = 9000; S.slots[P].w = true; S.slots[P].m.on = true;
  for (let k = 0; k < 40; k++) advance(0.5);
  assert.ok(Math.abs(S.proj.up - 12) < 0.01, String(S.proj.up)); assert.equal(game.stalled(), false); assert.match(game.statusOf(P), /Waiting for circuits/);
  const kept = S.slots[4].m.store; for (let k = 0; k < 10; k++) advance(0.5); assert.equal(S.slots[4].m.store, kept);
  for (let g = 0; g < 9; g++) { feed(10); assert.ok(S.proj.stage === game.COMP); }
  assert.equal(S.proj.got.circuit, 80);                                                       // and no more than it needs
  for (let k = 0; k < 1500; k++) { S.slots[4].m.store = 9000; advance(0.5); }
  assert.ok(game.stalled()); assert.ok(Math.abs(game.compNeed() - 375) < 5); assert.match(game.statusOf(P), /Stalled/);     // one battery gives 375 kW
  assert.equal(good(copy(S)), true);
  for (const i of [5, 6]) { S.slots[i].m = mk('battery'); S.slots[i].m.level = 3; S.slots[i - 1].w = true; }
  for (let k = 0; k < 1500 && S.proj.stage === game.COMP; k++) { for (const i of [4, 5, 6]) S.slots[i].m.store = 9000; advance(0.5); }
  assert.equal(S.proj.stage, game.BEAM); assert.equal(S.proj.up < 1, true);
  hold.forEach((m, i) => { S.slots[i].m = m; }); S.slots.forEach(sl => { sl.w = false; }); S.slots[P].m.on = false; S.proj.up = 0; S.proj.wait = 0; S.belt.fill(null);
  // the uplink: nothing without a wire, then 1 KB/s, stalling for want of power
  advance(1); assert.equal(S.proj.up, 0); assert.equal(Math.round(game.upRate()), 1000); assert.equal(Math.round(game.upNeed()), 10);
  S.slots.forEach(sl => { if (sl.m && sl.m.type === 'mine') sl.m = null; });
  S.slots[4].m = mk('plant'); S.slots[P].w = true; S.slots[P].m.on = true;
  advance(1); assert.equal(S.proj.up, 0); assert.ok(game.stalled()); assert.match(game.statusOf(P), /Stalled/); assert.ok(game.todos().some(t => /stalled/.test(t.text)));
  S.slots[4].m.energy = 1e6;
  for (let k = 0; k < 1200; k++) advance(1);
  const kw = game.upNeed(); assert.ok(kw > 280 && kw <= 300, String(kw)); assert.ok(game.stalled());   // a 300 kW plant gets it no further
  const used = S.slots[4].m.energy; for (let k = 0; k < 50; k++) advance(1); assert.equal(S.slots[4].m.energy, used);      // and a stall uses nothing
  const row = game.beltUse(P).find(q => q.item === 'power'); assert.equal(row.kw, Math.round(kw)); assert.equal(row.coal, 300); assert.equal(row.level, 'bad');
  assert.equal(good(copy(S)), true);
  // with plenty it finishes, needing 5 MW for the last of it, and begins again
  S.proj.up = game.UP_TIME; assert.ok(Math.abs(game.upSent() / game.WORLD_B - 1) < 1e-6); assert.equal(Math.round(game.upNeed()), 5000); assert.equal(game.bytes(game.upSent()), '2.1 ZB');
  S.proj.up = game.UP_TIME - 3; S.proj.wait = 0;
  for (let i = 5; i < 12; i++) S.slots[i].m = null;
  const more = n => { for (let i = 4; i < 4 + n; i++) { const m = S.slots[i].m = mk('battery'); m.level = 3; m.store = 9000; S.slots[i].w = true; } };
  more(8); advance(1); assert.equal(S.proj.worlds, 0); assert.ok(game.stalled());
  while (S.slots.length < 40) game.extend(); { const q = S.slots.findIndex(sl => sl.m && sl.m.type === 'space'); for (let i = 1; i <= 27; i++) { const sl = S.slots[(q + i) % 40]; if (sl.m && sl.m.type === 'hq') continue; sl.m = mk('battery'); sl.m.level = 3; sl.m.store = 9000; } S.slots.forEach(sl => { sl.w = true; }); }
  const a = game.ACH.find(x => x.id === 'space'); assert.equal(a.have(), 0); S.proj.wait = 0; for (let k = 0; k < 5; k++) advance(1);
  assert.equal(S.proj.worlds, 1); assert.equal(a.have(), 1); assert.equal(S.proj.stage, game.BEAM); assert.ok(S.proj.up < 5); assert.equal(good(copy(S)), true);
  for (const spoil of [q => { q.proj.stage = 9; }, q => { q.proj.got = null; }, q => { q.proj.sent = 'x'; }]) { const q = copy(S); spoil(q); assert.equal(good(q), false); }
});

test('a special project from when it had five stages carries on where it was', () => {
  const game = loadGame(), old = (stage, got, up = 0) => { const S = game.init(); S.proj = { stage, got, laps: 0, up, worlds: 1, hold: false }; const c = copy(S); assert.equal(good(c), true); game.load(c); game.load(c); return c.proj; };
  assert.deepEqual(old(2, { circuit: 40 }).got, { motor: 40 });
  const p = old(4, {}, 700); assert.equal(p.stage, game.BEAM); assert.equal(p.up, 700); assert.equal(p.worlds, 1);
  assert.equal(old(3, {}).stage, game.SCAN);
});

test('nothing gives the special project away before a player sees it', () => {
  const told = /radar|dish|satellite|microwave|petabyte|into space|neural|connectome|uplink|zettabyte|\bZB\b|space (center|project|beam)|scaffold|compression|flops/i, read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  for (const f of ['index.html', 'play/index.html', 'rules/index.html', 'about/index.html']) assert.doesNotMatch(read(f), told, f);
  const game = loadGame(), S = game.init(), P = 3, a = game.ACH.find(x => x.id === 'space');
  assert.doesNotMatch(a.name + a.what + game.TYPE.space, told); assert.equal(a.name, 'Special project (1 world)');
  S.order = game.orderAt(10); S.credits = 1e5; S.pos = P * game.SPACING;
  for (const sub of [null, 'more']) { game.ui.sub = sub; assert.doesNotMatch(JSON.stringify(game.menu()), told); }
  S.slots[P].m = game.mk('space'); game.ui.sub = null;
  assert.doesNotMatch(JSON.stringify(game.menu()) + game.statusOf(P) + game.bldRow(game.bldGroups().find(g => g.type === 'space')), told);
});

test('F asks once in each game, and then turns achievements off there for good', () => {
  const game = loadGame(), { ui } = game, now = Date.now; let t = 1e12; Date.now = () => t;
  try {
    let S = game.init(); game.player = { ach: {} };
    game.fastKey(); assert.equal(ui.fast, false); assert.equal(S.sped, undefined); assert.match(ui.msg, /achievements.*again/);
    t += 7000; game.fastKey(); assert.equal(ui.fast, false);        // too late to be an answer, so it asks again
    S.order = game.orderAt(1); game.achCheck(); assert.deepEqual(Object.keys(game.player.ach), ['order1']);   // asking costs nothing
    t += 1000; game.fastKey(); assert.equal(ui.fast, true); assert.equal(S.sped, true);
    S.soldFor = 600; game.achCheck(); assert.deepEqual(Object.keys(game.player.ach), ['order1']);             // what was earned stays
    t += 9000; game.fastKey(); assert.equal(ui.fast, false); game.fastKey(); assert.equal(ui.fast, true);     // no more questions
    assert.equal(good(copy(S)), true); game.load(copy(S)); game.achRebase(); assert.equal(game.S.sped, true); // nor does a copy start clean
    S = game.init(); S.soldFor = 600; game.achCheck(); assert.ok('sell1' in game.player.ach);                 // another game is unaffected
  } finally { Date.now = now; }
  const S = copy(game.init()); S.sped = 'yes'; assert.equal(good(S), false);
});

test('the stock exchange: one per factory, 3, 6 then 10 stocks, and buying and selling', () => {
  const game = loadGame(), S = game.init(7), { ui, menu, choose } = game, P = 3, find = re => menu().opts.findIndex(o => o && re.test(o.label));
  S.slots[P].terrain = null; S.slots[P].m = null; S.pos = P * game.SPACING; S.credits = 100000;
  const seek = re => { for (let i = 0; i < 6 && find(re) < 0; i++) choose(3); return find(re); };
  ui.sub = 'more'; ui.pg = 0; assert.match(menu().opts[seek(/^Stock exchange/)].lock, /order 11/);
  S.order = game.orderAt(10); choose(seek(/^Stock exchange/)); assert.equal(S.slots[P].m.type, 'exchange'); assert.equal(S.credits, 97500);
  for (const [level, n] of [[1, 3], [2, 6], [3, 10]]) { S.slots[P].m.level = level; assert.equal(game.stockList().length, n); }
  S.slots[P].m.level = 3; delete S.stk; game.stockList(); assert.ok(S.stk);            // a save with the building but no prices gets them
  S.slots[P].m.level = 1; ui.sub = null; choose(find(/^Trade/)); choose(0); assert.match(menu().title, /^BELT/);
  choose(1); assert.equal(S.stk.own[0], 100); assert.equal(S.credits, 87500); assert.equal(game.invested(), 10000);
  choose(2); assert.equal(S.stk.own[0], 50); assert.equal(S.credits, 92500); assert.equal(S.stk.paid[0], 5000);
  choose(3); assert.equal(S.credits, 97500); assert.equal(S.stk.paid[0], 0); assert.ok(menu().opts[3].lock);
  S.credits = 10; choose(0); assert.equal(S.stk.own[0], 0); assert.equal(S.credits, 10);
  S.stk.own[9] = 5; assert.deepEqual(game.stockList(), [0, 1, 2]);                 // held from a higher level: kept, but not listed
  assert.match(game.statusOf(P), /until you upgrade it/);
  ui.sub = 'more'; S.slots[4].terrain = null; S.slots[4].m = null; S.pos = 4 * game.SPACING; for (let i = 0; i < 6; i++) { assert.equal(find(/^Stock exchange/), -1); choose(3); }
});

test('share prices move with walking time only, the same way for the same seed, and stay a good save', () => {
  const run = (seed, there) => { const g = loadGame(), S = g.init(seed); S.slots[3].terrain = null; S.slots[3].m = g.mk('exchange'); g.stockList(); for (let i = 0; i < 12000; i++) { if (there && i % 50 === 0) S.dir = -S.dir; g.advance(0.1); } assert.equal(good(copy(S)), true); return S.stk; };
  const a = run(5), b = run(5, true), c = run(6);
  assert.equal(a.n, b.n); assert.deepEqual(a.px, b.px); assert.notDeepEqual(a.px, c.px); assert.ok(Math.abs(a.n - 1200 / game.STOCK_STEP) <= 1); assert.equal(a.was.length, 12);
  for (const spoil of [k => { k.px.pop(); }, k => { k.own[0] = 'x'; }, k => { k.own[0] = 0.5; }, k => { k.was = [null]; }, k => { k.px[0] = null; }, k => { k.acc = 1e11; }]) {
    const S = copy(game.init()); S.stk = copy(a); assert.equal(good(S), true); spoil(S.stk); assert.equal(good(S), false, spoil.toString());
  }
});

test('distance does not count at 4 times speed, and the factory still runs', () => {
  const g = loadGame(), S = g.init(), { ui } = g; ui.paused = false;
  g.advance(0.1); const was = S.walked, t = S.t, pos = S.pos, ses = ui.session; assert.ok(was > 0);
  ui.fast = true; g.advance(0.1); assert.equal(S.walked, was); assert.equal(ui.session, ses); assert.ok(S.t > t); assert.notEqual(S.pos, pos);
  ui.fast = false; g.advance(0.1); assert.ok(S.walked > was);
});

test('Marathon counts every game, and Five miler only this one', () => {
  const g = loadGame(), S = g.init(), mi = 1609.344; g.player = { ach: {}, elsewhere: 25 * mi };
  S.walked = 1 * mi; g.achCheck(); assert.deepEqual(Object.keys(g.player.ach), []);
  S.walked = 1.3 * mi; g.achCheck(); assert.deepEqual(Object.keys(g.player.ach), ['walk26']);
});

test('achievements for $25,000 in cash and $100,000 in shares', () => {
  const g = loadGame(), S = g.init(), by = id => g.ACH.find(a => a.id === id);
  S.credits = 25000; assert.equal(by('cash').have(), 25000); assert.equal(by('invest').have(), 0); assert.equal(by('invest').name, 'Wolf of Belt Street');
  S.slots[3].terrain = null; S.slots[3].m = g.mk('exchange'); g.stockList(); S.stk.own[0] = 1000; assert.equal(by('invest').have(), 100000);
});

test('the investments page: average price paid, and profit and loss on shares held and sold', () => {
  const g = loadGame(), S = g.init(3), { ui, choose } = g, P = 3;
  assert.deepEqual(g.holdings().rows, []);
  S.slots[P].terrain = null; S.slots[P].m = g.mk('exchange'); S.pos = P * g.SPACING; S.credits = 50000; g.stockList();
  const cash = S.credits; ui.sub = 'stock'; ui.stock = 0;
  S.stk.px[0] = 100; choose(1); S.stk.px[0] = 200; choose(1);                       // 100 at $100, then 50 at $200
  let [r] = g.holdings().rows; assert.equal(r.own, 150); assert.ok(Math.abs(r.avg - 20000 / 150) < 1e-9); assert.equal(r.total, 10000);
  choose(2); [r] = g.holdings().rows; assert.equal(r.own, 75); assert.ok(Math.abs(r.avg - 20000 / 150) < 1e-9);    // selling half leaves the average alone
  assert.ok(Math.abs(r.won - 5000) < 1e-6); assert.ok(Math.abs(r.total - 10000) < 1e-6); assert.equal(good(copy(S)), true);
  S.stk.px[0] = 50; assert.ok(Math.abs(g.holdings().rows[0].total - (S.credits + g.invested() - cash)) < 1e-6);
  choose(3); const h = g.holdings(); assert.equal(h.rows.length, 0); assert.ok(Math.abs(h.total - (S.credits - cash)) < 1e-6);
  S.stk.won = [1]; assert.equal(good(copy(S)), false);
});

test('price history is rebuilt from the seed, and purchases are kept until their shares are sold', () => {
  const g = loadGame(), S = g.init(9), { ui, choose, advance } = g, P = 3, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ${b}`);
  S.slots[P].terrain = null; S.slots[P].m = g.mk('exchange'); S.credits = 1e6; g.stockList();
  const seen = [S.stk.px[4]]; for (let i = 0; i < 3000; i++) { const n = S.stk.n; advance(0.1); if (S.stk.n > n) seen.push(S.stk.px[4]); if (i === 1500) g.stockHist(); }
  assert.deepEqual(g.stockHist()[4], seen); g.load(copy(S)); assert.deepEqual(g.stockHist()[4], seen);
  const T = g.S, buy = i => { T.pos = P * g.SPACING; ui.sub = 'stock'; ui.stock = 0; choose(i); }, at = T.stk.n;
  buy(0); buy(0); assert.equal(T.stk.lots[0].length, 1); assert.equal(T.stk.lots[0][0][0], at); assert.equal(T.stk.lots[0][0][1], T.stk.own[0]);
  for (let i = 0; i < 60; i++) advance(0.1); buy(1); assert.equal(T.stk.lots[0].length, 2);
  buy(2); near(T.stk.lots[0].reduce((n, q) => n + q[1], 0), T.stk.own[0]); assert.equal(good(copy(T)), true);
  buy(3); assert.deepEqual(T.stk.lots[0], []);
  for (let j = 0; j < 45; j++) { for (let i = 0; i < 51; i++) advance(0.1); buy(0); } assert.equal(T.stk.lots[0].length, 40); near(T.stk.lots[0].reduce((n, q) => n + q[1], 0), T.stk.own[0]); assert.equal(good(copy(T)), true);
  for (const bad of [[1, 2], ['x', 1, 1], [1e8, 1, 1], [1, 1, null]]) { const s = copy(T); s.stk.lots[0][0] = bad; assert.equal(good(s), false); }
});

test('a price is green or red only for shares you hold, by what you paid for them', () => {
  const g = loadGame(), S = g.init(4); S.slots[3].terrain = null; S.slots[3].m = g.mk('exchange'); S.pos = 3 * g.SPACING; S.credits = 1e6; g.stockList();
  S.stk.px[0] = 87.67; assert.equal(g.stockTone(0), 0);
  g.ui.sub = 'stock'; g.ui.stock = 0; g.choose(0); assert.equal(g.stockTone(0), 0);        // just bought: even
  S.stk.px[0] = 90; assert.equal(g.stockTone(0), 1); S.stk.px[0] = 80; assert.equal(g.stockTone(0), -1); assert.equal(g.stockTone(1), 0);
  g.choose(3); assert.equal(g.stockTone(0), 0);
});
