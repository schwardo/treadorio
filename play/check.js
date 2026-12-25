// What counts as a factory. A save can come from anybody (a link is all it takes to hand one over), so
// both the game and the server ask this before they take one. One file does for both: the page loads it
// as a plain script, and api/_lib/saves.js imports it. It must not throw, whatever it is given.
// Everything a real save has ever held passes: fields that older versions lacked may be missing.
(() => {
  'use strict';
  const PER_PLOT = 4;   // belt cells beside each plot (K in game.js)
  const ITEMS = ['ore', 'coal', 'cuore', 'stone', 'plate', 'cuplate', 'brick', 'gear', 'wire', 'steel', 'circuit', 'motor', 'furnace', 'engine', 'generator', 'drill'];
  const ITEM_NAMES = ['iron ore', 'coal', 'copper ore', 'stone', 'iron plate', 'copper plate', 'brick', 'gear', 'wire', 'steel bar', 'circuit', 'motor', 'furnace', 'engine', 'generator', 'mining drill'];
  const MINED = ['ore', 'coal', 'cuore', 'stone'], MADE = ITEMS.filter(i => !MINED.includes(i));
  const TYPES = ['mine', 'smelter', 'assembler', 'mill', 'store', 'market', 'exchange', 'hq', 'space', 'plant', 'solar', 'wind', 'geo', 'battery'];
  const STOCKS = 10;    // how many stocks the exchange can list
  const STATES = ['idle', 'working', 'starved', 'full', 'depleted', 'nopower', 'charging', 'off'];
  const ACH = ['order1', 'catalog', 'cycle1', 'cycle3', 'sell1', 'sell2', 'sell3', 'cash', 'invest', 'power10', 'export1', 'export2', 'ring', 'loop', 'lane3', 'walk5', 'walk26', 'space'];

  // The game writes parts of a save out as HTML. Every text it keeps in one is a plain name, so text
  // that could be markup means it is not a factory.
  function plain(v, depth = 0) {
    if (typeof v === 'string') return v.length <= 200 && !/[<>&"'`]/.test(v);
    if (v === null || typeof v !== 'object') return true;
    if (depth > 12) return false;
    for (const k of Object.keys(v)) if (!plain(k) || !plain(v[k], depth + 1)) return false;
    return true;
  }
  const BIG = 1e12, obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const num = (v, lo = -BIG, hi = BIG) => typeof v === 'number' && v >= lo && v <= hi, whole = (v, lo, hi) => Number.isInteger(v) && num(v, lo, hi);
  const maybe = (v, ok) => v == null || ok(v), nums = (o, keys) => keys.every(k => maybe(o[k], v => num(v)));
  const text = v => typeof v === 'string';
  const missText = v => typeof v === 'string' && (v === '' || (() => { const parts = v.split(' and '); return parts.length <= 4 && parts.every(n => ITEM_NAMES.includes(n)); })());
  const counts = v => obj(v) && Object.keys(v).every(k => ITEMS.includes(k) && num(v[k]));     // item -> how many
  const tallies = v => obj(v) && Object.values(v).every(n => num(n));
  const history = (h, ok) => Array.isArray(h) && h.length <= 100 && h.every(ok);

  function machine(m, sl) {
    return obj(m) && TYPES.includes(m.type) && whole(m.level, 1, 3)
      && (m.type !== 'mine' || MINED.includes(sl.terrain))
      && (['smelter', 'assembler', 'mill'].includes(m.type) ? MADE.includes(m.recipe) : m.type === 'store' || m.type === 'market' ? ITEMS.includes(m.recipe) : true)
      && counts(m.inb) && Object.values(m.inb).every(n => num(n, 0, 1000))
      && num(m.outb, 0, 1000) && num(m.prog, 0, 1000) && num(m.bad, 0) && maybe(m.stock, v => num(v, 0, 1e6)) && (m.type !== 'store' || num(m.stock))
      && maybe(m.energy, v => num(v, 0, 1e6)) && maybe(m.state, v => STATES.includes(v)) && maybe(m.miss, missText)
      && nums(m, ['sold', 'store', 'fuel', 'kw', 'kwA', 'pf', 'cap']);
  }
  const slot = sl => obj(sl) && (sl.terrain === null || MINED.includes(sl.terrain)) && num(sl.amount) && maybe(sl.prospects, v => num(v, 0, 1000)) && (sl.m === null || machine(sl.m, sl));

  const each = (v, lo, hi, ok = num) => Array.isArray(v) && v.length === STOCKS && v.every(n => ok(n, lo, hi));
  const shares = k => obj(k) && whole(k.n, 0, 1e9) && num(k.acc, 0, 100) && each(k.px, 1, 1e6) && each(k.own, 0, 1e9, whole) && each(k.paid, 0) && maybe(k.won, v => each(v))
    && maybe(k.lots, v => Array.isArray(v) && v.length === STOCKS && v.every(a => Array.isArray(a) && a.length <= 40 && a.every(q => Array.isArray(q) && q.length === 3 && whole(q[0], 0, k.n) && num(q[1], 0, 1e9) && num(q[2], 1, 1e6))))
    && Array.isArray(k.was) && k.was.length <= 100 && k.was.every(w => each(w, 1, 1e6));

  function good(S) {
    if (!obj(S) || S.v !== 1 || !plain(S)) return false;
    if (!Array.isArray(S.slots) || S.slots.length < 12 || S.slots.length > 64 || !S.slots.every(slot) || !S.slots.some(sl => sl.m && sl.m.type === 'hq')) return false;
    const lane = b => Array.isArray(b) && b.length === S.slots.length * PER_PLOT && b.every(it => it === null || ITEMS.includes(it)), o = S.order;
    return lane(S.belt) && maybe(S.belt2, lane) && maybe(S.belt3, lane) && !(S.belt3 && !S.belt2)
      && obj(o) && whole(o.idx, 0, 1000) && num(o.have, 0) && num(o.need, 1) && num(o.reward, 0) && MADE.includes(o.item)
      && num(S.mph, 0.1, 20) && (S.dir === 1 || S.dir === -1) && num(S.pos, 0, 1e4)
      && num(S.beltT, 0, 10) && maybe(S.payAcc, v => num(v, 0, 100)) && maybe(S.incline, v => num(v, 0, 100))   // counted down one step at a time
      && maybe(S.seed, v => whole(v, 1, 2147483647))
      && num(S.credits) && num(S.walked, 0) && num(S.t, 0) && whole(S.ext, 0, 1000) && maybe(S.qlvl, v => num(v, -100, 100))
      && nums(S, ['scrapped', 'soldFor', 'exported', 'scrapT', 'scrapRun'])
      && maybe(S.sped, v => typeof v === 'boolean') && maybe(S.view, text) && maybe(S.back, text) && maybe(S.unl, obj) && maybe(S.scrapBy, counts)
      && maybe(S.base, b => obj(b) && nums(b, ['orders', 'soldFor', 'exported', 'walked'])) && maybe(S.had, h => Array.isArray(h) && h.every(text))
      && maybe(S.proj, p => obj(p) && whole(p.stage, 0, 5) && counts(p.got) && nums(p, ['sent', 'laps', 'wait', 'have']) && maybe(p.v, v => whole(v, 1, 9)) && maybe(p.up, v => num(v, 0, 1e4)) && maybe(p.worlds, v => whole(v, 0, 1e6)) && maybe(p.hold, v => typeof v === 'boolean'))
      && maybe(S.stk, shares)
      && maybe(S.stats, s => obj(s) && num(s.acc) && counts(s.made) && counts(s.used) && history(s.hist, b => obj(b) && counts(b.made) && counts(b.used)))
      && maybe(S.pst, s => obj(s) && num(s.acc) && tallies(s.cur) && history(s.hist, tallies));
  }
  globalThis.treadorioCheck = { good, plain, PER_PLOT, ITEMS, ITEM_NAMES, MINED, MADE, TYPES, STOCKS, STATES, ACH };
})();
