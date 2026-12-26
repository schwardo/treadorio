'use strict';
// Older browsers (Chrome before 99, Firefox before 112, such as the web engine on an old Android
// treadmill screen) have no canvas roundRect. This adds the path it draws: radii as one number or
// [top-left, top-right, bottom-right, bottom-left].
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    const a = Array.isArray(r) ? r : [r || 0], k = Math.min(Math.abs(w), Math.abs(h)) / 2;
    const [tl, tr, br, bl] = (a.length === 1 ? [a[0], a[0], a[0], a[0]] : a.length === 2 ? [a[0], a[1], a[0], a[1]] : a.length === 3 ? [a[0], a[1], a[2], a[1]] : a).map(v => Math.min(k, Math.max(0, +v || 0)));
    this.moveTo(x + tl, y);
    this.arcTo(x + w, y, x + w, y + h, tr); this.arcTo(x + w, y + h, x, y + h, br);
    this.arcTo(x, y + h, x, y, bl); this.arcTo(x, y, x + w, y, tl);
    this.closePath();
  };
}
/* ---------- rules ---------- */
const SPACING = 20, K = 4, BELT_DT = 0.5, OUTCAP = 4, MAXSLOTS = 52, SAVE_KEY = 'treadline-v1'; // storage keys and the export marker keep the game's first name (Treadline) so existing saves still load
const MINE_TIME = 6, LVL = [0, 1, 1.6, 2.5], UPMULT = [0, 0, 1.5, 3];
const COST = { mine: 40, smelter: 50, assembler: 80, mill: 120, store: 60, market: 100, exchange: 2500, space: 5000, plant: 150, solar: 120, wind: 160, geo: 200, battery: 120 };
// Prospecting deeper adds a flat amount, and each go at the same plot costs about 1.6 times the last ($5 steps):
// $50, 80, 130, 205, 330...
const PROSPECT = 80, prospectCost = n => Math.round(50 * Math.pow(1.6, n) / 5) * 5;
const DIG_COST = 80, DIG_STONE = 100;   // turning an empty plot into a stone deposit
const TYPE = { mine: 'mine', smelter: 'smelter', assembler: 'assembler', mill: 'steel mill', store: 'warehouse', market: 'market', exchange: 'stock exchange', hq: 'depot', space: 'special project area',
  plant: 'coal power plant', solar: 'solar panel', wind: 'windmill', geo: 'geothermal generator', battery: 'battery' };
const plural = (t, n) => n === 1 ? TYPE[t] : t === 'battery' ? 'batteries' : TYPE[t] + 's';
const STORE_PER_LEVEL = 20, storeCap = m => STORE_PER_LEVEL * m.level;
// A market pays half an item's value (the depot pays full value, for the order's item only) and
// needs MARKET_TIME seconds between sales at level 1.
const MARKET_TIME = 4, price = it => Math.ceil(ITEMS[it].value / 2);
const passive = m => m.type === 'store' || m.type === 'market';   // stands beside the belt; makes and needs nothing
const ITEMS = {
  ore:     { name: 'iron ore',     c: '#7c95b4', shape: 'circle',  value: 0 },
  coal:    { name: 'coal',         c: '#2e3237', shape: 'circle',  value: 0, edge: '#b8bec6' },   // dark, so it gets a light rim to show on the belt
  cuore:   { name: 'copper ore',   c: '#c8703a', shape: 'circle',  value: 0, unlock: 1 },
  stone:   { name: 'stone',        c: '#b9ae98', shape: 'circle',  value: 0, unlock: 4 },
  plate:   { name: 'iron plate',   c: '#dde7f2', shape: 'square',  value: 2 },
  cuplate: { name: 'copper plate', c: '#f5a96a', shape: 'square',  value: 2 },
  brick:   { name: 'brick',        c: '#c4573b', shape: 'bar',     value: 2 },
  gear:    { name: 'gear',         c: '#9fb4cc', shape: 'hex',     value: 6 },
  wire:    { name: 'wire',         c: '#ffbd4a', shape: 'diamond', value: 1 },
  steel:   { name: 'steel bar',    c: '#8ecae6', shape: 'bar',     value: 8 },
  circuit: { name: 'circuit',      c: '#62c98a', shape: 'chip',    value: 12 },
  motor:   { name: 'motor',        c: '#c9a0f2', shape: 'ring',    value: 35 },
  furnace: { name: 'furnace',      c: '#ff8a5c', shape: 'tri',     value: 30 },
  engine:  { name: 'engine',       c: '#e25b8f', shape: 'chip',    value: 90 },
  generator: { name: 'generator',  c: '#fff07a', shape: 'star',    value: 250 },
  drill:   { name: 'mining drill', c: '#4fd1c5', shape: 'drill',   value: 320 },
};
const RECIPES = {
  plate:   { in: { ore: 1 },             n: 1, time: 6,  by: 'smelter',   unlock: 0 },
  cuplate: { in: { cuore: 1 },           n: 1, time: 6,  by: 'smelter',   unlock: 1 },
  brick:   { in: { stone: 1 },           n: 1, time: 6,  by: 'smelter',   unlock: 4 },
  gear:    { in: { plate: 2 },           n: 1, time: 8,  by: 'assembler', unlock: 0 },
  wire:    { in: { cuplate: 1 },         n: 2, time: 4,  by: 'assembler', unlock: 1 },
  steel:   { in: { plate: 2 },           n: 1, time: 10, by: 'mill',      unlock: 5 },
  circuit: { in: { plate: 1, wire: 2 },  n: 1, time: 10, by: 'assembler', unlock: 2 },
  motor:   { in: { gear: 1, circuit: 1 },n: 1, time: 16, by: 'assembler', unlock: 3 },
  furnace: { in: { brick: 4, steel: 1 }, n: 1, time: 14, by: 'assembler', unlock: 6 },
  engine:  { in: { motor: 1, steel: 2 }, n: 1, time: 20, by: 'assembler', unlock: 7 },
  generator: { in: { engine: 1, furnace: 1 }, n: 1, time: 24, by: 'assembler', unlock: 8 },
  drill:   { in: { coal: 2, wire: 4, generator: 1 }, n: 1, time: 30, by: 'assembler', unlock: 9, power: true },   // power: assembled only on the wire, never by burning coal
};
// An item is open once you have reached order number (unlock + 1), i.e. filled `unlock` orders.
// Each one opens an order ahead of its first order, so there is time to build for it.
const unlockOf = i => RECIPES[i] ? RECIPES[i].unlock : ITEMS[i].unlock || 0;
const ORDERS = [
  { item: 'plate', need: 20, reward: 80 },
  { item: 'gear', need: 20, reward: 150 },
  { item: 'wire', need: 40, reward: 150 },
  { item: 'circuit', need: 25, reward: 300 },
  { item: 'motor', need: 20, reward: 600 },
  { item: 'brick', need: 30, reward: 300 },
  { item: 'steel', need: 20, reward: 400 },
  { item: 'furnace', need: 15, reward: 700 },
  { item: 'engine', need: 10, reward: 1200 },
  { item: 'generator', need: 6, reward: 2000 },
  { item: 'drill', need: 4, reward: 2500 },
];
const ENDLESS = ['gear', 'circuit', 'motor', 'furnace', 'engine', 'generator', 'drill'];
const mod = (a, n) => ((a % n) + n) % n;
const pl = it => /ore$|^wire$|^stone$|^coal$/.test(it) ? ITEMS[it].name : ITEMS[it].name + 's';
const cap = s => s[0].toUpperCase() + s.slice(1);

function orderAt(idx) {
  if (idx < ORDERS.length) return { idx, have: 0, ...ORDERS[idx] };
  const k = idx - ORDERS.length, item = ENDLESS[k % ENDLESS.length];
  const need = Math.max(5, Math.round(25 * Math.pow(1.3, Math.floor(k / ENDLESS.length) + 1) * Math.min(1, 36 / ITEMS[item].value)));
  return { idx, have: 0, item, need, reward: need * ITEMS[item].value * 2 };
}
function mk(type, recipe) {
  return { type, level: 1, recipe: recipe || null, inb: {}, outb: 0, prog: 0, crafting: false, bad: 0, state: 'idle', miss: '', stock: 0, on: POWER.includes(type) };
}
/* ---------- what differs from game to game ----------
   Each new game gets a seed (S.seed), which places the starting deposits, deals out what each loop
   extension adds and shifts the wind. Everything else is the same every time, and so are the totals:
   the shuffle moves deposits about but never adds or drops one, so no game is short of anything. A
   game from before seeds has none and keeps the one fixed layout and wind it began with. */
const newSeed = () => 1 + Math.floor(Math.random() * 2147483646);
// Random numbers from 0 to 1 that depend only on the seed and what they are for.
function dice(seed, use) {
  let a = (seed ^ Math.imul(use + 1, 0x9E3779B1)) >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffled(list, roll) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const DICE = { start: 0, wind: 1, pair: 1000, spots: 2000 };       // what dice() is for; pair and spots are counted up from there
// The deposits on the four plots of extension k (0 for the first), as [item, amount] or null. Each is
// 20 bigger for each extension before it. They come in pairs of extensions: iron in both, coal and
// copper once each, and stone in the second. A seed moves coal or copper (never both) to the second in
// some pairs, at the size it would have had, and shuffles which plot gets what.
function extDeposits(k, seed) {
  const pair = k - k % 2, late = seed ? [null, 'coal', 'cuore'][Math.floor(dice(seed, DICE.pair + pair)() * 3)] : null, here = it => (it === late) === (k % 2 === 1);
  const four = [here('coal') ? ['coal', 200 + 20 * pair] : null, ['ore', 120 + 20 * k], k % 2 ? ['stone', 100 + 20 * k] : null, here('cuore') ? ['cuore', 100 + 20 * pair] : null];
  return seed ? shuffled(four, dice(seed, DICE.spots + k)) : four;
}
function newGame(seed) {
  const slots = [];
  for (let i = 0; i < 12; i++) slots.push({ terrain: null, amount: 0, prospects: 0, m: null });
  const dep = (i, t, a) => { slots[i].terrain = t; slots[i].amount = a; };
  dep(1, 'coal', 500); dep(2, 'ore', 80);
  // The coal and iron mines by the depot are always there, so every game opens the same way.
  const at = seed ? shuffled([3, 4, 5, 6, 7, 8, 9, 10, 11], dice(seed, DICE.start)) : [5, 8, 10];
  dep(at[0], 'cuore', 80); dep(at[1], 'ore', 80); dep(at[2], 'cuore', 60);
  slots[0].m = mk('hq'); slots[1].m = mk('mine'); slots[2].m = mk('mine');
  return { v: 1, ...(seed ? { seed } : {}), slots, belt: Array(12 * K).fill(null), beltT: 0, pos: 0, dir: 1, credits: 100,
    walked: 0, walkAcc: 0, t: 0, order: orderAt(0), ext: 0, mph: 3, incline: 0, payAcc: 0, scrapped: 0, unl: { store: false, market: false }, pw: 1 };
}

let S = null;

/* ---------- power ----------
   Smelters, steel mills and assemblers burn coal, unless they are connected to a wire: then they
   run on power instead. Wires run between neighbouring plots (sl.w is the wire from a plot to the
   next one round the loop), and the plots they join make one network. Power comes from coal power
   plants, solar panels, windmills and geothermal generators on the network, and batteries store
   what is spare. A geothermal generator stands on a deposit that has been prospected deeper, and
   makes GEO_KW for each time it was, day and night; it has no levels of its own.
   A coal through a plant runs about four smelter crafts, against one when a smelter burns it. */
const POWER = ['plant', 'solar', 'wind', 'geo', 'battery'];
const isGen = m => !!m && POWER.includes(m.type);
const takesSpare = m => !!m && (m.type === 'hq' || m.type === 'space');      // on a wire, they take the sun, wind and geothermal power left over
const crafts = m => !!m && (m.type === 'smelter' || m.type === 'assembler' || m.type === 'mill');
const needsPower = m => crafts(m) && !!RECIPES[m.recipe] && !!RECIPES[m.recipe].power;   // a recipe that can only be made on power
const burnsCoal = m => crafts(m) && !m.on && !needsPower(m);
const DRAW_KW = { smelter: 90, mill: 120, assembler: 15 };     // while working, at level 1
const COAL_CRAFTS = { smelter: 1, mill: 1, assembler: 2 };      // crafts per coal, burning it directly
const PLANT_KW = 300, COAL_KJ = 2400, SOLAR_KW = 60, WIND_KW = 100, GEO_KW = 20, BAT_KJ = 3000, BAT_KW = 150, DAY = 480, WIRE_COST = 10;
const POWER_UNLOCK = { plant: 2, battery: 3, solar: 4, wind: 5 };   // open from order (value + 1)
const powerLock = t => S.order.idx >= POWER_UNLOCK[t] ? null : `Unlocks at order ${POWER_UNLOCK[t] + 1}`;
const depthOf = sl => sl.prospects || 0;      // how many times a deposit has been prospected deeper
// The most the power building on a plot can make (not for batteries).
const peakKw = sl => sl.m.type === 'geo' ? GEO_KW * depthOf(sl) : { plant: PLANT_KW, solar: SOLAR_KW, wind: WIND_KW }[sl.m.type] * LVL[sl.m.level];
const batCap = m => BAT_KJ * m.level;
// Sunlight follows an 8-minute day of walking; the wind rises and falls on its own.
const sunNow = t => Math.max(0, Math.sin(2 * Math.PI * t / DAY));
let gusts = { seed: 0, a: 0, b: 0 };      // where in its two waves the wind starts, which the seed decides
function windNow(t) {
  const seed = S && S.seed || 0;
  if (gusts.seed !== seed) { const roll = dice(seed, DICE.wind); gusts = seed ? { seed, a: roll() * 2 * Math.PI, b: roll() * 2 * Math.PI } : { seed, a: 0, b: 0 }; }
  return Math.max(0, Math.min(1, 0.55 + 0.3 * Math.sin(t / 23 + gusts.a) + 0.25 * Math.sin(t / 61 + 2 + gusts.b)));
}
// How many of an item a building keeps on hand, taking it off the belt until it has that many.
function inCap(m, it) {
  if (!m || passive(m) || takesSpare(m) || m.type === 'mine') return 0;
  if (it === 'coal' && m.type === 'plant') return 4;
  const r = RECIPES[m.recipe], want = r && r.in[it] ? r.in[it] * 2 : 0;
  return it === 'coal' && burnsCoal(m) ? want + 2 : want;     // fuel on top of any coal the recipe uses
}
// How many it needs before it can go on.
const needOf = (m, X) => (X === 'coal' && (m.type === 'plant' || burnsCoal(m)) ? 1 : 0) + (RECIPES[m.recipe] && RECIPES[m.recipe].in[X] || 0);
// At most RUN_MAX machines drawing power on one stretch of wire. A stretch is a run of wires with no
// power building (plant, solar panel, windmill, geothermal generator or battery) in it: a power building ends one stretch
// and starts the next, so it can serve a full stretch on either side. Only connected smelters, steel
// mills and assemblers count, so a stretch can cross any number of empty plots, mines, warehouses and
// markets, and extending the loop never breaks one. A stretch with too many (a power building was
// demolished) carries no power until it is put right.
const RUN_MAX = 3;
const bridges = p => isGen(S.slots[p].m);
// The run each wire (by the plot it starts from) belongs to, and the plots each run covers.
function wireRuns() {
  const N = S.slots.length, run = Array(N).fill(-1), runs = [];
  for (let i = 0; i < N; i++) {
    if (!S.slots[i].w || run[i] >= 0) continue;
    let s = i, k = 0;
    while (k < N && S.slots[mod(s - 1, N)].w && !bridges(s)) { s = mod(s - 1, N); k++; }
    const r = []; let j = s;
    do { run[j] = runs.length; r.push(j); j = (j + 1) % N; } while (S.slots[j].w && !bridges(j) && run[j] < 0);
    runs.push(r);
  }
  return { run, runs };
}
// The machines drawing power on a run.
const drawsOn = p => crafts(S.slots[p].m) && !!S.slots[p].m.on;
function runLoad(r) {
  const at = new Set(r); at.add((r[r.length - 1] + 1) % S.slots.length);
  return [...at].filter(drawsOn).length;
}
// Wires in runs with more machines than RUN_MAX.
function deadWires() {
  const { runs } = wireRuns(), dead = new Set();
  for (const r of runs) if (runLoad(r) > RUN_MAX) r.forEach(a => dead.add(a));
  return dead;
}
// How many machines the run through wire a would have if it were laid.
function loadIfLaid(a) {
  const was = S.slots[a].w; S.slots[a].w = true;
  const { run, runs } = wireRuns(), n = runLoad(runs[run[a]]);
  S.slots[a].w = was; return n;
}
const wireLock = a => S.slots[a].w || loadIfLaid(a) <= RUN_MAX ? null
  : `That would put ${loadIfLaid(a)} machines on one stretch of wire, and the most is ${RUN_MAX}. Put a power building between them`;
// Why the machine on plot si cannot be connected, if its stretch of wire is full.
function connectLock(si) {
  const m = S.slots[si].m; if (m && m.on) return null;
  const side = runsAt(si);
  return side.length && side[0].load >= RUN_MAX ? `This stretch of wire already has ${RUN_MAX} machines, the most it can carry. Put a power building along it to start a new one` : null;
}
// The runs touching plot si: { wires, load, to }, with to the neighbour each one leaves by. A plot in
// the middle of a run is on one run; a power building can be between two.
function runsAt(si) {
  const N = S.slots.length, { run, runs } = wireRuns(), out = [];
  for (const [a, to] of [[si, (si + 1) % N], [mod(si - 1, N), mod(si - 1, N)]]) {
    if (!S.slots[a].w || (!bridges(si) && out.length)) continue;
    out.push({ wires: runs[run[a]], load: runLoad(runs[run[a]]), to });
  }
  return out;
}
// Networks: the plots each wire joins. Returns a network number for every plot.
function nets() {
  const N = S.slots.length, net = Array(N).fill(-1), dead = deadWires(), live = a => S.slots[a].w && !dead.has(a); let nn = 0;
  for (let i = 0; i < N; i++) {
    if (net[i] >= 0) continue;
    const q = [i]; net[i] = nn;
    while (q.length) {
      const a = q.pop(), b = (a + 1) % N, c = mod(a - 1, N);
      if (live(a) && net[b] < 0) { net[b] = nn; q.push(b); }
      if (live(c) && net[c] < 0) { net[c] = nn; q.push(c); }
    }
    nn++;
  }
  return net;
}
function pstats() { if (!S.pst) S.pst = { acc: 0, cur: {}, hist: [] }; return S.pst; }
// One step of every network: demand is met from the sun, wind and geothermal first, then plants, then
// batteries; whatever those and the plants have spare charges the batteries. When there is
// not enough, every machine on that network slows by the same share (m.pf).
function gridStep(dt) {
  if (S.proj && spaceAt() >= 0 && !S.slots[spaceAt()].m.on) S.proj.wait = 0;
  const net = nets(), sun = sunNow(S.t), wind = windNow(S.t), pst = pstats(), add = (k, v) => { if (v > 0) pst.cur[k] = (pst.cur[k] || 0) + v * dt; };
  const groups = new Map();
  S.slots.forEach((sl, si) => {
    const m = sl.m; if (!m || !(crafts(m) || isGen(m) || takesSpare(m))) return;
    m.kw = 0;
    if (!m.on) { if (isGen(m)) { m.state = 'off'; m.bad = 0; } return; }
    if (!groups.has(net[si])) groups.set(net[si], { use: [], gen: [], plants: [], bats: [], hq: null, space: null });
    const gp = groups.get(net[si]);
    if (m.type === 'hq') gp.hq = m;
    else if (m.type === 'space') { if (powered()) gp.space = m; }
    else if (crafts(m)) gp.use.push(m);
    else if (m.type === 'solar') gp.gen.push([m, peakKw(sl) * sun]);
    else if (m.type === 'wind') gp.gen.push([m, peakKw(sl) * wind]);
    else if (m.type === 'geo') gp.gen.push([m, peakKw(sl)]);
    else if (m.type === 'plant') gp.plants.push(m);
    else gp.bats.push(m);
  });
  const sum = a => a.reduce((x, y) => x + y, 0);
  for (const gp of groups.values()) {
    const want = gp.use.map(m => m.crafting ? DRAW_KW[m.type] * LVL[m.level] : 0), D = sum(want);
    const R = sum(gp.gen.map(g => g[1]));
    const pcap = gp.plants.map(m => (m.energy || 0) > 0 || (m.inb.coal || 0) > 0 ? PLANT_KW * LVL[m.level] : 0), P = sum(pcap);
    const bout = gp.bats.map(m => Math.min(BAT_KW * LVL[m.level], (m.store || 0) / dt)), B = sum(bout);
    const bin = gp.bats.map(m => Math.min(BAT_KW * LVL[m.level], Math.max(0, batCap(m) - (m.store || 0)) / dt)), Bin = sum(bin);
    let need = D;
    const fromR = Math.min(R, need); need -= fromR;
    const fromP = Math.min(P, need); need -= fromP;
    const fromB = Math.min(B, need); need -= fromB;
    const frac = D > 0 ? (D - need) / D : 1;
    // the special project comes after the machines and before the batteries charge, and may drain them
    const up = gp.space ? projUp(R - fromR + P - fromP + B - fromB, dt) : 0, upR = Math.min(up, R - fromR), upP = Math.min(up - upR, P - fromP), upB = up - upR - upP;
    if (gp.space) { gp.space.kw = -up; add('u:beam', up); }
    const charge = upB > 0 ? 0 : Math.min(Bin, R - fromR - upR + P - fromP - upP), chargeR = Math.min(charge, R - fromR - upR), chargeP = charge - chargeR;
    gp.use.forEach((m, k) => { m.pf = frac; m.kw = -want[k] * frac; add('u:' + m.type, want[k] * frac); });
    // a connected depot takes the sun, wind and geothermal left over after that; coal is never burned for it
    const exp = gp.hq ? R - fromR - upR - chargeR : 0;
    if (gp.hq) { gp.hq.kw = -exp; S.exported = (S.exported || 0) + exp * dt; add('u:hq', exp); }
    const rUsed = R ? (fromR + upR + chargeR + exp) / R : 0;
    for (const [m, kw] of gp.gen) { m.kw = kw * rUsed; m.cap = kw; m.state = m.kw > 0.5 ? 'working' : 'idle'; m.bad = 0; add('g:' + m.type, m.kw); }
    const pOut = fromP + upP + chargeP;
    gp.plants.forEach((m, k) => {
      m.kw = P ? pOut * pcap[k] / P : 0; m.energy = (m.energy || 0) - m.kw * dt;
      while (m.energy < 0 && (m.inb.coal || 0) > 0) { m.inb.coal--; m.energy += COAL_KJ; }
      if (m.energy < 0) m.energy = 0;
      m.state = !pcap[k] ? 'starved' : m.kw > 0.5 ? 'working' : 'idle'; m.miss = 'coal';
      m.bad = m.state === 'starved' && (D > 0 || gp.space) ? (m.bad || 0) + dt : 0;
      add('g:plant', m.kw);
    });
    gp.bats.forEach((m, k) => {
      const out = B ? (fromB + upB) * bout[k] / B : 0, inn = Bin ? charge * bin[k] / Bin : 0;
      m.store = Math.max(0, Math.min(batCap(m), (m.store || 0) + (inn - out) * dt)); m.kw = out - inn;
      m.state = out > 0.5 ? 'working' : inn > 0.5 ? 'charging' : 'idle'; m.bad = 0;
      add('g:battery', out); add('u:battery', inn);
    });
  }
  for (const sl of S.slots) { const m = sl.m; if (m && (crafts(m) || isGen(m) || takesSpare(m))) m.kwA = (m.kwA || 0) + ((m.kw || 0) - (m.kwA || 0)) * Math.min(1, dt / 30); }
  pst.acc += dt;
  if (pst.acc >= BUCKET) { pst.acc -= BUCKET; pst.hist.push(pst.cur); if (pst.hist.length > KEEP) pst.hist.shift(); pst.cur = {}; }
}
// A factory from before coal gets a large coal mine, on an empty plot if there is one, otherwise on
// a new plot opened just after the depot. It starts at level 3, since a grown factory burns a lot.
function powerMigrate() {
  projMigrate();
  if (S.pw) return;
  S.pw = 1;
  if (S.slots.some(sl => sl.terrain === 'coal')) return;
  let si = S.slots.findIndex(sl => !sl.m && !sl.terrain);
  if (si < 0) {
    const hq = Math.max(0, S.slots.findIndex(sl => sl.m && sl.m.type === 'hq'));
    si = hq + 1; S.slots.splice(si, 0, { terrain: null, amount: 0, prospects: 0, m: null, w: !!S.slots[hq].w });
    for (const b of lanes()) b.splice(si * K, 0, ...Array(K).fill(null));
    if (S.pos >= (si - 0.5) * SPACING) S.pos += SPACING;
  }
  const sl = S.slots[si]; sl.terrain = 'coal'; sl.amount = 500; sl.m = mk('mine'); sl.m.level = 3;
  flash(`Coal has arrived. Smelters, steel mills and assemblers now burn coal, or run on power once connected to a wire. A large coal mine was built for you on plot ${si + 1}.`);
}
function wireNote(si) {
  const N = S.slots.length, to = [];
  if (S.slots[mod(si - 1, N)].w) to.push(mod(si - 1, N) + 1);
  if (S.slots[si].w) to.push((si + 1) % N + 1);
  if (!to.length) return '';
  const room = q => q.load > RUN_MAX ? `<span class="bad">${q.load - RUN_MAX} too many</span>` : q.load === RUN_MAX ? '<span class="warn">no room</span>' : `room for ${RUN_MAX - q.load} more`;
  const at = runsAt(si);
  return ` Wired to plot${to.length > 1 ? 's' : ''} ${to.join(' and ')}.` + (bridges(si) ? ` Machines: ${at.map(q => `${room(q)} toward plot ${q.to + 1}`).join(', ')}.`
    : ` Machines on this stretch: ${at[0].load} of ${RUN_MAX}, ${room(at[0])}.`);
}
// L: lay or lift the wire to the next plot in the direction you are walking. C: connect or disconnect.
function wireAhead() {
  const si = sel(), N = S.slots.length, a = S.dir > 0 ? si : mod(si - 1, N), b = S.dir > 0 ? (si + 1) % N : a;
  const sl = S.slots[a];
  if (sl.w) { sl.w = false; flash(`Wire to plot ${b + 1} removed.`); }
  else if (wireLock(a)) { flash(wireLock(a) + '.'); return; }
  else if (S.credits < WIRE_COST) { flash(`A wire costs $${WIRE_COST}. You have $${S.credits}.`); return; }
  else { S.credits -= WIRE_COST; sl.w = true; flash(`Wire laid to plot ${b + 1}.`); }
  save();
}
function connectHere() {
  const m = S.slots[sel()].m;
  if (!crafts(m) && !isGen(m) && !takesSpare(m)) { flash(m ? `A ${TYPE[m.type]} uses no power.` : 'Nothing here to connect.'); return; }
  if (needsPower(m) && m.on) { flash(`${cap(pl(m.recipe))} can only be made on power, so this ${TYPE[m.type]} stays on the wire.`); return; }
  if (crafts(m) && connectLock(sel())) { flash(connectLock(sel()) + '.'); return; }
  m.on = !m.on;
  flash(takesSpare(m) ? (m.on ? `Connected. The ${TYPE[m.type]} ${m.type === 'space' ? 'can take power from its wire when the project needs it' : 'takes spare sun, wind and geothermal power from its wire'}.` : `Disconnected. The ${TYPE[m.type]} takes no more power.`) : crafts(m) ? (m.on ? `Connected. This ${TYPE[m.type]} now runs on power, not coal.` : `Disconnected. This ${TYPE[m.type]} burns coal again.`)
    : m.on ? `Connected. This ${TYPE[m.type]} feeds the wire.` : `Disconnected. This ${TYPE[m.type]} no longer feeds the wire.`);
  save();
}
// Walking pays for the height you climb, so it depends on the treadmill's incline: $1 for every
// 20 cm, which at a 2% incline is $1 per 10 m walked. On the flat, walking itself pays nothing
// and money comes only from orders and markets.
const CLIMB_PAY = 5, MAX_INCLINE = 15;
const walkPay = () => S.mph * 0.44704 * 60 * (S.incline || 0) / 100 * CLIMB_PAY;     // $ per minute of walking
const ui = { bld: null, sub: null, lastSel: -1, paused: true, fast: false, fastAsk: 0, msg: '', msgT: 0, session: 0, armed: 0, couriers: [], wonT: null };
const loopLen = () => S.slots.length * SPACING;
const sel = () => mod(Math.round(S.pos / SPACING), S.slots.length);
const outOf = sl => sl.m.type === 'mine' ? sl.terrain : sl.m.recipe;
let SIM = false;            // true while lookAhead() is running the belt ahead on a copy
let SIM_MKT = null;         // ...with markets selling in it too (a warehouse's look-ahead): { l, c, i }, the
                            // lane, cell and step of the one item being asked about, the only one they sell
function flash(t) { if (SIM) return; ui.msg = Date.now() - ui.msgT < 2500 && ui.msg ? ui.msg + ' ' + t : t; ui.msgT = Date.now(); }
// Warehouses and markets are earned, in that order. A warehouse opens the first time a smelter
// or assembler is held up because the belt already carries its limit of what it makes; a market
// opens once warehouses are open and the depot has scrapped MARKET_SCRAP items in all to keep
// the belt from jamming (S.scrapped; S.scrapBy splits it by item for the chart). A factory saved
// before this rule keeps whatever it had already built.
const MARKET_SCRAP = 30;
function unl() {
  if (!S.unl) S.unl = { store: S.slots.some(sl => sl.m && passive(sl.m)), market: S.slots.some(sl => sl.m && sl.m.type === 'market') };
  return S.unl;
}
function unlocks() {
  const u = unl();
  if (!u.store && S.limHit) { u.store = true; flash('The belt is carrying its limit. Warehouses are unlocked: build one on an empty plot to store the surplus.'); }
  if (u.store && !u.market && (S.scrapped || 0) >= MARKET_SCRAP) { u.market = true; flash(`The depot has scrapped ${MARKET_SCRAP} items. Markets are unlocked: build one on an empty plot to sell surplus items.`); }
}

/* ---------- the special project ----------
   What it builds is a surprise. Until a player sees it, nothing on a page may say: not the rules, the tech
   tree, the achievement, the building's picture or its menu. A stage is named only once it is reached.
   The end of the game: a radar dish in the middle of the loop, built by one building, the special
   project area (type 'space'), in six stages. Three take items off the belt at its plot and pay nothing; the fourth
   counts laps walked. The fifth takes circuits and power: each circuit is COMP_STEP seconds of building up, and over
   all of them capacity climbs from COMP_F0 to COMP_F1 FLOPS and the power it needs from COMP_KW0 to COMP_KW1, both by
   the same share every second. Short of circuits it waits and uses nothing. The last sends WORLD_B bytes, starting at 1 KB/s and speeding up by the same share every
   second (UP_TIME seconds in all), and the power it needs climbs the same way from UP_KW0 to UP_KW1. Both
   take what the machines leave of the sun, wind, geothermal, coal plants and batteries on its wire; with less than they need they
   stall, doing nothing and using nothing, and look again every UP_RETRY seconds. Sent, that is one world,
   and the last stage begins again. S.proj: { stage, got: item -> how many this stage, laps, up: seconds of
   compressing, or of sending in this world, so far, worlds, hold: paused, wait: seconds until it looks again, have: kW it found,
   v: 2 since there were six stages }.
   It outlasts the building, so an area can be demolished and built again elsewhere for nothing. */
const COURIER = 4, PROJ_UNLOCK = 10;   // open from order 11
const WORLD_B = 2.1e21, UP_B0 = 1000, UP_TIME = 1200, UP_KW0 = 10, UP_KW1 = 5000, UP_RETRY = 10;
const UP_K = (() => { let k = 0.03; for (let i = 0; i < 60; i++) k = Math.log(WORLD_B * k / UP_B0 + 1) / UP_TIME; return k; })();   // the growth a second that sends it all in UP_TIME
const COMP_F0 = 1e3, COMP_F1 = 1e12, COMP_N = 80, COMP_STEP = 6, COMP_TIME = COMP_N * COMP_STEP, COMP_KW0 = 10, COMP_KW1 = 1000;
const spaceAt = () => S.slots.findIndex(sl => sl.m && sl.m.type === 'space');
const projInit = () => S.proj || (S.proj = { stage: 0, got: {}, laps: 0, up: 0, worlds: 0, hold: false, v: 2 });
const STAGES = [
  { name: 'Excavation', need: { drill: 10 } },
  { name: 'Construction', need: { steel: 40, brick: 80 } },
  { name: 'Assembly', need: { motor: 80 } },
  { name: 'Neural scanning', need: {}, laps: 2 },
  { name: 'Compression', need: { circuit: COMP_N } },
  { name: 'Connectome uplink', need: {} },
];
const BEAM = STAGES.length - 1, COMP = BEAM - 1, SCAN = COMP - 1;
// A project from when there were five stages: assembly took circuits (now motors, at the same share done), and the uplink was the fifth.
function projMigrate() {
  const p = S.proj; if (!p || p.v) return;
  p.v = 2;
  if (p.stage === 2) p.got = { motor: Math.floor((p.got.circuit || 0) * STAGES[2].need.motor / 80) };
  else if (p.stage === 4) p.stage = BEAM;
}
const projOn = st => !!S.proj && S.proj.stage === st && !S.proj.hold && spaceAt() >= 0, beaming = () => projOn(BEAM), scanning = () => projOn(SCAN), compressing = () => projOn(COMP), powered = () => beaming() || compressing();
const projLeft = X => { const p = S.proj; return !p || p.hold || spaceAt() < 0 ? 0 : Math.max(0, (STAGES[p.stage].need[X] || 0) - (p.got[X] || 0)); };
const lapsNow = () => Math.min(STAGES[SCAN].laps, Math.abs(S.proj.laps || 0)), worldsDone = () => S.proj && S.proj.worlds || 0;
const upSent = () => UP_B0 / UP_K * (Math.exp(UP_K * (S.proj.up || 0)) - 1), upRate = () => UP_B0 * Math.exp(UP_K * (S.proj.up || 0));
const upNeed = (t = S.proj.up || 0) => UP_KW0 * Math.pow(UP_KW1 / UP_KW0, Math.min(1, t / UP_TIME));
const compPart = () => Math.min(1, (S.proj.up || 0) / COMP_TIME), compFlops = () => COMP_F0 * Math.pow(COMP_F1 / COMP_F0, compPart());
const compNeed = (t = S.proj.up || 0) => COMP_KW0 * Math.pow(COMP_KW1 / COMP_KW0, Math.min(1, t / COMP_TIME));
const compDry = () => (S.proj.up || 0) >= (S.proj.got.circuit || 0) * COMP_STEP - 1e-6;      // every circuit it has is used up
const projKw = () => S.proj.stage === COMP ? compNeed() : upNeed();     // what the present stage needs just now
const metric = (v, unit) => { let u = 0; while (v >= 999.5 && u < 7) { v /= 1000; u++; } return `${v < 9.95 && u ? v.toFixed(1) : Math.round(v)} ${['', 'K', 'M', 'G', 'T', 'P', 'E', 'Z'][u]}${unit}`; };
const bytes = v => metric(v, 'B'), flops = v => metric(v, 'FLOPS');
const watts = kw => kw < 999.5 ? `${Math.round(kw)} kW` : `${(kw / 1000).toFixed(1)} MW`;
// How far along the present stage is, 0 to 1.
function projPart() {
  const p = S.proj; if (p.stage === BEAM) return 1;
  if (p.stage === SCAN) return lapsNow() / STAGES[SCAN].laps;
  if (p.stage === COMP) return compPart();
  const need = STAGES[p.stage].need, sum = o => Object.keys(need).reduce((a, k) => a + (o[k] || 0), 0);
  return sum(p.got) / sum(need);
}
function projCount() {
  const p = S.proj;
  if (p.stage === BEAM) return `${bytes(upSent())} of ${bytes(WORLD_B)}${p.worlds ? `, world ${p.worlds + 1}` : ''}`;
  if (p.stage === SCAN) return `${Math.floor(lapsNow() * 10) / 10} of ${STAGES[SCAN].laps} laps`;
  return (p.stage === COMP ? `${flops(compFlops())} of ${flops(COMP_F1)}, ` : '') + Object.entries(STAGES[p.stage].need).map(([k, n]) => `${p.got[k] || 0} of ${n} ${pl(k)}`).join(', ');
}
function projNext() {
  const p = S.proj; p.stage++; p.got = {}; p.laps = 0; p.up = 0; p.wait = 0;
  flash(`Special project: ${STAGES[p.stage - 1].name.toLowerCase()} is done. Stage ${p.stage + 1}, ${STAGES[p.stage].name.toLowerCase()}, ${p.stage === BEAM ? 'takes power, and more of it all the time: connect the special project area to a wire'
    : p.stage === COMP ? 'takes circuits and power, and more power all the time: connect the special project area to a wire'
    : p.stage === SCAN ? `needs you to walk ${STAGES[SCAN].laps} laps of the loop` : 'takes ' + Object.keys(STAGES[p.stage].need).map(pl).join(' and ')}.`);
}
function projTake(X) {
  const p = S.proj; p.got[X] = (p.got[X] || 0) + 1;
  if (!SIM) { ui.couriers.push({ item: X, t: S.t }); if (ui.couriers.length > 40) ui.couriers.shift(); }
  if (p.stage !== COMP && !Object.keys(STAGES[p.stage].need).some(k => projLeft(k) > 0)) projNext();
}
// Laps count ground covered one way round: turning back undoes some.
function projLap(part) { S.proj.laps = (S.proj.laps || 0) + part; if (lapsNow() >= STAGES[SCAN].laps) projNext(); }
// One step of compression or the uplink with `have` kW to be had. Returns the kW it takes.
function projUp(have, dt) {
  const p = S.proj, comp = p.stage === COMP, need = (comp ? compNeed : upNeed)((p.up || 0) + dt); p.have = have; p.wait = Math.max(0, (p.wait || 0) - dt);
  if (p.wait > 0 || (comp && compDry())) return 0;
  if (have < need - 1e-6) { p.wait = UP_RETRY; return 0; }
  p.up = (p.up || 0) + dt;
  if (comp) { p.up = Math.min(p.up, (p.got.circuit || 0) * COMP_STEP); if (p.up >= COMP_TIME - 1e-6) projNext(); return need; }
  if (p.up >= UP_TIME - 1e-6) {
    p.up = 0; p.worlds = (p.worlds || 0) + 1; ui.wonT = S.t;
    flash(p.worlds === 1 ? 'The connectome is through: 2.1 zettabytes, one whole world. The next one starts again at 1 KB/s.' : `World ${p.worlds} is through. The next one starts again at 1 KB/s.`);
  }
  return need;
}
const stalled = () => powered() && (S.proj.wait || 0) > 0;

/* ---------- achievements ----------
   Earned by a signed-in player and kept with the account (player.ach: id -> when, in ms), so they
   outlast any one factory; signed out, none are earned. Each has a target and a count so far, in
   the same unit. An imported factory counts only from the import: S.base holds its totals at that
   point, and S.had the one-off things it already met, which it can no longer earn. */
let player = null;   // { id, name, provider, ach, elsewhere } while signed in; elsewhere is metres walked in their other games
const since = k => (S[k] || 0) - ((S.base && S.base[k]) || 0), ordersSince = () => S.order.idx - ((S.base && S.base.orders) || 0);
const endless = () => Math.max(0, S.order.idx - ORDERS.length) - Math.max(0, ((S.base && S.base.orders) || 0) - ORDERS.length);
const mj = kj => { const v = (kj || 0) / 1000; return v < 10 ? (Math.floor(v * 10) / 10).toFixed(1) : String(Math.floor(v)); };
const miles = () => since('walked') / 1609.344, allMiles = () => miles() + ((player && player.elsewhere) || 0) / 1609.344;
const cycles = () => Math.floor(endless() / ENDLESS.length);
const onPower = () => S.slots.filter(sl => crafts(sl.m) && sl.m.on).length;
const money = v => '$' + Math.floor(v).toLocaleString('en-US');
const ACH = [
  { id: 'order1', name: 'Open for business', what: 'Fill the first order', need: 1, have: ordersSince },
  { id: 'catalog', name: 'Full catalogue', what: 'Fill one order for every product', need: ORDERS.length, have: ordersSince },
  { id: 'cycle1', name: 'Repeat business', what: 'Complete a cycle of the repeating orders', need: ENDLESS.length, have: endless },
  { id: 'cycle3', name: 'Standing order', what: 'Complete 3 cycles of the repeating orders', need: 3, have: cycles },
  { id: 'sell1', name: 'Market stall', what: 'Sell $500 of goods at markets', need: 500, have: () => since('soldFor'), fmt: money },
  { id: 'sell2', name: 'Wholesaler', what: 'Sell $5,000 of goods at markets', need: 5000, have: () => since('soldFor'), fmt: money },
  { id: 'sell3', name: 'Tycoon', what: 'Sell $25,000 of goods at markets', need: 25000, have: () => since('soldFor'), fmt: money },
  { id: 'cash', name: 'Cash cow', what: 'Have $25,000 in cash', need: 25000, have: () => S.credits, fmt: money },
  { id: 'invest', name: 'Wolf of Belt Street', what: 'Hold $100,000 of shares', need: 100000, have: () => invested(), fmt: money },
  { id: 'power10', name: 'On the grid', what: 'Run 10 machines on power at once', need: 10, have: onPower },
  { id: 'export1', name: 'Lights on', what: 'Send 10 MJ of spare power to the depot', need: 10000, have: () => since('exported'), fmt: v => mj(v) + ' MJ' },
  { id: 'export2', name: 'Power company', what: 'Send 100 MJ of spare power to the depot', need: 100000, have: () => since('exported'), fmt: v => mj(v) + ' MJ' },
  { id: 'ring', name: 'One big circuit', what: 'Wire the whole loop, with 10 machines on power', need: () => S.slots.length, have: () => { const dead = deadWires(), n = S.slots.filter((sl, i) => sl.w && !dead.has(i)).length; return onPower() < 10 ? Math.min(n, S.slots.length - 1) : n; }, fmt: v => `${v} wires` },
  { id: 'loop', name: 'The long way round', what: `Extend the loop to ${MAXSLOTS} plots`, need: MAXSLOTS, have: () => S.slots.length },
  { id: 'lane3', name: 'Three lanes', what: 'Build the third belt lane', need: 3, have: () => lanes().length },
  { id: 'walk5', name: 'Five miler', what: 'Walk 5 miles in this factory', need: 5, have: miles, fmt: v => v.toFixed(1) + ' mi' },
  { id: 'walk26', name: 'Marathon', what: 'Walk 26.2 miles across all your games', need: 26.2, have: allMiles, fmt: v => v.toFixed(1) + ' mi' },
  { id: 'space', name: 'Special project (1 world)', what: 'See the special project through', need: 1, have: worldsDone, fmt: v => v + (v === 1 ? ' world' : ' worlds') },
];
const achNeed = a => typeof a.need === 'function' ? a.need() : a.need;
const achCount = () => player ? ACH.filter(a => player.ach[a.id] != null).length : 0;
const achMet = a => a.have() >= achNeed(a), achLost = a => !!(S.had && S.had.includes(a.id));
// Market income in a factory from before it was counted: worked out from what its markets have sold.
function soldInit() { if (S.soldFor == null) S.soldFor = S.slots.reduce((n, sl) => n + (sl.m && sl.m.type === 'market' ? (sl.m.sold || 0) * price(sl.m.recipe) : 0), 0); }
// Looked at once a second while walking.
function achCheck() {
  soldInit();
  if (!player || S.sped) return;
  const got = ACH.filter(a => player.ach[a.id] == null && !achLost(a) && achMet(a));
  for (const a of got) player.ach[a.id] = Date.now();
  if (got.length === 1) flash(`Achievement: ${got[0].name}. ${got[0].what}.`);
  else if (got.length) flash(`Achievements: ${got.map(a => a.name).join(', ')}.`);
}
// F runs the game at 4x, which ends achievements in this factory for good (S.sped, saved with it and
// kept by its copies). So the first press only says so, and a second while that is showing does it.
const FAST_ASK = 6000;
function fastKey() {
  if (!S.sped) {
    if (Date.now() - ui.fastAsk >= FAST_ASK) {
      ui.fastAsk = Date.now();
      tell('F runs the game at 4 times speed. Distance does not count while it is on, and using it turns off achievements in this game for good. Press F again to go ahead.');
      return;
    }
    S.sped = true; ui.fastAsk = 0; save();
    tell('Running at 4 times speed. Distance does not count meanwhile, and achievements are now off in this game. Press F for normal speed.');
  }
  ui.fast = !ui.fast;
}
// Make S, a factory from elsewhere, count for achievements only from here on.
function achRebase() {
  delete S.ach; delete S.base; delete S.had; soldInit();
  S.had = ACH.filter(a => ['cash', 'invest', 'power10', 'ring', 'loop', 'lane3', 'space'].includes(a.id) && achMet(a)).map(a => a.id);
  S.base = { orders: S.order.idx, soldFor: S.soldFor, exported: S.exported || 0, walked: S.walked };
}

/* ---------- stock exchange ----------
   One building (type 'exchange', one per factory) where spare money buys shares. Each level lists more
   stocks: STOCK_N of them, tamest first. Prices take a random step every STOCK_STEP seconds of walking,
   wherever you are, so pacing up and down beside the building changes nothing. The steps depend only on
   the seed and how many there have been, so reloading a save does not roll them again. Each stock has
   its own swing and a small upward drift. S.stk holds it all: n steps taken, px prices, own shares held,
   paid what they cost, won what past sales made (missing until the first), lots the purchases
   behind the shares held, as [step, shares, price], was the prices over the last minute. Shares outlive the building. */
const STOCKS = [   // [ticker, company, opening price, drift and swing per minute]
  ['BELT', 'Beltway Freight', 100, 0.002, 0.02], ['BRIK', 'Brickworks United', 40, 0.002, 0.025], ['PIPE', 'Piper Plumbing', 65, 0.0025, 0.03],
  ['VOLT', 'Volt and Sons', 80, 0.003, 0.04], ['GEAR', 'Gearhart Motors', 120, 0.003, 0.045], ['GUST', 'Windfall Power', 30, 0.0035, 0.05],
  ['SHOE', 'Treadwell Shoes', 50, 0.004, 0.07], ['ROBO', 'Robot Butlers', 150, 0.005, 0.08], ['FIZZ', 'Fizz Cola', 20, 0.005, 0.09], ['LUCK', 'Lucky Drilling', 10, 0.006, 0.11]];
const STOCK_N = [0, 3, 6, 10], STOCK_STEP = 5, STOCK_WAS = 60 / STOCK_STEP, STOCK_BUY = [1000, 10000], STOCK_DICE = 1e6;
const exchAt = () => S.slots.findIndex(sl => sl.m && sl.m.type === 'exchange');
function stockInit() {
  if (!S.stk) S.stk = { n: 0, acc: 0, px: STOCKS.map(q => q[2]), own: STOCKS.map(() => 0), paid: STOCKS.map(() => 0), was: [] };
  return S.stk;
}
function stockTick(dt) {
  const k = S.stk; if (!k) return;
  for (k.acc += dt; k.acc >= STOCK_STEP; k.acc -= STOCK_STEP) {
    k.was.push([...k.px]); if (k.was.length > STOCK_WAS) k.was.shift();
    stockStep(k.px, k.n++);
  }
}
// Moves the prices px on by step number n.
function stockStep(px, n) {
  const roll = dice(S.seed || 0, STOCK_DICE + n), f = STOCK_STEP / 60;
  STOCKS.forEach(([, , , drift, swing], i) => {
    const z = Math.sqrt(-2 * Math.log(1 - roll())) * Math.cos(2 * Math.PI * roll());
    px[i] = Math.max(1, Math.min(1e6, px[i] * Math.exp((drift - swing * swing / 2) * f + swing * Math.sqrt(f) * z)));
  });
}
// Every price each stock has had, from step 0 to now. Worked out again from the seed, so no save holds it.
let past = { of: null };
function stockHist() {
  const k = S.stk;
  if (past.of !== k || past.n > k.n) past = { of: k, n: 0, px: STOCKS.map(q => q[2]), all: STOCKS.map(q => [q[2]]) };
  while (past.n < k.n) { stockStep(past.px, past.n++); past.px.forEach((v, i) => past.all[i].push(v)); }
  return past.all;
}
// Notes a purchase. Ones in the same step are one, and past LOTS the oldest two become one.
const LOTS = 40;
function stockLot(i, n) {
  const k = S.stk; if (!k.lots) k.lots = STOCKS.map(() => []);
  const a = k.lots[i], join = (p, q) => [p[0], p[1] + q[1], (p[1] * p[2] + q[1] * q[2]) / (p[1] + q[1])], lot = [k.n, n, k.px[i]], last = a[a.length - 1];
  if (last && last[0] === k.n) a[a.length - 1] = join(last, lot); else a.push(lot);
  if (a.length > LOTS) a.splice(0, 2, join(a[0], a[1]));
}
// The stocks the exchange trades at its level, which are the ones on show.
const stockList = () => { const at = exchAt(); if (at < 0) return []; stockInit(); return STOCKS.map((_, i) => i).slice(0, STOCK_N[S.slots[at].m.level]); };
const stockWorth = i => S.stk ? Math.floor(S.stk.own[i] * S.stk.px[i]) : 0, invested = () => STOCKS.reduce((n, _, i) => n + stockWorth(i), 0);
const stockUp = i => { const k = S.stk; return k.was.length ? k.px[i] / k.was[0][i] - 1 : 0; };      // over the last minute
const stockPx = v => '$' + (v < 100 ? v.toFixed(2) : Math.round(v).toLocaleString('en-US')), signed = f => `${f < 0 ? 'down' : 'up'} ${Math.abs(100 * f).toFixed(1)}%`;
function stockSell(i, n) {
  const k = S.stk, got = Math.floor(n * k.px[i]);
  const cost = n >= k.own[i] ? k.paid[i] : k.paid[i] * n / k.own[i];
  if (!k.won) k.won = STOCKS.map(() => 0);
  k.won[i] += got - cost; k.paid[i] -= cost;
  if (k.lots) k.lots[i] = n >= k.own[i] ? [] : k.lots[i].map(([at, c, v]) => [at, c * (1 - n / k.own[i]), v]);      // a part sale takes the same share of every purchase
  k.own[i] -= n; S.credits += got;
}
const stockHeld = i => { const k = S.stk; return k.own[i] ? `You hold ${k.own[i].toLocaleString('en-US')}, worth ${money(stockWorth(i))}, ${signed(k.paid[i] ? stockWorth(i) / k.paid[i] - 1 : 0)} on what you paid` : 'You hold none'; };
function stockMenu(i) {
  const k = stockInit(), own = k.own[i], half = Math.ceil(own / 2), stay = o => (o.stay = true, o);
  return { title: `${STOCKS[i][0]}, ${STOCKS[i][1]}: ${stockPx(k.px[i])}`, opts: [
    ...STOCK_BUY.map(usd => { const n = Math.max(1, Math.floor(usd / k.px[i])), cost = Math.ceil(n * k.px[i]);
      return stay(opt(`Buy ${n.toLocaleString('en-US')} share${n === 1 ? '' : 's'} <small>About ${money(usd)} worth</small>`, cost, () => { k.own[i] += n; k.paid[i] += cost; stockLot(i, n); })); }),
    stay(opt(`Sell half${own ? ` <small>${half.toLocaleString('en-US')} for ${money(half * k.px[i])}</small>` : ''}`, 0, () => stockSell(i, half), own ? null : 'You hold none')),
    stay(opt(`Sell all${own ? ` <small>${own.toLocaleString('en-US')} for ${money(own * k.px[i])}</small>` : ''}`, 0, () => stockSell(i, own), own ? null : 'You hold none'))] };
}

/* ---------- simulation ---------- */
function deliver() {
  const o = S.order;
  o.have++; S.credits += ITEMS[o.item].value;
  if (o.have >= o.need) {
    S.credits += o.reward;
    flash(`Order ${o.idx + 1} filled: ${o.need} ${pl(o.item)}. Bonus $${o.reward}.`);
    S.order = orderAt(o.idx + 1);
    if (S.order.idx === PROJ_UNLOCK) flash('The Special Project Area is unlocked. Build it on an empty plot, under More, and see what comes of it. The stock exchange is open too.');
  }
}
const BUCKET = 30, KEEP = 40, QMIN = -2, QMAX = 4, JAM_SHOWN = 60;   // a jam stays on the fix list for 60 s of walking after the last scrapped item
// The belt limit: how many of one item the belt carries before machines stop adding it. All the
// open items together get 80% of the belt (10% each while there are 8 or fewer), plus half as
// much again per step it is raised (a quarter less per step it is lowered), so the limit per item
// drops as more items open. The limit is a safeguard, not an upgrade: the depot raises or lowers it
// a step at a time from the default (S.qlvl, QMIN to QMAX, 0 is the default)
// or turns it off (S.qoff) for free, as often as you like. Off, machines add until the belt jams.
// The belt can have a second lane (bought at the depot, S.belt2), running beside the first in
// the same direction. Each machine works with both lanes at its plot, and the limits and the
// jam point count the cells of both, so two lanes carry twice as much: a new lane raises the limit
// at the same step, and lowering it below the default is how to keep the belt emptier.
// A third lane (S.belt3) is a much dearer second purchase, open once the second lane is built.
const LANE2_COST = 500, LANE3_COST = 5000;
const lanes = () => S.belt3 ? [S.belt, S.belt2, S.belt3] : S.belt2 ? [S.belt, S.belt2] : [S.belt];
const beltCells = () => S.belt.length * lanes().length;
function quotaNow(lvl, cells = beltCells()) {
  if (lvl == null && S.qoff) return Infinity;
  const n = Math.max(8, Object.keys(ITEMS).filter(i => S.order.idx >= unlockOf(i)).length);
  return Math.max(n > 8 ? 3 : 5, Math.floor(cells * qmult(lvl == null ? S.qlvl || 0 : lvl) / n));
}
const qmult = l => l >= 0 ? 0.8 + 0.4 * l : 0.8 + 0.2 * l;   // 0.4, 0.6, then the default 0.8, 1.2 ... 2.4
const qstep = (l = S.qlvl || 0) => l === 0 ? 'the default' : `${Math.abs(l)} step${Math.abs(l) > 1 ? 's' : ''} ${l > 0 ? 'above' : 'below'} the default`;
function laneNote(cells) {
  const a = quotaNow(), b = S.qoff ? a : quotaNow(null, cells);
  return S.qoff ? '' : ` The belt limit goes up with it, from ${a} to ${b} of each item; lower it at the depot if you want the belt emptier.`;
}
function stats() { if (!S.stats) S.stats = { acc: 0, made: {}, used: {}, hist: [] }; return S.stats; }
function tally(kind, it) { const st = stats(); st[kind][it] = (st[kind][it] || 0) + 1; }
function beltStep() {
  const L = lanes(), C = S.belt.length, cells = C * L.length;
  for (const b of L) b.unshift(b.pop());
  const cnt = {}; let full = 0;
  for (const b of L) for (const it of b) if (it) { cnt[it] = (cnt[it] || 0) + 1; full++; }
  const quota = quotaNow();
  for (let si = 0; si < S.slots.length; si++) {
    const sl = S.slots[si], m = sl.m; if (!m) continue;
    const c = si * K;
    if (m.type === 'hq') {
      for (const b of L) {
        const it = b[c];
        if (it && it === S.order.item) { b[c] = null; full--; cnt[it]--; tally('used', it); deliver(); }
        else if (it && full >= cells * 0.9 && !SIM) {
          b[c] = null; full--; cnt[it]--; tally('used', it); if (!S.scrapped) flash('The belt is jammed. The depot is scrapping the overflow.');
          S.scrapped = (S.scrapped || 0) + 1; if (!S.scrapBy) S.scrapBy = {}; S.scrapBy[it] = (S.scrapBy[it] || 0) + 1;
          S.scrapRun = S.scrapT != null && S.t - S.scrapT < JAM_SHOWN ? S.scrapRun + 1 : 1; S.scrapT = S.t;   // feeds the "Next fixes" list
        }
      }
      continue;
    }
    if (m.type === 'space') {
      for (const b of L) { const it = b[c]; if (it && projLeft(it) > 0) { b[c] = null; full--; cnt[it]--; tally('used', it); m.prog = 1; projTake(it); } }
      continue;
    }
    if (passive(m) || m.type === 'exchange') continue;
    for (const b of L) {
      const it = b[c];
      if (it && (m.inb[it] || 0) < inCap(m, it)) { m.inb[it] = (m.inb[it] || 0) + 1; b[c] = null; cnt[it]--; full--; tally('used', it); }
    }
    for (const b of L) {
      if (m.outb <= 0) break;
      if (b[c]) continue;
      const out = outOf(sl);
      if ((cnt[out] || 0) < quota) { tally('made', out); b[c] = out; cnt[out] = (cnt[out] || 0) + 1; full++; m.outb--; }
      else { if (!SIM && m.type !== 'mine') S.limHit = true; break; }
    }
  }
  if (SIM && !SIM_MKT) return;
  const mine = (l, c) => l === SIM_MKT.l && c === (SIM_MKT.c + SIM_MKT.i) % C;   // is this the item being asked about
  // Warehouses and markets act last, on the belt as every machine has left it this step.
  // In a warehouse's look-ahead only markets act, and only on the item being asked about.
  for (let si = 0; si < S.slots.length; si++) {
    const m = S.slots[si].m; if (!m || !passive(m) || (SIM && m.type !== 'market')) continue;
    const c = si * K, X = m.recipe;
    if (m.type === 'market') {
      for (let l = 0; l < L.length; l++) {
        if (L[l][c] === X && m.prog >= 1 && (SIM ? mine(l, c) : !wouldUse(c, X, l))) { L[l][c] = null; m.prog = 0; m.sold = (m.sold || 0) + 1; S.credits += price(X); if (!SIM) S.soldFor = (S.soldFor || 0) + price(X); tally('used', X); }
      }
      continue;
    }
    let held = false;
    for (let l = 0; l < L.length; l++) {
      if (L[l][c] !== X) continue;
      held = true;
      if (m.stock < storeCap(m) && !wouldUse(c, X, l, true)) { L[l][c] = null; m.stock++; tally('used', X); }
    }
    const gap = L.find(b => !b[c]);
    if (!held && gap && m.stock > 0 && wouldStarve(c, X)) { gap[c] = X; m.stock--; tally('made', X); }
  }
}
// Warehouse and market decisions come from running a copy of the factory ahead for one lap of
// the belt, with warehouses and markets standing still (except that a warehouse asking runs the
// markets too, so it leaves items a market would sell).
//   wouldUse:   is the item X now in belt cell c (of lane l) taken by a machine or the depot before it
//               comes all the way back round? If not, a warehouse takes it in, or a market
//               sells it.
//   wouldStarve: with nothing released, does a machine downstream sit waiting for X at some
//               moment an item released now could already have reached it? (The depot counts
//               as always waiting for the order's item.) If so, the warehouse releases one.
const wantsX = (m, X) => inCap(m, X) > 0;
function lookAhead(c, X, eachStep, track = null) {
  const real = S, C = real.belt.length;
  S = { slots: JSON.parse(JSON.stringify(real.slots)), belt: real.belt.slice(), belt2: real.belt2 && real.belt2.slice(), belt3: real.belt3 && real.belt3.slice(), order: { ...real.order }, proj: real.proj && { ...real.proj, got: { ...real.proj.got } }, qlvl: real.qlvl, credits: 0, scrapped: 1,
    stats: { acc: 0, made: {}, used: {}, hist: [] } };
  SIM = true; SIM_MKT = track;
  try {
    for (let i = 1; i < C; i++) {
      if (track) track.i = i;
      for (const sl of S.slots) tickMachine(sl, BELT_DT);
      beltStep();
      if (eachStep(i, C)) return true;
    }
  } finally { S = real; SIM = false; SIM_MKT = null; }
  return false;
}
// With markets set (a warehouse asking), a market that would sell the item counts as using it, so
// a warehouse lets surplus go on to be sold and stores only what the markets cannot keep up with.
function wouldUse(c, X, l = 0, markets = false) {
  const mkt = markets && S.slots.some(sl => sl.m && sl.m.type === 'market' && sl.m.recipe === X);
  if (!mkt && S.order.item !== X && !projLeft(X) && !S.slots.some(sl => wantsX(sl.m, X))) return false;
  return lookAhead(c, X, (i, C) => lanes()[l][(c + i) % C] !== X, mkt ? { l, c, i: 0 } : null);
}
function wouldStarve(c, X) {
  if (S.order.item === X || projLeft(X)) return true;
  const eat = []; S.slots.forEach((sl, si) => { if (wantsX(sl.m, X)) eat.push([si, mod(si * K - c, S.belt.length)]); });
  if (!eat.length) return false;
  return lookAhead(c, X, i => eat.some(([si, d]) => {
    const m = S.slots[si].m;
    return i >= d && m.state === 'starved' && (m.inb[X] || 0) < needOf(m, X);
  }));
}
function tickMachine(sl, dt) {
  const m = sl.m; if (!m || m.type === 'hq') return;
  if (m.type === 'store') { m.state = m.stock >= storeCap(m) ? 'full' : 'idle'; return; }
  if (m.type === 'market') { m.prog = Math.min(1, m.prog + dt * LVL[m.level] / MARKET_TIME); m.state = m.prog < 1 ? 'working' : 'idle'; return; }
  if (m.type === 'space') { projInit(); m.prog = Math.max(0, m.prog - dt / COURIER); m.state = m.prog > 0 || scanning() || (powered() && m.on && m.kw < -0.5) ? 'working' : 'idle'; return; }
  if (m.type === 'exchange') { m.state = 'working'; return; }
  if (isGen(m)) return;                 // power buildings are run by gridStep
  const sp = LVL[m.level];
  if (m.type === 'mine') {
    if (sl.amount <= 0) m.state = 'depleted';
    else if (m.outb >= OUTCAP) m.state = 'full';
    else { m.state = 'working'; m.prog += dt * sp / MINE_TIME; if (m.prog >= 1) { m.prog = 0; m.outb++; sl.amount--; } }
  } else {
    const r = RECIPES[m.recipe];
    if (!m.crafting && needsPower(m) && !m.on) m.state = 'nopower';
    else if (!m.crafting) {
      const miss = Object.keys(r.in).filter(i => (m.inb[i] || 0) < r.in[i]);
      if (burnsCoal(m) && !((m.fuel || 0) > 0) && !((m.inb.coal || 0) >= (r.in.coal || 0) + 1) && !miss.includes('coal')) miss.push('coal');
      if (m.outb + r.n > OUTCAP) m.state = 'full';
      else if (miss.length) { m.state = 'starved'; m.miss = miss.map(i => ITEMS[i].name).join(' and '); }
      else {
        for (const i in r.in) m.inb[i] -= r.in[i];
        if (burnsCoal(m)) { if (!((m.fuel || 0) > 0)) { m.inb.coal--; m.fuel = (m.fuel || 0) + COAL_CRAFTS[m.type]; } m.fuel--; }
        m.crafting = true; m.prog = 0;
      }
    }
    if (m.crafting) {
      const pf = m.on ? m.pf || 0 : needsPower(m) ? 0 : 1;
      m.state = pf > 0 ? 'working' : 'nopower'; m.prog += dt * sp / r.time * pf;
      if (m.prog >= 1) { m.prog = 0; m.crafting = false; m.outb += r.n; }
    }
  }
  m.bad = m.state === 'starved' || m.state === 'nopower' ? m.bad + dt : 0;
}
// Walking against the belt is like walking up a down escalator: you cover AGAINST_BELT of the
// ground you would walking with it. Miles walked and incline pay count your real walking either way.
const AGAINST_BELT = 0.75, pace = dir => S.mph * 0.44704 * (dir > 0 ? 1 : AGAINST_BELT);   // m/s round the loop
function advance(dt) {
  const d = S.mph * 0.44704 * dt;
  S.pos = mod(S.pos + S.dir * pace(S.dir) * dt, loopLen());
  if (scanning()) projLap(S.dir * pace(S.dir) * dt / loopLen());
  if (!ui.fast) { S.walked += d; ui.session += d; }   // at 4 times speed it is not distance anybody walked
  S.t += dt;
  S.payAcc = (S.payAcc || 0) + d * (S.incline || 0) / 100 * CLIMB_PAY;
  while (S.payAcc >= 1) { S.payAcc -= 1; S.credits++; }
  gridStep(dt); stockTick(dt);
  if (Math.floor(S.t) !== Math.floor(S.t - dt)) achCheck();
  for (const sl of S.slots) tickMachine(sl, dt);
  S.beltT += dt;
  const st = stats(); st.acc += dt;
  if (st.acc >= BUCKET) { st.acc -= BUCKET; st.hist.push({ made: st.made, used: st.used }); if (st.hist.length > KEEP) st.hist.shift(); st.made = {}; st.used = {}; }
  while (S.beltT >= BELT_DT) { S.beltT -= BELT_DT; beltStep(); }
  unlocks();
}

/* ---------- advice ---------- */
function produces(item) {
  return S.slots.some(sl => sl.m && (sl.m.type === 'mine' ? sl.terrain === item && sl.amount > 0 : !passive(sl.m) && sl.m.recipe === item));
}
function advise() {
  const seen = new Set();
  const walk = item => {
    if (seen.has(item)) return null; seen.add(item);
    if (!produces(item)) return item;
    const r = RECIPES[item]; if (!r) return null;
    for (const i in r.in) { const x = walk(i); if (x) return x; }
    return null;
  };
  const miss = walk(S.order.item);
  if (!miss) return null;
  if (!RECIPES[miss]) return `Nothing is mining ${ITEMS[miss].name}. Build a mine on a ${ITEMS[miss].name} deposit${miss === 'stone' ? ', or dig for stone on an empty plot' : ''}.`;
  return `Nothing makes ${pl(miss)}. Build ${{ smelter: 'a smelter', assembler: 'an assembler', mill: 'a steel mill' }[RECIPES[miss].by]} for them on an empty plot.`;
}
function todos() {
  const L = loopLen(), out = [];
  S.slots.forEach((sl, si) => {
    const m = sl.m; if (!m) return;
    let text = null, sev = 0;
    if (m.type === 'mine' && sl.amount <= 0) { text = 'Mine ran dry. Prospect deeper or demolish it.'; sev = 2; }
    else if (m.type === 'mine' && sl.amount <= 15) { text = `Deposit nearly empty, ${sl.amount} left.`; sev = 1; }
    else if (m.type === 'plant' && m.state === 'starved' && m.bad >= 20) { text = 'Power plant is out of coal.'; sev = 2; }
    else if (m.state === 'nopower' && m.bad >= 10) { text = `${cap(TYPE[m.type])} for ${pl(m.recipe)} has no power. Put a power plant or battery on its wire${needsPower(m) ? `; ${pl(m.recipe)} can only be made on power` : ', or disconnect it to burn coal'}.`; sev = 2; }
    else if (crafts(m) && m.state === 'starved' && m.bad >= 30) { text = `${cap(TYPE[m.type])} for ${pl(m.recipe)} is starved of ${m.miss}.`; sev = 2; }
    if (!text) return;
    const fwd = mod((si * SPACING - S.pos) * S.dir, L), back = L - fwd;
    out.push({ si, text, sev, fwd, back });
  });
  for (const r of wireRuns().runs) if (runLoad(r) > RUN_MAX) {
    const si = r[0], fwd = mod((si * SPACING - S.pos) * S.dir, L), back = L - fwd;
    out.push({ si, sev: 2, fwd, back,
      text: `The wire from here has ${runLoad(r)} machines on one stretch and carries no power: the most is ${RUN_MAX}. Put a power building between them, or disconnect one.` });
  }
  if (stalled()) {
    const si = spaceAt(), fwd = mod((si * SPACING - S.pos) * S.dir, L);
    out.push({ si, sev: 2, fwd, back: L - fwd, text: `The special project has stalled. It needs ${watts(projKw())} and its wire has ${watts(S.proj.have || 0)} to spare.` });
  }
  if (S.scrapT != null && S.t - S.scrapT < JAM_SHOWN) {
    const cnt = {}; for (const b of lanes()) for (const it of b) if (it) cnt[it] = (cnt[it] || 0) + 1;
    const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0], si = Math.max(0, S.slots.findIndex(sl => sl.m && sl.m.type === 'hq'));
    const fwd = mod((si * SPACING - S.pos) * S.dir, L), back = L - fwd, n = S.scrapRun;
    out.push({ si, sev: 2, fwd, back,
      text: `Belt is jammed. The depot has scrapped ${n} item${n === 1 ? '' : 's'}${top ? `; the belt is mostly ${pl(top)}` : ''}. Store or sell the surplus.` });
  }
  // seconds to reach each one walking on, or turned round (slower against the belt)
  for (const t of out) { t.tf = t.fwd / pace(S.dir); t.tb = t.back / pace(-S.dir); t.d = Math.min(t.tf, t.tb); }
  return out.sort((a, b) => a.d - b.d);
}

/* ---------- choices at the plot you are passing ---------- */
const lockNote = r => S.order.idx >= RECIPES[r].unlock ? null : `Unlocks at order ${RECIPES[r].unlock + 1}`;
const opt = (label, cost, run, lock) => ({ label, cost: cost || 0, run, lock: lock || null });
function setRecipe(m, r) { m.recipe = r; if (needsPower(m)) m.on = true; m.inb = {}; m.outb = 0; m.prog = 0; m.crafting = false; m.bad = 0; m.stock = 0; }
// Four new plots, each opened as a gap where the loop is most built up: between the two
// neighbours that are farthest from any open plot (ties go to the spot nearest that quarter of
// the loop). Buildings keep their order; each gap gets K empty belt cells, and the walker is
// carried along so they stay beside the same plot.
function extend() {
  const k = S.ext++, fold = cv ? geom().k : 0, deposits = extDeposits(k, S.seed);
  for (let j = 0; j < 4; j++) {
    const N = S.slots.length, open = []; S.slots.forEach((sl, p) => { if (!sl.m) open.push(p); });
    let best = N - 1, bestScore = -1;
    for (let i = 0; i < N; i++) {              // the gap would open between plot i and plot i + 1
      let near = N; for (const p of open) near = Math.min(near, mod(i - p, N) + 1, mod(p - i - 1, N) + 1);
      const score = near * 1000 - Math.abs(i + 0.5 - (j + 0.5) * N / 4);
      if (score > bestScore) { bestScore = score; best = i; }
    }
    const plot = { terrain: null, amount: 0, prospects: 0, m: null, w: !!S.slots[best].w };   // a wire across the gap carries on through it
    const d = deposits[j]; if (d && (d[0] !== 'stone' || S.order.idx >= unlockOf('stone'))) [plot.terrain, plot.amount] = d;
    S.slots.splice(best + 1, 0, plot);
    for (const b of lanes()) b.splice((best + 1) * K, 0, ...Array(K).fill(null));
    if (S.pos >= (best + 0.5) * SPACING) S.pos += SPACING;
  }
  const now = cv ? geom().k : 0;
  flash(now > fold ? 'Loop extended. The track folds into a tighter curve.' : now < fold ? 'Loop extended. The track opens out into one plain loop to make room.' : 'Loop extended. Four new plots, opened as gaps between buildings.');
}
// Would the wires through plot si make one run that is too long without a power building there?
function overRun(si) {
  const m = S.slots[si].m; S.slots[si].m = null;
  const { run, runs } = wireRuns(), a = S.slots[si].w ? si : mod(si - 1, S.slots.length);
  const over = S.slots[a].w && runLoad(runs[run[a]]) > RUN_MAX;
  S.slots[si].m = m; return over;
}
function menu() {
  const si = sel(), sl = S.slots[si], m = sl.m;
  if (ui.sub === 'demo' && m && m.type !== 'hq') {
    const space = m.type === 'space', refund = space ? 0 : Math.round(COST[m.type] / 2);
    return { title: `Demolish this ${TYPE[m.type]}?`, opts: [
      opt(`Yes, demolish it <small>${space ? 'No refund, but the project keeps its progress and building it again is free' : `Refund $${refund}`}${isGen(m) && overRun(si) ? `. The wires either side join into a stretch with over ${RUN_MAX} machines, which carries no power` : ''}${m.type === 'exchange' && invested() ? '. You keep your shares, but cannot trade them until you build another that lists them' : ''}</small>`, 0, () => { S.credits += refund; sl.m = null; }),
      opt('No, keep it', 0, () => {}) ] };
  }
  if (ui.sub === 'asm' && (!m || m.type === 'assembler')) {
    return { title: m ? 'Change what this assembler makes' : 'Build an assembler that makes', opts:
      paged(Object.keys(RECIPES).filter(r => RECIPES[r].by === 'assembler').map(r => opt(cap(pl(r)), m ? 0 : COST.assembler,
        () => { if (m) setRecipe(m, r); else { sl.m = mk('assembler', r); if (needsPower(sl.m)) sl.m.on = true; } },
        lockNote(r) || (m && m.recipe === r ? 'Making these now' : null) || (RECIPES[r].power && connectLock(si) ? 'Needs power, and this stretch of wire is full' : null)))) };
  }
  if (ui.sub === 'smelt' && (!m || m.type === 'smelter')) {
    return { title: m ? 'Change what this smelter makes' : 'Build a smelter that makes', opts:
      Object.keys(RECIPES).filter(r => RECIPES[r].by === 'smelter').map(r => opt(cap(pl(r)), m ? 0 : COST.smelter,
        () => { if (m) setRecipe(m, r); else sl.m = mk('smelter', r); },
        lockNote(r) || (m && m.recipe === r ? 'Making these now' : null))) };
  }
  if (ui.sub === 'more' && !m) {
    return { title: `Plot ${si + 1}: ${sl.terrain ? 'over the deposit' : 'empty'}, more to build`, opts: paged([
      { label: `Warehouse&hellip; <small>$${COST.store}, pick an item to store</small>`, cost: 0, sub: 'store', lock: unl().store ? null : 'Unlocks when a smelter or assembler is held up by the belt limit' },
      { label: `Market&hellip; <small>$${COST.market}, pick an item to sell</small>`, cost: 0, sub: 'market', lock: unl().market ? null : `Unlocks ${unl().store ? '' : 'after warehouses, '}when the depot has scrapped ${MARKET_SCRAP} items (${S.scrapped || 0} so far)` },
      ...(S.order.idx < PROJ_UNLOCK || spaceAt() >= 0 ? [] : [opt(`Special Project Area <small>${S.proj ? 'Carries on with the project' : 'For something big'}</small>`, S.proj ? 0 : COST.space, () => { sl.m = mk('space'); projInit(); })]),
      ...(exchAt() >= 0 ? [] : [opt('Stock exchange <small>Buy and sell shares</small>', COST.exchange, () => { sl.m = mk('exchange'); stockInit(); }, S.order.idx >= PROJ_UNLOCK ? null : `Unlocks at order ${PROJ_UNLOCK + 1}`)]),
      opt(`Dig for stone <small>Makes this plot a deposit of ${DIG_STONE} stone</small>`, DIG_COST, () => { sl.terrain = 'stone'; sl.amount = DIG_STONE; }, sl.terrain ? 'This plot already has a deposit' : S.order.idx >= unlockOf('stone') ? null : `Unlocks at order ${unlockOf('stone') + 1}`),
      { label: 'Power&hellip; <small>Power plant, battery, solar, wind, wires</small>', cost: 0, sub: 'power' } ]) };
  }
  if ((ui.sub === 'store' || ui.sub === 'market') && (!m || m.type === ui.sub)) {
    const kind = ui.sub, sells = kind === 'market';
    const all = Object.keys(ITEMS).filter(i => S.order.idx >= unlockOf(i) && (!sells || price(i) > 0));
    const opts = paged(all.map(i => opt(cap(pl(i)) + (sells ? ` <small>Sells for $${price(i)} each</small>` : ''), m ? 0 : COST[kind],
      () => { if (m) setRecipe(m, i); else sl.m = mk(kind, i); }, m && m.recipe === i ? (sells ? 'Selling these now' : 'Storing these now') : null)));
    return { title: sells ? (m ? 'Change what this market sells' : 'Build a market that sells')
      : m ? `Change what this warehouse stores${m.stock ? ', which empties it' : ''}` : 'Build a warehouse that stores', opts };
  }
  if (ui.sub === 'qlim' && m && m.type === 'hq') {
    const q = S.qlvl || 0, stay = o => (o.stay = true, o);
    return { title: S.qoff ? 'Belt limit: off' : `Belt limit: ${quotaNow()} of each item, ${qstep()}`, opts: [
      stay(opt(q < QMAX ? `Raise it <small>to ${quotaNow(q + 1)} of each item: more on the belt, closer to jamming</small>` : 'Raise it', 0, () => { S.qlvl = q + 1; },
        S.qoff ? 'The limit is off' : q >= QMAX ? 'At its highest' : null)),
      stay(opt(q > QMIN ? `Lower it <small>to ${quotaNow(q - 1)} of each item: less on the belt, further from jamming</small>` : 'Lower it', 0, () => { S.qlvl = q - 1; },
        S.qoff ? 'The limit is off' : q <= QMIN ? 'At its lowest' : null)),
      stay(S.qoff ? opt(`Turn the limit on <small>Machines stop adding at ${quotaNow(q)} of each item</small>`, 0, () => { S.qoff = false; })
        : opt('Turn the limit off <small>Machines add until the belt jams and the depot scraps the overflow</small>', 0, () => { S.qoff = true; })) ] };
  }
  if (m && m.type === 'exchange' && ui.sub === 'stock' && stockList().includes(ui.stock)) return stockMenu(ui.stock);
  if (m && m.type === 'exchange' && ui.sub === 'stocks') return { title: `Trade shares: ${money(S.credits)} in cash`, opts: paged(stockList().map(i => {
    const o = opt(`${STOCKS[i][0]} ${stockPx(stockInit().px[i])} <small>${STOCKS[i][1]}, ${signed(stockUp(i))} in a minute. ${stockHeld(i)}</small>`, 0, () => { ui.sub = 'stock'; ui.stock = i; }); o.stay = true; return o; })) };
  if (ui.sub === 'power') return { title: `Plot ${si + 1}: power and wires`, opts: powerOpts(si) };
  const pw = { label: `Power&hellip; <small>${crafts(m) ? (m.on ? 'Runs on the wire' : 'Burns coal') : isGen(m) ? (m.on ? 'Feeds the wire' : 'Not connected') : m && m.type === 'space' ? (m.on ? 'On the wire' : 'Not on a wire') : takesSpare(m) ? (m.on ? 'Takes spare power' : 'Can take spare power') : 'Wires'}</small>`, cost: 0, sub: 'power' };
  if (!m) {
    // A deposit can take any building, not just a mine. Building over it leaves the deposit in
    // the ground, untouched: demolish the building and the plot is a deposit again.
    if (sl.terrain && ui.sub !== 'cover') return { title: `Plot ${si + 1}: ${ITEMS[sl.terrain].name} deposit`, opts: [
      opt(`Build a mine <small>Digs ${sl.amount} ${ITEMS[sl.terrain].name}</small>`, COST.mine, () => { sl.m = mk('mine'); }),
      { label: 'Build something else&hellip; <small>Over the deposit, which stays in the ground</small>', cost: 0, sub: 'cover' },
      { label: 'Power&hellip; <small>Power plant, battery, solar, wind, wires</small>', cost: 0, sub: 'power' },
      ...(depthOf(sl) ? [opt(`Geothermal generator <small>${GEO_KW * depthOf(sl)} kW, day and night. Prospected deeper: ${depthOf(sl)}</small>`, COST.geo, () => { sl.m = mk('geo'); })] : []) ] };
    return { title: sl.terrain ? `Plot ${si + 1}: build over the ${ITEMS[sl.terrain].name} deposit` : `Plot ${si + 1}: empty`, opts: [
      { label: `Smelter&hellip; <small>$${COST.smelter}, pick a product</small>`, cost: 0, sub: 'smelt' },
      { label: `Assembler&hellip; <small>$${COST.assembler}, pick a product</small>`, cost: 0, sub: 'asm', lock: lockNote('gear') },
      opt('Steel mill <small>Turns 2 iron plates into a steel bar</small>', COST.mill, () => { sl.m = mk('mill', 'steel'); }, lockNote('steel')),
      { label: `More&hellip; <small>Warehouse, market, ${S.order.idx >= PROJ_UNLOCK && spaceAt() < 0 ? 'special project, ' : ''}${S.order.idx >= PROJ_UNLOCK && exchAt() < 0 ? 'stock exchange, ' : ''}dig for stone, power</small>`, cost: 0, sub: 'more' } ] };
  }
  if (m.type === 'space') {
    const pj = projInit();
    return { title: `Plot ${si + 1}: special project area`, opts: [
      opt(`${pj.hold ? 'Resume' : 'Pause'} the project <small>Stage ${pj.stage + 1}, ${STAGES[pj.stage].name.toLowerCase()}: ${projCount()}</small>`, 0, () => { pj.hold = !pj.hold; }),
      { label: 'Demolish&hellip;', cost: 0, sub: 'demo' }, pw] };
  }
  if (m.type === 'hq') return { title: `Plot ${si + 1}: depot`, opts: [
    opt('Extend the loop by 4 plots <small>Opens 4 gaps between buildings</small>', 150 + 100 * S.ext, extend, S.slots.length >= MAXSLOTS ? 'The loop is at full size' : null),
    { label: `Belt limit&hellip; <small>${S.qoff ? 'Off: machines add until the belt jams' : `${quotaNow()} of each item, ${qstep()}`}</small>`, cost: 0, sub: 'qlim' },
    S.belt3 ? opt('Third lane', 0, () => {}, 'Built. The belt has three lanes')
      : S.belt2 ? opt(`Add a third lane <small>Half as much room again: ${quotaNow(S.qlvl || 0)} to ${quotaNow(S.qlvl || 0, 3 * S.belt.length)} of each item, and half as much again before it jams</small>`, LANE3_COST,
        () => { const note = laneNote(3 * S.belt.length); S.belt3 = Array(S.belt.length).fill(null); flash('Third lane added. The belt now carries three times what one lane does.' + note); })
      : opt(`Add a second lane <small>Twice the room on the belt: ${quotaNow(S.qlvl || 0)} to ${quotaNow(S.qlvl || 0, 2 * S.belt.length)} of each item, and twice as much before it jams</small>`, LANE2_COST,
        () => { const note = laneNote(2 * S.belt.length); S.belt2 = Array(S.belt.length).fill(null); flash('Second lane added. The belt now carries twice as much.' + note); }), pw ] };
  const up = m.level < 3
    ? opt(`Upgrade to level ${m.level + 1}${m.type === 'store' ? ` <small>Holds ${storeCap(m) + STORE_PER_LEVEL}</small>` : m.type === 'market' ? ' <small>Sells faster</small>' : m.type === 'exchange' ? ` <small>Lists ${STOCK_N[m.level + 1]} stocks</small>`
      : m.type === 'battery' ? ` <small>Holds ${BAT_KJ * (m.level + 1)} kJ</small>` : isGen(m) ? ` <small>Up to ${Math.round({ plant: PLANT_KW, solar: SOLAR_KW, wind: WIND_KW }[m.type] * LVL[m.level + 1])} kW</small>`
      : crafts(m) ? ` <small>Faster${m.on ? `, ${Math.round(DRAW_KW[m.type] * LVL[m.level + 1])} kW` : ''}</small>` : ''}`, Math.round(COST[m.type] * UPMULT[m.level + 1]), () => { m.level++; })
    : opt('Upgrade', 0, () => {}, 'Already at top level');
  const demo = { label: 'Demolish&hellip;', cost: 0, sub: 'demo' };
  if (m.type === 'geo') return { title: `Plot ${si + 1}: geothermal generator, ${depthOf(sl)} deep`, opts: [demo, pw] };      // only a deeper deposit gets more out of it
  const title = `Plot ${si + 1}: ${TYPE[m.type]}, level ${m.level}`;
  if (m.type === 'mine') return { title, opts: [up,
    opt(`Prospect deeper <small>${PROSPECT} more ${ITEMS[sl.terrain].name}</small>`, prospectCost(sl.prospects), () => { sl.amount += PROSPECT; sl.prospects++; }), demo, pw] };
  if (m.type === 'smelter') return { title, opts: [up, { label: 'Change product&hellip;', cost: 0, sub: 'smelt' }, demo, pw] };
  if (m.type === 'exchange') return { title, opts: [{ label: `Trade shares&hellip; <small>${stockList().length} stocks</small>`, cost: 0, sub: 'stocks' }, up, demo, pw] };
  if (m.type === 'mill' || isGen(m)) return { title, opts: [up, demo, pw] };
  if (passive(m)) return { title, opts: [up, { label: 'Change item&hellip;', cost: 0, sub: m.type }, demo, pw] };
  return { title, opts: [up, { label: 'Change product&hellip;', cost: 0, sub: 'asm' }, demo, pw] };
}
// The Power... page of a plot: connect the building here, and the wires to either neighbour. On an
// empty plot it also builds the power buildings.
function powerOpts(si) {
  const N = S.slots.length, sl = S.slots[si], m = sl.m;
  const wire = (a, b) => S.slots[a].w ? opt(`Remove the wire to plot ${b + 1}`, 0, () => { S.slots[a].w = false; })
    : opt(`Lay a wire to plot ${b + 1} <small>${b === (si + 1) % N ? 'The next plot round the loop' : 'The plot before this one'}</small>`, WIRE_COST, () => { S.slots[a].w = true; }, wireLock(a));
  const wires = [wire(si, (si + 1) % N), wire(mod(si - 1, N), mod(si - 1, N))];
  if (!m) return paged([
    opt(`Coal power plant <small>Burns coal for up to ${PLANT_KW} kW</small>`, COST.plant, () => { sl.m = mk('plant'); }, powerLock('plant')),
    opt(`Battery <small>Stores ${BAT_KJ} kJ</small>`, COST.battery, () => { sl.m = mk('battery'); }, powerLock('battery')),
    opt(`Solar panel <small>Up to ${SOLAR_KW} kW in daylight</small>`, COST.solar, () => { sl.m = mk('solar'); }, powerLock('solar')),
    opt(`Windmill <small>Up to ${WIND_KW} kW, with the wind</small>`, COST.wind, () => { sl.m = mk('wind'); }, powerLock('wind')),
    ...wires]);
  const conn = needsPower(m) ? opt('Disconnect from the wire', 0, () => {}, `${cap(pl(m.recipe))} can only be made on power`)
    : crafts(m) ? opt(m.on ? 'Disconnect from the wire <small>Burns coal instead</small>' : `Connect to the wire <small>Runs on power instead of coal: ${Math.round(DRAW_KW[m.type] * LVL[m.level])} kW while working</small>`, 0, () => { m.on = !m.on; }, connectLock(si))
    : isGen(m) ? opt(m.on ? 'Disconnect from the wire' : 'Connect to the wire <small>Feeds the wire</small>', 0, () => { m.on = !m.on; })
    : takesSpare(m) ? opt(m.on ? 'Disconnect from the wire' : 'Connect to the wire <small>' + (m.type === 'space' ? 'For when the project needs power' : 'Takes the sun, wind and geothermal power nothing else needs') + '</small>', 0, () => { m.on = !m.on; })
    : opt('Connect to the wire', 0, () => {}, m ? `A ${TYPE[m.type]} uses no power` : 'Nothing here to connect');
  return [conn, ...wires];
}
// Four keys, so a longer list shows three at a time with "More" on key 4.
function paged(opts) {
  if (opts.length <= 4) return opts;
  const pages = Math.ceil(opts.length / 3), pg = (ui.pg || 0) % pages, out = opts.slice(pg * 3, pg * 3 + 3);
  const more = opt(`More&hellip; <small>Page ${pg + 1} of ${pages}</small>`, 0, () => { ui.pg = pg + 1; }); more.stay = true; out[3] = more;
  return out;
}
function choose(i) {
  const o = menu().opts[i];
  if (!o || o.lock) return;
  if (o.sub) { ui.sub = o.sub; ui.pg = 0; return; }
  if (S.credits < o.cost) { flash(`That costs $${o.cost}. You have $${S.credits}. Keep walking.`); return; }
  S.credits -= o.cost; o.run(); if (!o.stay) ui.sub = null; save();
}
function statusLine() { const si = sel(); return statusOf(si) + coverNote(si) + wireNote(si); }
function coverNote(si) { const sl = S.slots[si]; return sl.m && sl.terrain && sl.m.type !== 'mine' ? ` Built over ${sl.amount} ${ITEMS[sl.terrain].name}; demolish it to mine there.` : ''; }
function statusOf(si) {
  const sl = S.slots[si], m = sl.m, kw = v => Math.round(v || 0);
  if (!m) return sl.terrain ? `${sl.amount} ${ITEMS[sl.terrain].name} in the ground.` : 'Nothing built here.';
  const off = m.on ? '' : ' <span class="warn">Not connected to a wire.</span>';
  if (m.type === 'plant') return `Burns coal for power, up to ${kw(PLANT_KW * LVL[m.level])} kW. Making ${kw(m.kw)} kW now, ${m.inb.coal || 0} coal on hand.${m.state === 'starved' && m.on ? ' <span class="warn">Out of coal.</span>' : ''}` + off;
  if (m.type === 'solar') return `Up to ${kw(SOLAR_KW * LVL[m.level])} kW in full sun; the sun is at ${Math.round(sunNow(S.t) * 100)}% now. Making ${kw(m.kw)} kW.` + off;
  if (m.type === 'wind') return `Up to ${kw(WIND_KW * LVL[m.level])} kW in a strong wind; the wind is at ${Math.round(windNow(S.t) * 100)}% now. Making ${kw(m.kw)} kW.` + off;
  if (m.type === 'geo') return `Up to ${kw(peakKw(sl))} kW day and night, from a deposit prospected deeper ${depthOf(sl)} time${depthOf(sl) === 1 ? '' : 's'}. Making ${kw(m.kw)} kW.` + off;
  if (m.type === 'battery') return `Holds ${kw(m.store)} of ${batCap(m)} kJ (${Math.round(100 * (m.store || 0) / batCap(m))}%). ${m.kw > 0.5 ? `Giving ${kw(m.kw)} kW.` : m.kw < -0.5 ? `Charging at ${kw(-m.kw)} kW.` : 'Idle.'}` + off;
  if (m.type === 'hq') return `Order ${S.order.idx + 1}: ${S.order.have} of ${S.order.need} ${pl(S.order.item)} delivered. Bonus $${S.order.reward}.${m.on ? ` Taking ${kw(-m.kw)} kW of spare power, ${mj(S.exported)} MJ so far.` : ''}`;
  if (m.type === 'space') return projNote();
  if (m.type === 'exchange') return `Lists ${STOCK_N[m.level]} stocks. Prices move as you walk. ${invested() ? `Your shares are worth ${money(invested())}; they cost ${money(S.stk.paid.reduce((a, b) => a + b, 0))}.${S.stk.own.some((n, i) => n && i >= STOCK_N[m.level]) ? ' Some are in stocks it does not list until you upgrade it.' : ''}` : 'You hold no shares.'}`;
  if (m.type === 'store') return `Holds ${m.stock} of ${storeCap(m)} ${pl(m.recipe)}. Takes one off the belt when nothing would use it before it came back round, and puts one back when a machine would otherwise run short.`;
  if (m.type === 'market') return `Sells ${pl(m.recipe)} for $${price(m.recipe)} each, but only ones nothing would use before they came back round. One sale every ${+(MARKET_TIME / LVL[m.level]).toFixed(1)} s at most. Sold ${m.sold || 0} so far.`;
  const what = m.type === 'mine' ? `${cap(ITEMS[sl.terrain].name)}, ${sl.amount} left in the ground. ` : `Makes ${pl(m.recipe)}. `;
  const fuel = !crafts(m) ? '' : needsPower(m) ? ` Only on power: ${kw(DRAW_KW[m.type] * LVL[m.level])} kW while working.` : m.on ? ` On the wire, ${kw(DRAW_KW[m.type] * LVL[m.level])} kW while working.`
    : ` Burns coal: ${COAL_CRAFTS[m.type] === 1 ? 'one for each' : `one for every ${COAL_CRAFTS[m.type]}`} it makes.`;
  return what + stateHtml(m) + fuel;
}
// What compression or the uplink is doing: working, or held up for want of power or circuits.
const upNote = () => stalled() ? `<span class="bad">Stalled: it needs ${watts(projKw())} and there is ${watts(S.proj.have || 0)} to spare.</span>`
  : S.proj.stage === COMP ? (compDry() ? '<span class="warn">Waiting for circuits.</span>' : `Taking ${watts(compNeed())}.`) : `Sending ${bytes(upRate())}/s, which takes ${watts(upNeed())}.`;
function projNote() {
  const p = projInit(), m = S.slots[spaceAt()].m;
  return `Stage ${p.stage + 1}, ${STAGES[p.stage].name.toLowerCase()}: ${projCount()}.${p.hold ? ' <span class="warn">Paused.</span>'
    : p.stage < COMP ? '' : m.on ? ` ${upNote()}` : ' <span class="warn">Not connected to a wire.</span>'}`;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function stateHtml(m) {
  return m.state === 'working' ? '<span class="ok">Running.</span>'
    : m.state === 'starved' ? `<span class="${m.bad >= 30 ? 'bad' : 'warn'}">Waiting for ${esc(m.miss)}.</span>`
    : m.state === 'depleted' ? '<span class="bad">Ran dry.</span>'
    : m.state === 'nopower' ? '<span class="bad">No power on its wire.</span>'
    : m.state === 'full' ? '<span class="warn">Output is full. The belt already carries the limit.</span>' : '';
}

/* ---------- buildings list: B opens it; buildings are grouped by type and product, Up and Down
   step through them one at a time in that order, and the map marks the one chosen. The list
   stays open over any view (charts, tech tree, walking view); only the map shows the mark. ---------- */
const BLD_ROWS = 6, BLD_ORDER = ['hq', 'space', 'mine', 'smelter', 'assembler', 'mill', 'store', 'market', 'exchange', 'plant', 'solar', 'wind', 'geo', 'battery'];
const BLD_VERB = { mine: 'digging', smelter: 'making', assembler: 'making', mill: 'making', store: 'storing', market: 'selling' };
// One group per type and product, in a fixed order; each holds its plots in loop order.
function bldGroups() {
  const by = {}, items = Object.keys(ITEMS);
  S.slots.forEach((sl, si) => {
    if (!sl.m) return;
    const item = takesSpare(sl.m) || isGen(sl.m) ? null : outOf(sl), key = sl.m.type + '/' + item;
    (by[key] = by[key] || { type: sl.m.type, item, plots: [] }).plots.push(si);
  });
  return Object.values(by).sort((a, b) => BLD_ORDER.indexOf(a.type) - BLD_ORDER.indexOf(b.type) || items.indexOf(a.item) - items.indexOf(b.item));
}
const bldList = () => bldGroups().flatMap(g => g.plots);
function bldToggle() {
  if (ui.bld != null) { ui.bld = null; return; }
  ui.bld = bldList()[0];
}
function bldStep(d) {
  const list = bldList(), i = list.indexOf(ui.bld);
  ui.bld = list[mod((i < 0 ? 0 : i) + d, list.length)];
}
function bldState(m) {
  if (m.type === 'store') return `holds ${m.stock} of ${storeCap(m)}`;
  if (m.type === 'space') return `stage ${projInit().stage + 1}, ${projCount()}${S.proj.hold ? ', paused' : ''}`;
  if (isGen(m) && !m.on) return '<span class="warn">not connected</span>';
  if (m.type === 'battery') return `${Math.round(100 * (m.store || 0) / batCap(m))}% full`;
  if (m.type === 'plant' && m.state === 'starved') return `<span class="${m.bad >= 20 ? 'bad' : 'warn'}">out of coal</span>`;
  if (isGen(m)) return `${Math.round(m.kw || 0)} kW`;
  if (m.type === 'exchange') return `${money(invested())} in shares`;
  if (m.type === 'market') return `sold ${m.sold || 0}`;
  return m.state === 'working' ? '<span class="ok">running</span>'
    : m.state === 'starved' ? `<span class="${m.bad >= 30 ? 'bad' : 'warn'}">waiting for ${esc(m.miss)}</span>`
    : m.state === 'depleted' ? '<span class="bad">ran dry</span>'
    : m.state === 'nopower' ? '<span class="bad">no power</span>'
    : m.state === 'full' ? '<span class="warn">output full</span>' : 'idle';
}
// One row per group: what it is, then just the status of each building in it.
function bldRow(g) {
  if (g.type === 'hq') return `<b>Depot.</b> ${g.plots[0] === ui.bld ? '<mark>' : ''}Order ${S.order.idx + 1}: ${S.order.have} of ${S.order.need} ${pl(S.order.item)}${g.plots[0] === ui.bld ? '</mark>' : ''}`;
  const n = g.plots.length;
  return (g.item ? `<b>${n} ${plural(g.type, n)} ${BLD_VERB[g.type]} ${pl(g.item)}.</b> ` : `<b>${n} ${plural(g.type, n)}.</b> `)
    + g.plots.map(si => si === ui.bld ? `<mark>${bldState(S.slots[si].m)}</mark>` : bldState(S.slots[si].m)).join(' &middot; ');
}

/* ---------- saving ---------- */
function save() {
  if (player && !cloud.game) return;
  try {
    localStorage.setItem(player ? GAME_KEY + cloud.game : SAVE_KEY,
      JSON.stringify(player ? { id: player.id, at: cloud.at, synced: JSON.stringify(cloudDoc()) === cloud.sent, S, ach: player.ach } : S));
  } catch (e) {}
}
function load() { try { const d = JSON.parse(localStorage.getItem(SAVE_KEY)); return goodS(d) ? d : null; } catch (e) { return null; } }

/* ---------- drawing ---------- */
let cv, ctx, css = {};
// The loop is drawn as a Moore curve, the closed cousin of the Hilbert curve. It folds one
// level deeper (4x4 grid to 8x8) once the buildings no longer fit on the open one; see geom().
const mooreCache = {};
function moore(k) {
  if (mooreCache[k]) return mooreCache[k];
  let t = 'LFL+F+LFL';
  for (let i = 0; i < k; i++) t = t.replace(/[LR]/g, ch => ch === 'L' ? '-RF+LFL+FR-' : '+LF-RFR-FL+');
  let x = 0, y = 0, dx = 0, dy = -1, pts = [[0, 0]];
  for (const ch of t) {
    if (ch === 'F') { x += dx; y += dy; pts.push([x, y]); }
    else if (ch === '+') [dx, dy] = [-dy, dx];
    else if (ch === '-') [dx, dy] = [dy, -dx];
  }
  const mx = Math.min(...pts.map(q => q[0])), my = Math.min(...pts.map(q => q[1]));
  pts = pts.map(q => [q[0] - mx, q[1] - my]);
  let area = 0;
  pts.forEach((q, i) => { const r = pts[(i + 1) % pts.length]; area += q[0] * r[1] - r[0] * q[1]; });
  if (area < 0) pts.reverse();                       // clockwise on screen, so "outside" is to the left of travel
  let s0 = 0;
  pts.forEach((q, i) => { if (q[1] < pts[s0][1] || (q[1] === pts[s0][1] && q[0] < pts[s0][0])) s0 = i; });
  return mooreCache[k] = pts.slice(s0).concat(pts.slice(0, s0));
}
let gCache = null;
// The loop for one fold depth: straight runs joined by quarter-circle corners.
function track(k, w, h) {
  const grid = moore(k), n = grid.length, G = (2 << k) - 1;
  const rough = Math.min((h - 56) / (G + 1.6), w / (G + 1.6)), mar = Math.min(66, rough * 0.8);
  const left = mar + 18, top = 54 + mar, sx = (w - 2 * mar - 36) / G, sy = (h - top - mar - 4) / G, cell = Math.min(sx, sy);
  const LANE = Math.min(30, cell * 0.26), r = Math.min(cell / 2, Math.max(LANE + 5, cell * 0.36));
  const V = grid.map(q => [left + q[0] * sx, top + q[1] * sy]), els = [];
  const line = (x1, y1, x2, y2) => { const len = Math.hypot(x2 - x1, y2 - y1); if (len > 0.01) els.push({ x: x1, y: y1, tx: (x2 - x1) / len, ty: (y2 - y1) / len, len }); };
  for (let i = 0; i < n; i++) {
    const v = V[i], pv = V[(i + n - 1) % n], nx = V[(i + 1) % n];
    const la = Math.hypot(v[0] - pv[0], v[1] - pv[1]), lb = Math.hypot(nx[0] - v[0], nx[1] - v[1]);
    const ax = (v[0] - pv[0]) / la, ay = (v[1] - pv[1]) / la, bx = (nx[0] - v[0]) / lb, by = (nx[1] - v[1]) / lb;
    const turn = ax * by - ay * bx;
    if (Math.abs(turn) < 0.5) { line(v[0] - ax * la / 2, v[1] - ay * la / 2, v[0] + bx * lb / 2, v[1] + by * lb / 2); continue; }
    line(v[0] - ax * la / 2, v[1] - ay * la / 2, v[0] - ax * r, v[1] - ay * r);
    els.push({ arc: true, cx: v[0] - ax * r + bx * r, cy: v[1] - ay * r + by * r, a0: Math.atan2(-by, -bx), sw: Math.sign(turn) * Math.PI / 2, r, len: r * Math.PI / 2 });
    line(v[0] + bx * r, v[1] + by * r, v[0] + bx * lb / 2, v[1] + by * lb / 2);
  }
  let P = 0; for (const e of els) { e.d0 = P; P += e.len; }
  return { k, w, h, els, P, cell, LANE, bw: Math.min(20, cell * 0.24), u0: 0 };
}
// Where plot si's building sits: beside the belt, pushed out far enough that the square's
// nearest edge or corner is 8 px clear of the belt whichever way the belt is heading.
function plotAt(g, si, N, bs) {
  const p = at(g, si / N), off = g.bw / 2 + 8 + bs / 2 * (Math.abs(p.nx) + Math.abs(p.ny));
  p.bx = p.x + p.nx * off; p.by = p.y + p.ny * off;
  return p;
}
// The largest building size (BS_MIN to BS_MAX px) at which no building touches another
// building, any stretch of belt, the walking lane or the edge of the map. Plots stay evenly
// spaced, but the whole ring of them may be slid along the loop (g.u0, a fraction of a lap)
// to get plots out of tight corners. Returns 0 if even the smallest size collides.
const BS_MIN = 16, BS_MAX = 46, BS_OK = 26, BS_GAP = 6, SLIDES = 12;
function fitPlots(g, N) {
  const { bw, LANE, w, h } = g, n = Math.ceil(g.P / 5), belt = [], lane = [];
  g.u0 = 0;
  for (let i = 0; i < n; i++) { const p = at(g, i / n); belt.push(p.x, p.y); lane.push(p.x - p.nx * LANE, p.y - p.ny * LANE); }
  const clear = (c, hb, pts, d) => {
    for (let i = 0; i < c.length; i += 2) for (let j = 0; j < pts.length; j += 2) {
      const dx = Math.max(0, Math.abs(pts[j] - c[i]) - hb), dy = Math.max(0, Math.abs(pts[j + 1] - c[i + 1]) - hb);
      if (dx * dx + dy * dy < d * d) return false;
    }
    return true;
  };
  const ok = bs => {
    const hb = bs / 2, c = [];
    for (let si = 0; si < N; si++) {
      const p = plotAt(g, si, N, bs);
      if (p.bx - hb < 4 || p.bx + hb > w - 4 || p.by - hb < 54 || p.by + hb > h - 4) return false;
      for (let i = 0; i < c.length; i += 2) if (Math.abs(c[i] - p.bx) < bs + BS_GAP && Math.abs(c[i + 1] - p.by) < bs + BS_GAP) return false;
      c.push(p.bx, p.by);
    }
    return clear(c, hb, belt, bw / 2 + 3) && clear(c, hb, lane, LANE * 0.435 + 2);
  };
  let best = 0, bestU = 0;
  for (let j = 0; j < SLIDES && best < BS_MAX; j++) {
    g.u0 = j / SLIDES / N;
    if (!ok(Math.max(BS_MIN, best + 2))) continue;      // not worth a slide for under 2 px
    let lo = Math.max(BS_MIN, best + 2), hi = BS_MAX;
    if (ok(hi)) lo = hi; else while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ok(mid)) lo = mid; else hi = mid; }
    best = lo; bestU = g.u0;
  }
  g.u0 = bestU; g.fits = best > 0; g.bs = best || BS_MIN;
  return g;
}
// The map keeps the open 4x4 curve for as long as buildings fit on it at a readable size
// (BS_OK). Only when they are crowded does it change shape, to whichever leaves the most room:
// the tighter 8x8 fold, or (on a short, wide window) one plain loop round the edge.
let shape = { win: '', k: 1 };
function geom() {
  const w = cv.clientWidth, h = cv.clientHeight, N = S.slots.length, key = `${w}x${h}x${N}`;
  if (gCache && gCache.key === key) return gCache;
  // The shape is chosen once for a window size and number of plots, and kept while the buildings fit on
  // it: a line more or less of text in the header changes the map's height a little, never its shape.
  const win = `${innerWidth}x${innerHeight}x${N}`, held = shape.win === win ? fitPlots(track(shape.k, w, h), N) : null;
  let g = held && held.fits ? held : fitPlots(track(1, w, h), N);
  if (g !== held && g.bs < BS_OK) for (const k of [2, 0]) { const g2 = fitPlots(track(k, w, h), N); if (g2.bs > g.bs || (g2.fits && !g.fits)) g = g2; }
  g.key = key; shape = { win, k: g.k };
  return gCache = g;
}
function onEl(e, t) {
  if (!e.arc) return { x: e.x + e.tx * e.len * t, y: e.y + e.ty * e.len * t, nx: e.ty, ny: -e.tx };
  const a = e.a0 + e.sw * t, sg = Math.sign(e.sw), tx = -Math.sin(a) * sg, ty = Math.cos(a) * sg;
  return { x: e.cx + e.r * Math.cos(a), y: e.cy + e.r * Math.sin(a), nx: ty, ny: -tx };
}
function at(g, u) {
  const d = mod(u + (g.u0 || 0), 1) * g.P;
  let lo = 0, hi = g.els.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (g.els[mid].d0 <= d) lo = mid; else hi = mid - 1; }
  const e = g.els[lo];
  return onEl(e, Math.min(1, (d - e.d0) / e.len));
}
function trace(g, off) {
  ctx.beginPath();
  g.els.forEach((e, i) => {
    const steps = e.arc ? 8 : 1;
    for (let j = i ? 1 : 0; j <= steps; j++) { const q = onEl(e, j / steps); ctx[i || j ? 'lineTo' : 'moveTo'](q.x + q.nx * off, q.y + q.ny * off); }
  });
  ctx.closePath();
}
const drawItem = (item, x, y, s) => treadorioTiles.item(ctx, ITEMS[item], x, y, s);      // tiles.js draws items and buildings
/* ---------- belt card: what the selected building takes and makes, and how many of each the belt
   carries now out of the belt limit. Selected is the building picked in the buildings list, if
   that is open, or else the one you are passing. ---------- */
const cardPlot = () => ui.bld != null && S.slots[ui.bld] && S.slots[ui.bld].m ? ui.bld : sel();
function beltUse(si) {
  const sl = S.slots[si], m = sl.m, ins = new Set(), outs = [];
  if (!m) return [];
  if (m.type === 'hq') ins.add(S.order.item);
  else if (m.type === 'space') Object.keys(ITEMS).forEach(i => { if (projLeft(i)) ins.add(i); });
  else if (m.type === 'market') ins.add(m.recipe);
  else if (m.type === 'store') return beltCount([['store', m.recipe]]);
  else if (m.type === 'plant') ins.add('coal');
  else if (m.type === 'mine') { if (sl.terrain) outs.push(sl.terrain); }
  else if (crafts(m) && RECIPES[m.recipe]) {
    Object.keys(RECIPES[m.recipe].in).forEach(i => ins.add(i));
    if (burnsCoal(m)) ins.add('coal');
    outs.push(m.recipe);
  }
  const rows = beltCount([...[...ins].map(i => ['in', i]), ...outs.map(i => ['out', i])]), pw = powerUse(si);
  if (isGen(m) && m.type !== 'battery') rows.push({ dir: 'out', item: 'power', made: Math.round(m.on ? m.kw || 0 : 0), peak: Math.round(peakKw(sl)), level: m.on ? 'ink' : 'warn' });   // making now, of the most it can
  if (pw) rows.splice(ins.size, 0, pw);          // power goes last among what it takes
  return rows;
}
// The power row of the card, for a machine on the wire or a battery: the kW it takes at full speed, then
// the most the coal plants on its circuit can make + the most the sun, wind and geothermal there can. The
// special project lists what it needs just now, in the stages that take power. Null for the rest.
function powerUse(si) {
  const m = S.slots[si].m, bat = !!m && m.type === 'battery', dish = !!m && m.type === 'space' && powered();
  if (!bat && !dish && !(crafts(m) && (m.on || needsPower(m)))) return null;
  let coal = 0, free = 0;
  if (m.on) {
    const net = nets();
    S.slots.forEach((sl, i) => {
      const g = sl.m; if (!g || !g.on || net[i] !== net[si]) return;
      if (g.type === 'plant') coal += peakKw(sl);
      else if (isGen(g) && g.type !== 'battery') free += peakKw(sl);
    });
  }
  const kw = dish ? Math.round(projKw()) : Math.round((bat ? BAT_KW : DRAW_KW[m.type]) * LVL[m.level]);
  return { dir: 'in', item: 'power', kw, coal: Math.round(coal), free: Math.round(free),
    level: m.state === 'nopower' || !(coal + free) || (dish && stalled()) ? 'bad' : crafts(m) && m.crafting && m.pf < 0.995 ? 'warn' : 'ink' };
}
function beltCount(rows) {
  const max = quotaNow();
  return rows.map(([dir, item]) => { let n = 0; for (const b of lanes()) for (const it of b) if (it === item) n++; return { dir, item, n, max }; });
}
const cardName = r => r.item === 'power' ? 'Power' : cap(ITEMS[r.item].name);
const CARD_ROW = 24, CARD_FONT = () => `600 17px ${css.body}`;
function cardSize(rows) {
  ctx.font = CARD_FONT();
  const nameW = Math.max(...rows.map(r => ctx.measureText(cardName(r)).width)), numW = Math.max(...rows.map(r => ctx.measureText(cardNum(r)).width));
  return { w: 74 + nameW + 14 + numW + 10, h: rows.length * CARD_ROW + 10 };
}
const cardNum = r => r.peak ? `${r.made} / ${r.peak} kW` : r.item === 'power' ? `${r.kw} / ${r.coal}+${r.free} kW` : r.max === Infinity ? `${r.n}` : `${r.n} / ${r.max}`;
// An input the belt has none of is red; an output at the limit, which holds the machine up, is amber.
// Power is red with none to be had, and amber while a shortage is slowing the machine.
function drawCard(rows, size, x, y) {
  ctx.save(); ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.textBaseline = 'middle'; ctx.font = CARD_FONT();
  ctx.fillStyle = 'rgba(21,24,27,.94)'; ctx.fillRect(x, y, size.w, size.h);
  ctx.strokeStyle = css.haz; ctx.lineWidth = 2; ctx.strokeRect(x, y, size.w, size.h);
  rows.forEach((r, i) => {
    const cy = y + 5 + CARD_ROW * (i + 0.5);
    ctx.textAlign = 'left'; ctx.fillStyle = css.dim; ctx.fillText(r.dir === 'store' ? '' : r.dir === 'in' ? 'In' : 'Out', x + 10, cy);
    if (r.item === 'power') drawBolt(x + 56, cy, 11, WIRE_C); else drawItem(r.item, x + 56, cy, 6);
    ctx.fillStyle = css.ink; ctx.fillText(cardName(r), x + 74, cy);
    ctx.textAlign = 'right'; ctx.fillStyle = r.item === 'power' ? css[r.level] : r.dir === 'in' && !r.n ? css.bad : r.dir === 'out' && r.n >= r.max ? css.warn : css.ink;
    ctx.fillText(cardNum(r), x + size.w - 10, cy);
  });
  ctx.restore();
}
// On the map the card goes beside its building, wherever it hides the fewest other buildings and
// the least belt. The spot is kept while the map and the selection stay the same, so it does not hop about.
// Boxes are { x, y, w, h } from the top left.
const hits = (a, b, m = 0) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
// The count on each stretch of wire: out beside the wire where there is a gap between buildings, else
// on the belt, as near the middle of the stretch as it can be clear of every building and other count.
// Nothing may cover these: they are drawn last, and the belt card, the "Stopped" banner and the
// messages all keep off them. Worked out again only when the map or the wiring changes.
const TAG_W = 32, TAG_H = 20;
let tagSpot = { key: '' };
function wireTags(g, plots) {
  const runs = wireRuns().runs, key = g.key + '/' + runs.map(r => r.join()).join('/');
  if (tagSpot.key === key) return tagSpot.tags;
  const N = S.slots.length, b = g.bs + 14, walls = plots.map(q => ({ x: q.bx - b / 2, y: q.by - b / 2, w: b, h: b })), tags = [];
  for (const r of runs) {
    let best = null; const mid = (r.length - 1) / 2;
    for (const a of r.map((_, i) => i).sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid))) for (const t of [0.5, 0.35, 0.65, 0.2, 0.8]) for (const o of [g.bw / 2 + 12, 0]) {
      const q = at(g, (r[a] + t) / N), box = { x: q.x + q.nx * o - TAG_W / 2, y: q.y + q.ny * o - TAG_H / 2, w: TAG_W, h: TAG_H };
      let bad = tags.filter(z => hits(box, z, 4)).length * 10 + walls.filter(z => hits(box, z)).length;
      if (box.x < 2 || box.y < 54 || box.x + TAG_W > g.w - 2 || box.y + TAG_H > g.h - 2) bad += 5;
      if (!best || bad < best.bad) best = { ...box, bad, run: r };
    }
    tags.push(best);
  }
  tagSpot = { key, tags }; return tags;
}
function drawTags(tags, hereW) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const t of tags) {
    const n = runLoad(t.run), c = n > RUN_MAX ? css.bad : n === RUN_MAX ? css.warn : WIRE_C, on = hereW.has(t.run[0]);
    ctx.font = `600 15px ${css.body}`;
    ctx.fillStyle = on ? c : '#15181b'; ctx.strokeStyle = c; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(t.x, t.y, TAG_W, TAG_H, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = on ? '#15181b' : c; ctx.fillText(`${n}/${RUN_MAX}`, t.x + TAG_W / 2, t.y + TAG_H / 2 + 1);
  }
}
// The spot for a w by h box nearest to (x, y) that covers none of the boxes in keep.
function clearSpot(g, w, h, x, y, keep, top = 54) {
  let best = null; const x1 = Math.max(4, g.w - w - 4), y1 = Math.max(top, g.h - h - 4);
  const test = (px, py) => {
    const q = { x: Math.max(4, Math.min(x1, px)), y: Math.max(top, Math.min(y1, py)), w, h };
    const bad = keep.filter(k => hits(q, k, 3)).length * 1e5 + Math.hypot(q.x - x, q.y - y);
    if (!best || bad < best.bad) best = { ...q, bad };
  };
  test(x, y); if (best.bad < 1e5) return best;
  for (let py = top; py <= y1; py += 4) for (let px = 4; px <= x1; px += 8) test(px, py);
  return best;
}
// The stretch of lane you walk while at this plot. The card, the "Stopped" banner and the messages keep off
// all of it, not just the walker, so they need not move as you walk.
const walkerR = g => Math.max(6, Math.min(10, g.LANE * 0.42));
function walkerZone(g) {
  const u = sel(), r = walkerR(g) * 1.9 + 2, out = [];
  for (let i = -5; i <= 5; i++) { const q = at(g, (u + i * 0.11) / S.slots.length); out.push({ x: q.x - q.nx * g.LANE - r, y: q.y - q.ny * g.LANE - r, w: 2 * r, h: 2 * r }); }
  return out;
}
let cardSpot = null;
function drawMapCard(g, plots, tags, zone, site) {
  const si = cardPlot(), rows = beltUse(si); if (!rows.length) return null;
  const size = cardSize(rows), { w, h } = size, p = plots[si], key = `${g.key}/${si}/${rows.map(r => r.dir + r.item).join()}/${site ? 1 : 0}/${tagSpot.key}`;
  // with a building picked in the list, the card stays put until you walk into it
  const met = cardSpot && cardSpot.here !== sel() && zone.some(z => hits(cardSpot, z));
  if (!cardSpot || cardSpot.key !== key || w > cardSpot.w || met) {
    const cw = w + 12, pts = []; for (let i = 0; i < 400; i++) pts.push(at(g, i / 400));     // a little spare width, for longer counts
    let best = null;
    for (const far of [0, 25, 50, 80, 120, 170]) for (const fx of [0, 0.25, 0.5, 0.75, 1]) for (const fy of [0, 0.25, 0.5, 0.75, 1]) {
      if (fx % 1 && fy % 1) continue;
      const d = g.bs / 2 + 16 + far, cx = p.bx + (fx === 0 ? -d - cw : fx === 1 ? d : -cw * fx), cy = p.by + (fy === 0 ? -d - h : fy === 1 ? d : -h * fy);
      const x = Math.max(4, Math.min(g.w - cw - 4, cx)), y = Math.max(54, Math.min(g.h - h - 4, cy)), box = { x, y, w: cw, h };
      const over = (q, r) => q.x > x - r && q.x < x + cw + r && q.y > y - r && q.y < y + h + r;
      let bad = far / 4 + Math.hypot(x + cw / 2 - p.bx, y + h / 2 - p.by) / 6 + 5000 * [...tags, ...zone].filter(t => hits(box, t, 3)).length;
      if (site && hits(box, site)) bad += 60;
      plots.forEach((q, i) => { if (over({ x: q.bx, y: q.by }, g.bs / 2 + (i === si ? 8 : 0))) bad += i === si ? 1000 : 12; });
      for (const q of pts) if (over(q, g.bw / 2)) bad++;
      if (!best || bad < best.bad) best = { bad, x, y };
    }
    if (best.bad >= 5000) {         // a crowded small map: rather over its own building than over a count or the walker
      const spot = keep => clearSpot(g, cw, h, p.bx - cw / 2, p.by - h / 2, keep), all = [...tags, ...zone];
      best = spot([...all, { x: p.bx - g.bs / 2, y: p.by - g.bs / 2, w: g.bs, h: g.bs }]); if (best.bad >= 1e5) best = spot(all);
    }
    cardSpot = { key, here: sel(), w: cw, h, x: best.x, y: best.y };
  }
  drawCard(rows, size, cardSpot.x, cardSpot.y);
  return { x: cardSpot.x, y: cardSpot.y, w: size.w, h };
}
// Messages sit at the bottom of the map, moved off the counts if they would cover one.
function placeToast(g, keep) {
  const el = $('toast'), st = el.style;
  if (!g || !el.offsetWidth) { if (st.top) st.top = st.left = st.bottom = st.transform = ''; return null; }
  const w = el.offsetWidth, h = el.offsetHeight, args = [g, w, h, (g.w - w) / 2, g.h - h - 10, keep];
  let q = clearSpot(...args); if (q.bad >= 1e5) q = clearSpot(...args, 0);       // a crowded small map: over the order banner instead
  st.transform = 'none'; st.bottom = 'auto'; st.left = q.x + 'px'; st.top = q.y + 'px';
  return q;
}
const WIRE_C = '#e9a23b';
function drawBolt(x, y, s, color) {
  ctx.fillStyle = color; ctx.strokeStyle = '#14171a'; ctx.lineWidth = 1.5; ctx.beginPath();
  for (const [a, b] of [[0.25, -1], [-0.55, 0.15], [0, 0.15], [-0.25, 1], [0.55, -0.15], [0, -0.15]]) ctx.lineTo(x + a * s, y + b * s);
  ctx.closePath(); ctx.fill(); ctx.stroke();
}
// What a building's tile shows (see tiles.js). Each keeps its own count of seconds worked, by the
// game's clock, so its picture moves only while it works and you walk, faster at a higher level.
// The depot's moves once for each delivery. None of this is part of the factory, so none is saved.
const DROP = 1 / 0.55, worked = new WeakMap();      // DROP: seconds the depot's item takes to fall
function tileOf(sl, si, edge, lw) {
  const m = sl.m, hq = m.type === 'hq', got = hq ? S.order.idx + '/' + S.order.have : '';
  let q = worked.get(m); if (!q) worked.set(m, q = { a: hq ? 0 : si * 0.7, t: S.t, got, left: 0 });
  const dt = Math.max(0, Math.min(1, S.t - q.t)); q.t = S.t;
  let w = m.state === 'working' || m.state === 'charging';
  if (hq) { if (got !== q.got) { q.got = got; if (!q.left) q.left = DROP; } w = q.left > 0; q.a = w ? DROP - q.left : 0; q.left = Math.max(0, q.left - dt); }
  else if (w) q.a += dt * (0.7 + 0.3 * m.level);
  return { a: q.a, w, level: m.type === 'geo' ? Math.min(3, depthOf(sl)) : m.level, edge, lw, item: hq ? ITEMS[S.order.item] : isGen(m) || m.type === 'space' ? null : ITEMS[outOf(sl)], sale: m.prog, day: S.t / DAY,
    fill: m.type === 'store' ? m.stock / storeCap(m) : m.type === 'battery' ? (m.store || 0) / batCap(m) : 0 };
}
/* ---------- sun and wind, in the top right corner of the map and the walking view: each shows once you
   have built something that uses it. The sun is drawn over its whole day (now is the dot, night the flat
   half), the wind over the last two minutes, since it keeps no timetable. ---------- */
const SKY_W = 124, SKY_H = 46, SUN_C = '#f4c531', AIR_C = '#5ab4e5';
const clock = s => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
function skyParts() {
  const has = t => S.slots.some(sl => sl.m && sl.m.type === t), t = mod(S.t, DAY), out = [];
  if (has('solar')) out.push({ id: 'sun', c: SUN_C, name: 'Sun', now: sunNow(S.t), note: t < DAY / 2 ? `sets ${clock(DAY / 2 - t)}` : `up in ${clock(DAY - t)}`, dot: t / DAY, at: f => sunNow(f * DAY) });
  if (has('wind')) { const d = windNow(S.t) - windNow(S.t - 5); out.push({ id: 'wind', c: AIR_C, name: 'Wind', now: windNow(S.t), note: d > 0.02 ? 'rising' : d < -0.02 ? 'falling' : 'steady', dot: 1, at: f => windNow(S.t - (1 - f) * 120) }); }
  return out;
}
// w: width of the view; mid: how far the order banner reaches from the middle. Too narrow for the graphs, it gives just the figures.
const orderText = () => { const o = S.order; return `ORDER ${o.idx + 1}   ${o.have} / ${o.need} ${pl(o.item).toUpperCase()}`; };
function drawSky(w, mid) {
  const parts = skyParts(); if (!parts.length) return;
  const wide = w / 2 - mid >= parts.length * (SKY_W + 6) + 12;
  ctx.save(); ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  parts.forEach((q, i) => {
    const pct = `${Math.round(q.now * 100)}%`;
    if (!wide) { ctx.textAlign = 'right'; ctx.font = `600 13px ${css.body}`; ctx.fillStyle = q.c; ctx.fillText(`${q.name} ${pct}`, w - 6, 12 + i * 17); return; }
    const x = w - 6 - (parts.length - i) * (SKY_W + 6) + 6, y = 4, gx = x + 7, gw = SKY_W - 14, base = y + SKY_H - 5, gh = 20;
    ctx.fillStyle = 'rgba(21,24,27,.94)'; ctx.fillRect(x, y, SKY_W, SKY_H);
    ctx.textAlign = 'left'; ctx.font = `600 14px ${css.body}`; ctx.fillStyle = q.c; ctx.fillText(`${q.name} ${pct}`, gx, y + 11);
    ctx.textAlign = 'right'; ctx.font = `400 12px ${css.body}`; ctx.fillStyle = css.dim; ctx.fillText(q.note, x + SKY_W - 7, y + 11, 52);
    ctx.beginPath(); for (let k = 0; k <= 40; k++) ctx.lineTo(gx + gw * k / 40, base - gh * q.at(k / 40));
    ctx.strokeStyle = q.c; ctx.lineWidth = 2; ctx.stroke();
    ctx.lineTo(gx + gw, base); ctx.lineTo(gx, base); ctx.closePath(); ctx.globalAlpha = 0.25; ctx.fillStyle = q.c; ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = css.ink; ctx.beginPath(); ctx.arc(gx + gw * q.dot, base - gh * q.now, 4, 0, 7); ctx.fill();
  });
  ctx.restore();
}
/* ---------- share prices, every stock the exchange trades, on show all the time: beside the sun and wind
   if there is room, or else in the other top corner, three to a column. In a window too narrow for either
   they go in a strip above the map (#ticks, filled by render). An arrow says which way each has gone over
   the last minute, and a yellow name marks the ones you hold. The colour is how you are doing on it: see stockTone. ---------- */
const TICK_W = 90;
// 1 if the shares you hold are worth more than you paid, -1 if less, 0 if even or you hold none. Prices are
// rounded against you to whole dollars when you trade, so within $1 is even.
const stockTone = i => { const k = S.stk, d = k.own[i] ? stockWorth(i) - k.paid[i] : 0; return Math.abs(d) <= 1 ? 0 : Math.sign(d); };
const stockWay = i => { const up = stockUp(i); return Math.abs(up) < 0.0005 ? 0 : Math.sign(up); };
function drawTicker(w, mid) {
  const list = stockList(); ui.strip = false; if (!list.length) return null;
  const parts = skyParts().length, side = w / 2 - mid, wide = side >= parts * (SKY_W + 6) + 12, sky = !parts ? 0 : wide ? parts * (SKY_W + 6) : 78;
  const bw = Math.ceil(list.length / 3) * TICK_W + 6, right = side - sky >= bw + 12;
  if (!right && side < bw + 12) { ui.strip = true; return null; }
  const x = right ? w - 6 - sky - bw : 6, y = 4;
  ctx.save(); ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(21,24,27,.94)'; ctx.fillRect(x, y, bw, SKY_H);
  list.forEach((i, j) => {
    const tx = x + 7 + Math.floor(j / 3) * TICK_W, ty = y + 9 + (j % 3) * 14.5, d = -stockWay(i), tone = stockTone(i);
    ctx.font = `600 13px ${css.body}`; ctx.textAlign = 'left'; ctx.fillStyle = S.stk.own[i] ? css.haz : css.ink; ctx.fillText(STOCKS[i][0], tx, ty, 34);
    ctx.textAlign = 'right'; ctx.fillStyle = tone > 0 ? css.ok : tone < 0 ? css.bad : css.dim; ctx.fillText(stockPx(S.stk.px[i]), tx + 73, ty, 39);
    if (d) { ctx.beginPath(); ctx.moveTo(tx + 76, ty - d * 3); ctx.lineTo(tx + 84, ty - d * 3); ctx.lineTo(tx + 80, ty + d * 4); ctx.closePath(); ctx.fill(); }
  });
  ctx.restore();
  return { x, y, w: bw, h: SKY_H };
}
const stripHtml = () => stockList().map(i => { const d = stockWay(i), tone = stockTone(i);
  return `<span${S.stk.own[i] ? ' class="own"' : ''}>${STOCKS[i][0]} <b class="${tone > 0 ? 'up' : tone < 0 ? 'down' : ''}">${stockPx(S.stk.px[i])} ${d > 0 ? '&#9650;' : d < 0 ? '&#9660;' : ''}</b></span>`; }).join('');
/* ---------- the special project, drawn in the largest open space near the middle of the map ---------- */
let siteSpot = { key: '' };
function siteAt(g, plots) {
  if (siteSpot.key === g.key) return siteSpot;
  const pts = []; for (let i = 0; i < 300; i++) { const q = at(g, i / 300); pts.push([q.x, q.y, g.bw / 2], [q.x - q.nx * g.LANE, q.y - q.ny * g.LANE, g.LANE * 0.45]); }
  for (const q of plots) pts.push([q.bx, q.by, g.bs * 0.72]);
  let best = { r: 0, score: -1e9 }; const cy0 = (g.h + 54) / 2;
  for (let x = g.w * 0.2; x <= g.w * 0.8; x += 12) for (let y = 70; y < g.h; y += 8) {
    let r = Math.min(200, y - 54, g.h - y); for (const q of pts) r = Math.min(r, Math.hypot(q[0] - x, q[1] - y) - q[2] - 4);
    const score = r - Math.hypot(x - g.w / 2, y - cy0) * 0.15; if (score > best.score) best = { x, y, r, score };
  }
  return siteSpot = { ...best, key: g.key };
}
// The site itself, centred on (x, y) and reaching r either way. Everything moves by the game's clock.
function drawSite(x, y, r) {
  const p = S.proj, st = p.stage, f = projPart(), t = S.t, c = ctx, gy = 0.55, disc = (rx, ry, col, dy = gy) => { c.fillStyle = col; c.beginPath(); c.ellipse(0, dy, rx, ry, 0, 0, 7); c.fill(); };
  const seg = (...a) => { c.beginPath(); for (let i = 0; i < a.length; i += 2) c.lineTo(a[i], a[i + 1]); c.stroke(); };
  c.save(); c.setLineDash([]); c.lineJoin = c.lineCap = 'round'; c.translate(x, y); c.scale(r, r);
  disc(0.95, 0.36, '#5b4a38');
  if (st === 0) {                                      // excavation: rubble gives way to level ground
    for (let i = 0; i < 26; i++) if (i / 26 >= f) { const a = i * 2.4, d = 0.2 + 0.7 * ((i * 0.37) % 1); c.fillStyle = i % 2 ? '#7a644b' : '#8f7859'; c.beginPath(); c.arc(d * Math.cos(a) * 0.95, gy + d * Math.sin(a) * 0.34, 0.05 + 0.04 * (i % 3), 0, 7); c.fill(); }
    if (f) disc(0.88 * f, 0.31 * f, '#8d949b');
    const n = p.got.drill || 0;
    for (let i = 0; i < n; i++) { const a = i * TAU2 / Math.max(1, n) + t * 0.15, d = Math.min(0.85, f + 0.12); c.save(); c.translate(d * Math.cos(a) * 0.92, gy + d * Math.sin(a) * 0.33 - 0.03 * Math.abs(Math.sin(t * 5 + i))); c.scale(1 / r, 1 / r); drawItem('drill', 0, 0, Math.max(5, 0.08 * r)); c.restore(); }   // at true size, so its outline stays thin
  } else {
    disc(0.88, 0.31, '#8d949b'); disc(0.6, 0.2, '#757c83');
    const tall = st === 1 ? f : 1, rows = 5, H = 0.75;   // scaffolding, a row at a time
    c.lineWidth = 0.03;
    for (let i = 0; i < rows; i++) {
      const g = Math.min(1, tall * rows - i); if (g <= 0) break;
      const y0 = gy - H * i / rows, y1 = y0 - H / rows * g, w0 = 0.42 - 0.035 * i, w1 = w0 - 0.035 * g;
      c.fillStyle = '#c4573b'; if (i === 0) c.fillRect(-0.47, gy - 0.07 * g, 0.94, 0.12 * g);
      c.strokeStyle = '#8ecae6'; seg(-w0, y0, -w1, y1); seg(w0, y0, w1, y1); seg(0, y0, 0, y1); seg(-w1, y1, w1, y1);
      c.strokeStyle = '#5d9fbe'; seg(-w0, y0, 0, y1); seg(w0, y0, 0, y1);
    }
    if (st >= 2) {                                      // the dish, one panel after another
      const n = 12, on = st === 2 ? Math.floor(f * n) : n, dy = -0.32, live = beamNow() > 0, wide = 0.12 + 0.3 * (st === BEAM ? (p.up || 0) / UP_TIME : 0);
      if (live) {
        const u = c.createLinearGradient(0, dy, 0, -1); u.addColorStop(0, 'rgba(79,209,197,.75)'); u.addColorStop(1, 'rgba(79,209,197,.05)');
        c.fillStyle = u; c.beginPath(); c.moveTo(-0.07, dy); c.lineTo(-wide, -1); c.lineTo(wide, -1); c.lineTo(0.07, dy); c.fill();
        c.strokeStyle = '#d9fffb'; c.lineWidth = 0.025;
        for (let i = 0; i < 4; i++) { const k = (t * 0.6 + i / 4) % 1; c.globalAlpha = 1 - k; c.beginPath(); c.ellipse(0, dy - k * (1 + dy), 0.07 + (wide - 0.07) * k, 0.03 + 0.05 * k, 0, 0, 7); c.stroke(); }
        c.globalAlpha = 1;
      }
      for (let i = 0; i < on; i++) {
        const a = i / n * 2 - 1, b = (i + 1) / n * 2 - 1, rim = q => [q * 0.72, dy - 0.02], bowl = q => [q * 0.72, dy + 0.3 * (1 - q * q)];
        c.fillStyle = i % 2 ? '#dde7f2' : '#b9c6d3'; c.beginPath(); for (const q of [rim(a), rim(b), bowl(b), bowl(a)]) c.lineTo(...q); c.fill();
      }
      if (on === n) { c.strokeStyle = '#f5f7fa'; c.lineWidth = 0.03; c.beginPath(); c.ellipse(0, dy - 0.02, 0.72, 0.07, 0, 0, 7); c.fillStyle = '#93a7b8'; c.fill(); c.stroke(); seg(-0.3, dy, 0, dy - 0.24, 0.3, dy); c.fillStyle = css.haz; c.beginPath(); c.arc(0, dy - 0.24, 0.05, 0, 7); c.fill(); }
    }
  }
  if (st >= COMP) {                                      // compression: racks of computers either side, lit from the bottom up
    const lit = (st === COMP ? f : 1) * 24;
    for (let k = 0; k < 4; k++) {
      const x0 = [-0.68, 0.54, -0.86, 0.72][k], y0 = gy - 0.34 + (k > 1 ? -0.06 : 0.04); c.fillStyle = '#2e3237'; c.fillRect(x0, y0, 0.14, 0.36);
      for (let j = 0; j < 6; j++) { const on = k * 6 + j < lit; c.fillStyle = !on ? '#4a5058' : Math.sin(t * 6 + k * 2 + j * 1.7) > -0.6 ? '#62c98a' : '#2f6b49'; c.fillRect(x0 + 0.02, y0 + 0.31 - j * 0.055, 0.1, 0.03); }
    }
  }
  for (let i = 0, n = Math.min(9, p.worlds || 0); i < n; i++) {      // the worlds sent so far, in an arc overhead
    const a = Math.PI * (1.5 + (i - (n - 1) / 2) * 0.09), wx = 0.9 * Math.cos(a), wy = 0.1 + Math.sin(a);
    c.fillStyle = '#3f86c9'; c.beginPath(); c.arc(wx, wy, 0.07, 0, 7); c.fill(); c.fillStyle = '#74d391'; c.beginPath(); c.ellipse(wx - 0.02, wy - 0.01, 0.03, 0.045, 0.5, 0, 7); c.fill();
  }
  const won = ui.wonT == null ? 99 : t - ui.wonT;        // rings spreading out for a while after the finish
  if (won >= 0 && won < 15) { c.strokeStyle = css.haz; c.lineWidth = 0.04; for (let i = 0; i < 3; i++) { const k = (won / 2.5 + i / 3) % 1; c.globalAlpha = 1 - k; c.beginPath(); c.arc(0, -0.3, k * 2, 0, 7); c.stroke(); } }
  c.restore();
}
const TAU2 = Math.PI * 2, beamNow = () => { const sl = S.slots[spaceAt()]; return sl && beaming() && sl.m.on ? -(sl.m.kw || 0) : 0; };
function siteText() {
  const p = S.proj;
  return [`STAGE ${p.stage + 1}: ${STAGES[p.stage].name.toUpperCase()}`, (p.hold ? 'Paused. ' : '') + projCount(),
    p.stage < COMP || p.hold ? '' : stalled() ? `Stalled: needs ${watts(projKw())}, has ${watts(p.have || 0)}` : p.stage === COMP ? (compDry() ? 'Waiting for circuits' : watts(compNeed())) : `${bytes(upRate())}/s, ${watts(upNeed())}`];
}
// On the map: the site, its caption, and each delivery on its way over from the special project area. Too cramped, only the building's status line tells.
function drawMapSite(g, plots) {
  if (!S.proj) return null;
  const q = siteAt(g, plots); if (q.r < 34) return null;
  const [a, b, c3] = siteText(), capH = c3 ? 56 : 40, r = Math.min(q.r - 4, 180), art = Math.max(18, r - capH / 2), y = q.y - capH / 2;
  if (scanning()) {
    const wp = at(g, S.pos / loopLen()), wx = wp.x - wp.nx * g.LANE, wy = wp.y - wp.ny * g.LANE, dy = y - art * 0.55, k = 0.5 + 0.5 * Math.sin(S.t * 3), R = walkerR(g) * 2.2;
    ctx.fillStyle = `rgba(79,209,197,${0.12 + 0.12 * k})`; ctx.beginPath(); ctx.moveTo(q.x, dy); const an = Math.atan2(wy - dy, wx - q.x) + Math.PI / 2;
    ctx.lineTo(wx + R * Math.cos(an), wy + R * Math.sin(an)); ctx.lineTo(wx - R * Math.cos(an), wy - R * Math.sin(an)); ctx.fill();
    ctx.strokeStyle = '#4fd1c5'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(wx, wy, R * (0.7 + 0.5 * k), 0, 7); ctx.stroke();
  }
  drawSite(q.x, y, art);
  const from = plots[spaceAt()];
  ui.couriers = ui.couriers.filter(k => S.t >= k.t && S.t - k.t < COURIER);
  if (from) for (const k of ui.couriers) { const u = (S.t - k.t) / COURIER, e = u * u * (3 - 2 * u); drawItem(k.item, from.bx + (q.x - from.bx) * e, from.by + (y + art * 0.5 - from.by) * e, 9); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `600 14px ${css.body}`; const w = Math.max(...[a, b, c3].map(z => ctx.measureText(z).width)), top = y + art * 0.93;
  ctx.fillStyle = css.haz; ctx.fillText(a, q.x, top + 9); ctx.fillStyle = css.ink; ctx.fillText(b, q.x, top + 26);
  if (c3) { ctx.fillStyle = stalled() ? css.bad : css.ink; ctx.fillText(c3, q.x, top + 43); }
  return { x: q.x - Math.max(w / 2, art), y: y - art, w: Math.max(w, 2 * art), h: top + (c3 ? 53 : 36) - y + art };
}
function draw() {
  const dpr = window.devicePixelRatio || 1, g = geom();
  if (cv.width !== Math.round(g.w * dpr) || cv.height !== Math.round(g.h * dpr)) { cv.width = Math.round(g.w * dpr); cv.height = Math.round(g.h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = css.floor; ctx.fillRect(0, 0, g.w, g.h);
  ctx.lineJoin = 'round'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const N = S.slots.length, C = S.belt.length, LANE = g.LANE, bw = g.bw, here = sel();
  // deposits glow under everything, so a glow never covers the belt or a neighbour
  const bs = g.bs, plots = S.slots.map((sl, si) => plotAt(g, si, N, bs));
  S.slots.forEach((sl, si) => {
    if (!sl.terrain) return;
    ctx.globalAlpha = sl.amount > 0 ? 0.38 : 0.12; ctx.fillStyle = ITEMS[sl.terrain].c;
    ctx.beginPath(); ctx.arc(plots[si].bx, plots[si].by, bs * 0.78, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
  });
  // pedestrian lane, painted green with yellow edges
  trace(g, -LANE); ctx.strokeStyle = css.haz; ctx.lineWidth = LANE * 0.87; ctx.stroke();
  trace(g, -LANE); ctx.strokeStyle = css.lane; ctx.lineWidth = LANE * 0.67; ctx.stroke();
  // belt
  trace(g, 0); ctx.strokeStyle = '#15181b'; ctx.lineWidth = bw; ctx.stroke();
  const phase = S.beltT / BELT_DT;
  ctx.strokeStyle = '#2b3136'; ctx.lineWidth = 2;
  for (let i = 0; i < C; i++) {
    const p = at(g, (i + phase + 0.5) / C);
    ctx.beginPath(); ctx.moveTo(p.x - p.nx * bw * 0.4, p.y - p.ny * bw * 0.4); ctx.lineTo(p.x + p.nx * bw * 0.4, p.y + p.ny * bw * 0.4); ctx.stroke();
  }
  const nl = lanes().length, gapL = nl > 2 ? bw * 0.3 : bw * 0.46;     // spacing between lane centres
  for (let d = 1; d < nl; d++) { trace(g, ((nl - 1) / 2 - d + 0.5) * gapL); ctx.strokeStyle = '#3a4148'; ctx.lineWidth = Math.max(1, bw * 0.06); ctx.stroke(); }
  lanes().forEach((b, l, all) => {
    const off = ((all.length - 1) / 2 - l) * gapL, r = all.length > 2 ? bw * 0.13 : all.length > 1 ? bw * 0.19 : bw * 0.28;
    for (let i = 0; i < C; i++) if (b[i]) { const p = at(g, (i + phase) / C); drawItem(b[i], p.x + p.nx * off, p.y + p.ny * off, r); }
  });
  // wires, just outside the belt, from plot to plot
  ctx.lineWidth = 2.5;
  const deadW = deadWires(), hereW = new Set(runsAt(here).flatMap(q => q.wires));     // the stretch you are at is drawn bolder
  S.slots.forEach((sl, si) => {
    if (!sl.w) return;
    ctx.strokeStyle = deadW.has(si) ? css.bad : WIRE_C; ctx.setLineDash(deadW.has(si) ? [6, 5] : []); ctx.lineWidth = hereW.has(si) ? 6 : 2.5;
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) { const q = at(g, (si + k / 12) / N), o = bw / 2 + 4; ctx[k ? 'lineTo' : 'moveTo'](q.x + q.nx * o, q.y + q.ny * o); }
    ctx.stroke();
  });
  ctx.setLineDash([]);
  // plots
  S.slots.forEach((sl, si) => {
    const p = plots[si], x = p.bx, y = p.by, m = sl.m;
    ctx.strokeStyle = m && m.on ? WIRE_C : css.joint; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(p.x + p.nx * bw / 2, p.y + p.ny * bw / 2); ctx.lineTo(p.x + p.nx * (bw / 2 + 8), p.y + p.ny * (bw / 2 + 8)); ctx.stroke();
    if (!m) {
      ctx.setLineDash([5, 5]); ctx.strokeStyle = css.joint; ctx.lineWidth = 2;
      ctx.strokeRect(x - bs / 2, y - bs / 2, bs, bs); ctx.setLineDash([]);
      if (sl.terrain) { ctx.fillStyle = css.ink; ctx.font = `600 ${Math.round(bs * 0.36)}px ${css.body}`; ctx.fillText(sl.amount, x, y); }
    } else {
      const edge = edgeOf(m), trouble = edge === css.bad;
      treadorioTiles.draw(ctx, m.type, x, y, bs, tileOf(sl, si, edge, trouble ? 4 : 3));
      if (m.on) drawBolt(x + bs * 0.46, y - bs * 0.46, bs * 0.24, m.state === 'nopower' ? css.bad : WIRE_C);
    }
    if (si === here) {
      const b = bs / 2 + 6, c = Math.min(10, bs * 0.3); ctx.strokeStyle = css.haz; ctx.lineWidth = 4; ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.moveTo(x + sx * b, y + sy * (b - c)); ctx.lineTo(x + sx * b, y + sy * b); ctx.lineTo(x + sx * (b - c), y + sy * b); }
      ctx.stroke();
    }
  });
  // the building picked in the buildings list: a white frame that breathes
  if (ui.bld != null && S.slots[ui.bld] && S.slots[ui.bld].m) {
    const grp = bldGroups().find(q => q.plots.includes(ui.bld));          // the rest of its group, thinly
    ctx.strokeStyle = css.ink; ctx.lineWidth = 2;
    if (grp) for (const si of grp.plots) if (si !== ui.bld) { const q = plots[si], c = bs / 2 + 4; ctx.strokeRect(q.bx - c, q.by - c, 2 * c, 2 * c); }
    const p = plots[ui.bld], b = bs / 2 + 9 + 3 * Math.sin(Date.now() / 220);
    ctx.strokeStyle = '#14171a'; ctx.lineWidth = 8; ctx.strokeRect(p.bx - b, p.by - b, 2 * b, 2 * b);
    ctx.strokeStyle = css.ink; ctx.lineWidth = 4; ctx.strokeRect(p.bx - b, p.by - b, 2 * b, 2 * b);
  }
  const site = drawMapSite(g, plots);
  // walker
  const wp = at(g, S.pos / loopLen()), wx = wp.x - wp.nx * LANE, wy = wp.y - wp.ny * LANE, wr = walkerR(g);
  const tx = -wp.ny * S.dir, ty = wp.nx * S.dir;
  ctx.fillStyle = css.haz; ctx.strokeStyle = '#14171a'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(wx + tx * wr * 1.9, wy + ty * wr * 1.9); ctx.lineTo(wx - ty * wr * 0.9, wy + tx * wr * 0.9); ctx.lineTo(wx + ty * wr * 0.9, wy - tx * wr * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(wx, wy, wr, 0, 7); ctx.fill(); ctx.stroke();
  const tags = wireTags(g, plots), zone = walkerZone(g), keep = [...tags, ...zone, ...(site ? [site] : [])];
  const card = drawMapCard(g, plots, tags, zone, site);
  // the order, on a banner across the top
  const o = S.order, cx = g.w / 2, big = Math.max(18, Math.min(30, g.w / 34)), barW = Math.min(g.w * 0.5, 520);
  ctx.fillStyle = css.ink; ctx.font = `${big}px ${css.display}`;
  ctx.fillText(orderText(), cx, 22, g.w * 0.9);
  ctx.fillStyle = '#15181b'; ctx.fillRect(cx - barW / 2, 40, barW, 8);
  ctx.fillStyle = css.haz; ctx.fillRect(cx - barW / 2, 40, barW * Math.min(1, o.have / o.need), 8);
  ctx.font = `${big}px ${css.display}`;
  const mid = Math.max(barW, Math.min(g.w * 0.9, ctx.measureText(orderText()).width)) / 2;
  drawSky(g.w, mid); ui.ticker = drawTicker(g.w, mid);
  let stop = null;
  if (ui.paused) {
    const room = card ? [...keep, card] : keep; let sz = big, tw;
    for (const k of [1, 0.6]) {              // smaller, if at full size it would cover something
      sz = big * k; ctx.font = `${sz}px ${css.display}`; tw = Math.min(g.w * 0.9, ctx.measureText(STOP_MSG.toUpperCase()).width + 40 * k);
      stop = clearSpot(g, tw, sz * 2, cx - tw / 2, g.h / 2 - sz, room); if (stop.bad < 1e5) break;
    }
    ctx.fillStyle = 'rgba(21,24,27,.88)'; ctx.fillRect(stop.x, stop.y, tw, sz * 2);
    ctx.fillStyle = css.bad; ctx.fillText(STOP_MSG.toUpperCase(), stop.x + tw / 2, stop.y + sz + 1, tw - 20);
  }
  drawTags(tags, hereW);
  ui.boxes = { tags, zone, site, card, stop, toast: placeToast(g, keep) };
}

/* ---------- walker's-eye view ---------- */
const SIGN = { mine: 'MINE', smelter: 'SMELTER', assembler: 'ASSEMBLER', mill: 'STEEL MILL', store: 'WAREHOUSE', market: 'MARKET', exchange: 'STOCK EXCHANGE', hq: 'DEPOT', space: 'SPECIAL PROJECT', plant: 'POWER PLANT', solar: 'SOLAR', wind: 'WINDMILL', geo: 'GEOTHERMAL', battery: 'BATTERY' };
function edgeOf(m) {
  if (m.state === 'depleted' || m.state === 'nopower' || (m.state === 'starved' && m.bad >= 30)) return css.bad;
  if (isGen(m)) return !m.on ? css.dim : m.state === 'starved' ? css.warn : m.state === 'working' || m.state === 'charging' ? css.ok : css.dim;
  return m.state === 'working' ? css.ok : m.state === 'full' ? css.warn : css.dim;
}
// In the walking view a building is a block with its picture on both of the sides you can see: the one
// facing the lane and the near end. The belt hides the foot of the block, so the picture starts at FOOT.
// Each is drawn once on a spare canvas, at about the size it will be seen, and copied to both sides.
const TOP = 2.2, FOOT = 0.55, FACE = 512;
let faceCv = null;
function facePic(sl, si, edge, want) {
  if (!faceCv) { faceCv = document.createElement('canvas'); faceCv.width = faceCv.height = FACE; }
  const s = Math.round(Math.max(24, Math.min(FACE, want)));
  treadorioTiles.draw(faceCv.getContext('2d'), sl.m.type, s / 2, s / 2, s, tileOf(sl, si, edge, s * (edge === css.bad ? 0.1 : 0.06)));
  return s;
}
function drawFP() {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineJoin = 'round'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // The belt and machines sit on the outside of the loop: on your left walking with the belt.
  // The eye is 11 m behind your spot, so the plot you can act on is always in front of you.
  // Distance along the loop is drawn at 0.4 scale so the next few plots stay readable.
  const hor = h * 0.4, f = h * 0.95, camH = 1.7, cx = w / 2, side = -S.dir, L = loopLen(), FAR = 48, NEAR = 0.7, ZS = 0.4;
  const cam = S.pos - S.dir * 11;
  const P = (x, y, z) => [cx + f * x / z, hor + f * (camH - y) / z];
  const ahead = m => mod((m - cam) * S.dir, L) * ZS;
  const fog = z => Math.max(0.12, Math.min(1, 1.2 - z / FAR));
  const quad = (pts, fill, stroke, lw) => {
    ctx.beginPath(); pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0], p[1])); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
  };
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
  // hall: wall, floor, floor joints and roof trusses that slide past as you walk
  ctx.fillStyle = '#23282c'; ctx.fillRect(0, 0, w, hor);
  ctx.fillStyle = css.floor; ctx.fillRect(0, hor, w, h - hor);
  const haze = ctx.createLinearGradient(0, hor - 70, 0, hor + 50);
  haze.addColorStop(0, 'rgba(75,84,92,0)'); haze.addColorStop(0.58, 'rgba(75,84,92,.9)'); haze.addColorStop(1, 'rgba(75,84,92,0)');
  ctx.fillStyle = haze; ctx.fillRect(0, hor - 70, w, 120);
  if (S.proj) drawSite(cx - side * w * 0.3, hor - h * 0.06, h * 0.15);      // the special project, away across the loop
  ctx.strokeStyle = css.joint; ctx.lineWidth = 2;
  for (let d = mod(-cam * S.dir, 5) * ZS; d < FAR; d += 5 * ZS) {
    if (d < NEAR) continue;
    ctx.globalAlpha = fog(d) * 0.7; line(P(-30, 0, d), P(30, 0, d));
  }
  for (let d = mod(-cam * S.dir, 10) * ZS; d < FAR; d += 10 * ZS) {
    if (d < 3) continue;
    ctx.globalAlpha = fog(d) * 0.5; line(P(-30, 7, d), P(30, 7, d));
  }
  ctx.globalAlpha = 1;
  quad([P(-0.78, 0, NEAR), P(0.78, 0, NEAR), P(0.78, 0, FAR), P(-0.78, 0, FAR)], css.haz);
  quad([P(-0.64, 0, NEAR), P(0.64, 0, NEAR), P(0.64, 0, FAR), P(-0.64, 0, FAR)], css.lane);
  // The picture on the side facing the lane, in upright slices: the canvas can't draw a picture in
  // perspective, but at one depth a slice is only scaled. z0 to z1 is the whole side, of which what is
  // nearer than `from` is behind the eye.
  const sideFace = (pic, x, z0, z1, from) => {
    const X = z => cx + f * x / z, lo = Math.max(0, Math.min(X(from), X(z1))), hi = Math.min(w, Math.max(X(from), X(z1)));
    const u = sx => Math.max(0, Math.min(1, (f * x / (sx - cx) - z0) / (z1 - z0))), n = Math.ceil((hi - lo) / 2);
    for (let i = 0; i < n; i++) {
      const a = lo + (hi - lo) * i / n, b = lo + (hi - lo) * (i + 1) / n, ua = Math.min(u(a), u(b)), ub = Math.max(u(a), u(b)), z = f * x / ((a + b) / 2 - cx);
      const sx = (x < 0 ? ua : 1 - ub) * pic, sw = (ub - ua) * pic, y = hor + f * (camH - TOP) / z;      // the picture's left is the side's left as you see it
      if (sw > 0) ctx.drawImage(faceCv, sx, 0, sw, pic, a, y, b - a, f * (TOP - FOOT) / z);
    }
  };
  // plots, far to near
  const here = sel(), mx1 = side * 2.6, mx2 = side * 4.6;
  const plots = S.slots.map((sl, si) => ({ sl, si, z: ahead(si * SPACING) })).filter(p => p.z < FAR).sort((a, b) => b.z - a.z);
  for (const { sl, si, z } of plots) {
    const m = sl.m, za = Math.max(NEAR, z - 1.5), zb = z + 1.5;
    if (sl.terrain) {
      ctx.globalAlpha = fog(z) * (sl.amount > 0 ? 0.45 : 0.15);
      quad([P(side * 2.3, 0, za), P(side * 7, 0, za), P(side * 7, 0, zb + 1.5), P(side * 2.3, 0, zb + 1.5)], ITEMS[sl.terrain].c);
    }
    ctx.globalAlpha = fog(z);
    if (m) {
      const edge = edgeOf(m), body = css.floor2, pic = facePic(sl, si, edge, f * (TOP - FOOT) / za * dpr);
      quad([P(mx1, 0, za), P(mx1, TOP, za), P(mx1, TOP, zb), P(mx1, 0, zb)], body);
      sideFace(pic, mx1, z - 1.5, zb, za);
      quad([P(mx1, 0, za), P(mx1, TOP, za), P(mx1, TOP, zb), P(mx1, 0, zb)], null, edge, 2);
      if (z - 1.5 > NEAR) {
        const a = P(mx1, TOP, za), b = P(mx2, FOOT, za);
        quad([P(mx1, 0, za), P(mx1, TOP, za), P(mx2, TOP, za), P(mx2, 0, za)], '#454d54');
        ctx.drawImage(faceCv, 0, 0, pic, pic, Math.min(a[0], b[0]), a[1], Math.abs(b[0] - a[0]), b[1] - a[1]);
        quad([P(mx1, 0, za), P(mx1, TOP, za), P(mx2, TOP, za), P(mx2, 0, za)], null, edge, 2);
        const fill = m.type === 'store' ? m.stock / storeCap(m) : !takesSpare(m) && m.state === 'working' ? m.prog : 0;
        if (fill > 0) {
          const to = mx2 + (mx1 - mx2) * fill;       // along the foot, under the picture, starting at the end the belt never hides
          ctx.globalAlpha = fog(z) * 0.6;
          quad([P(mx2, 0, za), P(mx2, FOOT, za), P(to, FOOT, za), P(to, 0, za)], m.type === 'store' ? css.haz : css.ok);
        }
      }
    } else {
      ctx.setLineDash([6, 6]);
      quad([P(mx1, 0, za), P(mx2, 0, za), P(mx2, 0, zb), P(mx1, 0, zb)], null, css.dim, 2);
      ctx.setLineDash([]);
    }
  }
  ctx.globalAlpha = 1;
  // belt, in front of the machines
  const x1 = side * 1.3, x2 = side * 2.1, bh = 0.75, C = S.belt.length, phase = S.beltT / BELT_DT, cell = SPACING / K;
  quad([P(x1, 0, NEAR), P(x1, bh, NEAR), P(x1, bh, FAR), P(x1, 0, FAR)], '#22272b');
  quad([P(x1, bh, NEAR), P(x2, bh, NEAR), P(x2, bh, FAR), P(x1, bh, FAR)], '#15181b');
  ctx.strokeStyle = '#2b3136'; ctx.lineWidth = 2;
  const onBelt = [];
  for (let i = 0; i < C; i++) {
    const zd = ahead((i + phase + 0.5) * cell);
    if (zd > NEAR && zd < FAR) { ctx.globalAlpha = fog(zd); line(P(x1, bh, zd), P(x2, bh, zd)); }
    lanes().forEach((b, l, all) => {
      if (b[i]) { const z = ahead((i + phase) * cell); if (z > 1 && z < FAR) onBelt.push([z, b[i], all.length > 2 ? 1.45 + 0.25 * l : all.length > 1 ? (l ? 1.9 : 1.5) : 1.7, all.length > 2 ? 0.075 : all.length > 1 ? 0.1 : 0.14]); }
    });
  }
  if (S.belt2) { ctx.globalAlpha = 1; ctx.strokeStyle = '#3a4148'; for (const x of S.belt3 ? [1.575, 1.825] : [1.7]) line(P(side * x, bh, NEAR), P(side * x, bh, FAR)); ctx.strokeStyle = '#2b3136'; }
  onBelt.sort((a, b) => b[0] - a[0]);
  for (const [z, it, x, k] of onBelt) {
    const s = Math.max(1.5, f * k / z), p = P(side * x, bh, z);
    ctx.globalAlpha = fog(z); drawItem(it, p[0], p[1] - s, s);
  }
  // signs over the plots
  for (const { sl, si, z } of plots) {
    const m = sl.m, on = si === here;
    if (z < 0.3 || (!m && !on && !sl.terrain)) continue;
    const sw = Math.min(f * 3.2 / z, w * 0.3), sh = sw * 0.28, c = P(mx1, 3.2, z);
    c[0] = Math.max(sw / 2 + 12, Math.min(w - sw / 2 - 12, c[0])); c[1] = Math.max(sh / 2 + 76, c[1]);
    const edge = on ? css.haz : m ? edgeOf(m) : css.joint;
    ctx.globalAlpha = on ? 1 : fog(z);
    ctx.strokeStyle = css.joint; ctx.lineWidth = Math.max(1, sw * 0.02); line(P(mx1, m ? TOP : 0, z), c);
    ctx.fillStyle = '#15181b'; ctx.fillRect(c[0] - sw / 2, c[1] - sh / 2, sw, sh);
    ctx.strokeStyle = edge; ctx.lineWidth = on ? 4 : 2; ctx.strokeRect(c[0] - sw / 2, c[1] - sh / 2, sw, sh);
    if (sw < 44) continue;
    const text = m ? SIGN[m.type] + (takesSpare(m) ? '' : m.type === 'store' ? ` ${m.stock}/${storeCap(m)}` : ' ' + (m.type === 'geo' ? depthOf(sl) : m.level)) : sl.terrain ? `${ITEMS[sl.terrain].name.toUpperCase()} ${sl.amount}` : 'EMPTY PLOT';
    const icon = m ? (m.type === 'hq' ? S.order.item : outOf(sl)) : null;
    ctx.fillStyle = css.ink; ctx.font = `${Math.max(8, sh * 0.5)}px ${css.display}`;
    ctx.fillText(text, c[0] + (icon ? sh * 0.3 : 0), c[1] + 1, sw - sh * (icon ? 1 : 0.4));
    if (icon) drawItem(icon, c[0] - sw / 2 + sh * 0.42, c[1], sh * 0.2);
  }
  ctx.globalAlpha = 1;
  // the belt card, in the top corner across the lane from the machines
  const rows = beltUse(cardPlot());
  if (rows.length) { const size = cardSize(rows); drawCard(rows, size, side < 0 ? w - size.w - 12 : 12, 76); }
  // the order, on a banner overhead
  const o = S.order, big = Math.max(18, Math.min(34, w / 30)), bw = Math.min(w * 0.5, 520);
  ctx.fillStyle = css.ink; ctx.font = `${big}px ${css.display}`;
  ctx.fillText(orderText(), cx, big * 0.95, w * 0.9);
  ctx.fillStyle = '#15181b'; ctx.fillRect(cx - bw / 2, big * 1.7, bw, 10);
  ctx.fillStyle = css.haz; ctx.fillRect(cx - bw / 2, big * 1.7, bw * Math.min(1, o.have / o.need), 10);
  ctx.font = `${big}px ${css.display}`;
  const mid = Math.max(bw, Math.min(w * 0.9, ctx.measureText(orderText()).width)) / 2;
  drawSky(w, mid); drawTicker(w, mid);
  if (ui.paused) {
    ctx.fillStyle = css.bad; ctx.font = `${big}px ${css.display}`;
    ctx.fillText(STOP_MSG.toUpperCase(), cx, hor + (h - hor) * 0.55, w * 0.9);
  }
}

/* ---------- belt charts ---------- */
// Two series, checked for colour-blind separation and contrast on the floor colour.
const MADE = '#519ced', USED = '#e76624';
function drawStats() {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = css.floor; ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.setLineDash([]);
  const st = stats(), hist = st.hist, n = hist.length, pad = 18;
  const ids = Object.keys(ITEMS).filter(i => S.order.idx >= unlockOf(i));
  const text = (t, x, y, font, color, align) => { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.fillText(t, x, y); };
  const head = `20px ${css.display}`, small = `400 14px ${css.body}`, body = `400 16px ${css.body}`, strong = `600 16px ${css.body}`;

  // what is on the belt right now, one bar per item
  const leftW = Math.max(250, Math.min(380, w * 0.28)), C = beltCells(), cnt = {}; let full = 0;
  for (const b of lanes()) for (const it of b) if (it) { cnt[it] = (cnt[it] || 0) + 1; full++; }
  const held = {}; for (const sl of S.slots) if (sl.m && sl.m.type === 'store' && sl.m.stock) held[sl.m.recipe] = (held[sl.m.recipe] || 0) + sl.m.stock;
  const quota = quotaNow(), top = Math.max(isFinite(quota) ? quota : 1, ...ids.map(i => cnt[i] || 0));
  text('ON THE BELT NOW', pad, 24, head, css.ink);
  text(`${full} of ${C} belt cells are full${S.belt3 ? ' (three lanes)' : S.belt2 ? ' (two lanes)' : ''}`, pad, 48, body, css.dim);
  const y0 = 92, rowH = Math.min(40, (h - y0 - 56) / ids.length), bx = pad + 128, bw = leftW - 128 - 34, bh = Math.min(18, rowH * 0.5);
  if (isFinite(quota)) {
    const qx = bx + bw * quota / top;
    ctx.strokeStyle = css.dim; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(qx, y0 - 8); ctx.lineTo(qx, y0 + rowH * ids.length - 6); ctx.stroke(); ctx.setLineDash([]);
    text(`machines stop adding at ${quota}`, Math.min(qx, pad + leftW - 4), y0 - 18, small, css.dim, 'right');
  } else text('belt limit off', pad + leftW - 4, y0 - 18, small, css.dim, 'right');
  ids.forEach((id, i) => {
    const y = y0 + rowH * i + rowH / 2 - 4, v = cnt[id] || 0;
    drawItem(id, pad + 8, y, 5.5); text(ITEMS[id].name, pad + 22, y + 1, body, css.dim);
    ctx.fillStyle = css.joint; ctx.fillRect(bx, y - 0.5, bw, 1);
    if (v) { ctx.fillStyle = '#93a7b8'; ctx.beginPath(); ctx.roundRect(bx, y - bh / 2, bw * v / top, bh, [0, 4, 4, 0]); ctx.fill(); }
    text(String(v), bx + bw * v / top + 8, y + 1, strong, css.ink);
    if (held[id]) text(`+${held[id]} stored`, bx + bw * v / top + 14 + ctx.measureText(String(v)).width, y + 1, small, css.dim);
  });
  const o = S.order;
  text(`Order ${o.idx + 1}: ${o.have} of ${o.need} ${pl(o.item)}`, pad, h - 34, body, css.ink);
  if (ui.paused) text(STOP_MSG, pad, h - 12, strong, css.bad);

  // made and used per minute, one small chart per item, all on the same scale
  const gx = pad + leftW + 26, gw = w - gx - pad;
  text('PUT ON AND TAKEN OFF, PER MINUTE', gx, 24, head, css.ink);
  let lx = gx; const ly = 48;
  for (const [c, label] of [[MADE, 'put on the belt (up)'], [USED, 'taken off the belt (down)']]) {
    ctx.fillStyle = c; ctx.fillRect(lx, ly - 5, 12, 10); text(label, lx + 24, ly + 1, body, css.dim);
    lx += 24 + ctx.measureText(label).width + 22;
  }
  text(`last ${KEEP * BUCKET / 60} minutes of walking, 30 seconds a step`, lx, ly + 1, small, css.dim);
  const cols = gw >= 720 ? 4 : 2, rows = Math.ceil((ids.length + 1) / cols), gy = 70, gap = 12;
  const cw = (gw - (cols - 1) * gap) / cols, ch = (h - gy - 10 - (rows - 1) * gap) / rows;
  let peak = 0;
  for (const b of hist) for (const id of ids) peak = Math.max(peak, (b.made[id] || 0), (b.used[id] || 0));
  const yMax = Math.max(4, Math.ceil(peak * 60 / BUCKET / 4) * 4), perMin = v => (v || 0) * 60 / BUCKET;
  ids.forEach((id, i) => {
    const x = gx + (i % cols) * (cw + gap), y = gy + Math.floor(i / cols) * (ch + gap);
    ctx.fillStyle = css.floor2; ctx.fillRect(x, y, cw, ch);
    const px = x + 34, py = y + 36, pw = cw - 34 - 14, ph = ch - 36 - 24;
    if (ph < 20) return;
    // bars either side of a zero line: put on the belt goes up, taken off goes down
    const mid = py + ph / 2, half = ph / 2, sw = pw / KEEP, bwid = Math.max(1, sw - Math.min(2, sw * 0.25));
    for (const f of [1, -1]) {
      ctx.fillStyle = css.joint; ctx.fillRect(px, mid - half * f, pw, 1);
      text(String(yMax), px - 6, mid - half * f + 1, small, css.dim, 'right');
    }
    text('0', px - 6, mid + 1, small, css.dim, 'right');
    text(`${KEEP * BUCKET / 60} min ago`, px, y + ch - 10, small, css.dim); text('now', px + pw, y + ch - 10, small, css.dim, 'right');
    const xi = k => px + sw * (KEEP - n + k);
    let show = n - 1, hover = false;
    if (ui.mx != null && ui.mx >= px - 4 && ui.mx <= px + pw + 4 && ui.my >= y && ui.my <= y + ch && n) {
      const k = Math.floor((ui.mx - px) / sw) - (KEEP - n);
      if (k >= 0 && k < n) { show = k; hover = true; ctx.fillStyle = css.joint; ctx.fillRect(xi(k), py, sw, ph); }
    }
    hist.forEach((b, k) => {
      const up = half * Math.min(1, perMin(b.made[id]) / yMax), dn = half * Math.min(1, perMin(b.used[id]) / yMax), bx2 = xi(k) + (sw - bwid) / 2;
      ctx.globalAlpha = hover && k !== show ? 0.55 : 1;
      if (up) { ctx.fillStyle = MADE; ctx.fillRect(bx2, mid - up, bwid, up); }
      if (dn) { ctx.fillStyle = USED; ctx.fillRect(bx2, mid, bwid, dn); }
    });
    ctx.globalAlpha = 1; ctx.fillStyle = css.dim; ctx.fillRect(px, mid - 0.5, pw, 1);
    drawItem(id, x + 14, y + 17, 5.5); text(ITEMS[id].name, x + 28, y + 18, strong, css.ink);
    if (n < 1) { text('Walk for a minute to fill this in.', px + pw / 2, py + ph / 2, small, css.dim, 'center'); return; }
    let rx = x + cw - 10;
    for (const [kind, c] of [['used', USED], ['made', MADE]]) {
      const t = String(perMin(hist[show][kind][id]));
      text(t, rx, y + 18, strong, css.ink, 'right'); rx -= ctx.measureText(t).width + 6;
      ctx.fillStyle = c; ctx.fillRect(rx - 12, y + 16, 12, 4); rx -= 22;
    }
    if (hover) text(`${((n - 1 - show) * BUCKET / 60).toFixed(1)} min ago`, rx, y + 18, small, css.dim, 'right');
  });

  // everything the depot has ever scrapped to keep the belt moving, one bar per item; the tile
  // takes whatever is left of the last row of the grid
  const si = ids.length, span = cols - si % cols, sx = gx + (si % cols) * (cw + gap), sy = gy + Math.floor(si / cols) * (ch + gap), tw = span * cw + (span - 1) * gap;
  ctx.fillStyle = css.floor2; ctx.fillRect(sx, sy, tw, ch);
  const by = S.scrapBy || {}, total = S.scrapped || 0, known = Object.values(by).reduce((a, v) => a + v, 0);
  const wide = tw >= 420, top0 = wide ? 36 : 54;                // a wide tile has room for its note beside the title
  const px = sx + 34, py = sy + top0, pw = tw - 34 - 14, ph = ch - top0 - 24, colW = pw / ids.length;
  let hov = -1;
  if (ph >= 20 && ui.mx != null && ui.mx >= px && ui.mx < px + pw && ui.my >= sy && ui.my <= sy + ch) hov = Math.floor((ui.mx - px) / colW);
  const num = String(hov < 0 ? total : by[ids[hov]] || 0);
  text(num, sx + tw - 10, sy + 18, strong, css.ink, 'right');
  const numW = ctx.measureText(num).width;
  ctx.font = strong; ctx.fillStyle = css.ink; ctx.textAlign = 'left';
  const ttl = hov < 0 ? 'Scrapped to stop jams, this game' : `${cap(ITEMS[ids[hov]].name)} scrapped`, ttlW = Math.min(ctx.measureText(ttl).width, tw - 34 - numW);
  ctx.fillText(ttl, sx + 14, sy + 18, tw - 34 - numW);
  ctx.font = small; ctx.fillStyle = unl().market ? css.dim : css.haz;
  const note = !unl().market ? `Markets unlock at ${MARKET_SCRAP} scrapped${unl().store ? '' : ', after warehouses'}`
    : total > known ? `${total - known} from before this was counted by item` : 'Overflow the depot threw away';
  if (wide) ctx.fillText(note, sx + 14 + ttlW + 16, sy + 19, tw - 34 - numW - ttlW - 26); else ctx.fillText(note, sx + 14, sy + 38, tw - 28);
  if (ph >= 20) {
    const top2 = Math.max(4, Math.ceil(Math.max(0, ...ids.map(id => by[id] || 0)) / 4) * 4), bwid = Math.max(2, Math.min(30, colW * 0.7));
    ctx.fillStyle = css.joint; ctx.fillRect(px, py, pw, 1);
    text(String(top2), px - 6, py + 1, small, css.dim, 'right'); text('0', px - 6, py + ph, small, css.dim, 'right');
    if (hov >= 0) { ctx.fillStyle = css.joint; ctx.fillRect(px + colW * hov, py, colW, ph); }
    ids.forEach((id, k) => {
      const v = by[id] || 0, x = px + colW * (k + 0.5), bh2 = ph * v / top2;
      ctx.globalAlpha = hov >= 0 && k !== hov ? 0.55 : 1;
      if (v) { ctx.fillStyle = css.haz; ctx.fillRect(x - bwid / 2, py + ph - bh2, bwid, bh2); }
      ctx.globalAlpha = 1;
      if (v && colW >= 30 && ph >= 40 && bh2 < ph - 16) text(String(v), x, py + ph - bh2 - 9, small, css.dim, 'center');
      drawItem(id, x, sy + ch - 12, Math.min(5.5, colW * 0.38));
    });
    ctx.fillStyle = css.dim; ctx.fillRect(px, py + ph - 0.5, pw, 1);
    if (!total) text('Nothing scrapped yet.', px + pw / 2, py + ph / 2, small, css.dim, 'center');
  }
}

/* ---------- tech tree ---------- */
// What is made from what, and which order has to be filled before each step opens up.
// [column, row] for each item; rows run 0 to 4. Placed so no arrow passes behind a box.
const TECH_POS = { cuore: [0, 0], cuplate: [1, 0], wire: [2, 0], ore: [0, 1], plate: [1, 1], circuit: [3, 1], gear: [2, 2], steel: [2, 3], coal: [6, 0],
  stone: [0, 4], brick: [1, 4], motor: [4, 1.5], furnace: [3, 3.5], engine: [5, 2.25], generator: [6, 2.9], drill: [7, 1.5] };
const TECH_COLS = 1 + Math.max(...Object.values(TECH_POS).map(q => q[0]));
function drawTech() {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = css.floor; ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.setLineDash([]);
  const text = (t, x, y, font, color, align, maxW) => { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.fillText(t, x, y, maxW); };
  const head = `20px ${css.display}`, small = `400 14px ${css.body}`, body = `400 16px ${css.body}`, strong = `600 16px ${css.body}`;
  const box = (x, y, bw, bh, edge, dashed) => {
    ctx.fillStyle = css.floor2; ctx.fillRect(x, y, bw, bh);
    ctx.setLineDash(dashed ? [5, 5] : []); ctx.strokeStyle = edge; ctx.lineWidth = 2; ctx.strokeRect(x, y, bw, bh); ctx.setLineDash([]);
  };
  const idx = S.order.idx, pad = 18, gap = 10, open = i => idx >= unlockOf(i);
  text('TECH TREE', pad, 24, head, css.ink);
  text(idx < ORDERS.length ? `Filling an order opens the next step. You are on order ${idx + 1} of the first ${ORDERS.length}. A number on an arrow is how many are needed.`
    : 'Everything is unlocked. Orders now repeat from gears up to mining drills, and grow each round. A number on an arrow is how many are needed.', pad, 48, body, css.dim, 'left', w - 2 * pad);
  if (ui.paused) text(STOP_MSG, w - pad, 24, strong, css.bad, 'right');

  // the scripted orders and what each one opens, in two rows
  const per = Math.ceil(ORDERS.length / 2), oy = 66, oh = 46, ow = (w - 2 * pad - (per - 1) * gap) / per, orows = Math.ceil(ORDERS.length / per);
  ORDERS.forEach((o, i) => {
    const x = pad + (i % per) * (ow + gap), y = oy + Math.floor(i / per) * (oh + 8), done = idx > i, cur = idx === i;
    box(x, y, ow, oh, done ? css.ok : cur ? css.haz : css.joint, !done && !cur);
    drawItem(o.item, x + 14, y + 14, 5.5);
    text(`Order ${i + 1}: ${o.need} ${pl(o.item)}`, x + 28, y + 15, strong, done || cur ? css.ink : css.dim, 'left', ow - 28 - 58);
    text(done ? 'filled' : cur ? `${S.order.have} / ${o.need}` : '', x + ow - 8, y + 15, small, done ? css.ok : css.haz, 'right');
    const opens = Object.keys(ITEMS).filter(r => RECIPES[r] && unlockOf(r) === i + 1).map(pl);
    for (const t in POWER_UNLOCK) if (POWER_UNLOCK[t] === i + 1) opens.push(plural(t, 2));
    if (unlockOf('gear') === i + 1) opens.push('assemblers'); if (unlockOf('steel') === i + 1) opens.push('steel mills'); if (i === ORDERS.length - 1) opens.push('endless orders');
    if (opens.length) text('Opens ' + opens.join(', '), x + 10, y + 33, small, css.dim, 'left', ow - 18);
  });

  // what is made from what
  const bh = 46, by = h - 2 * bh - 18, gy = oy + orows * (oh + 8) + 8, gh = by - 12 - gy;
  const nh = Math.max(34, Math.min(50, gh / 5.6)), colW = (w - 2 * pad) / TECH_COLS, nw = Math.min(210, colW - 22);
  const cx = i => pad + colW * (TECH_POS[i][0] + 0.5), cy = i => gy + nh / 2 + Math.max(0, gh - nh) * TECH_POS[i][1] / 4;
  const badges = [];                               // how many are needed, on a disc at the arrowhead, drawn over the boxes
  for (const r in RECIPES) for (const i in RECIPES[r].in) {
    const x1 = cx(i) + nw / 2, y1 = cy(i), x2 = cx(r) - nw / 2, y2 = cy(r), n = RECIPES[r].in[i];
    ctx.strokeStyle = open(r) ? css.dim : css.joint; ctx.lineWidth = 2; ctx.setLineDash(open(r) ? [] : [5, 5]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
    const a = Math.atan2(y2 - y1, x2 - x1);
    ctx.fillStyle = open(r) ? css.dim : css.joint; ctx.beginPath(); ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - 9 * Math.cos(a - 0.45), y2 - 9 * Math.sin(a - 0.45)); ctx.lineTo(x2 - 9 * Math.cos(a + 0.45), y2 - 9 * Math.sin(a + 0.45)); ctx.fill();
    if (n > 1) badges.push([x2 - 11 * Math.cos(a), y2 - 11 * Math.sin(a), n, open(r)]);
  }
  for (const i in TECH_POS) {
    const x = cx(i) - nw / 2, y = cy(i) - nh / 2, ok = open(i), r = RECIPES[i], u = unlockOf(i);
    box(x, y, nw, nh, ok ? css.ok : u === idx + 1 ? css.haz : css.joint, !ok);
    ctx.globalAlpha = ok ? 1 : 0.45; drawItem(i, x + 16, y + nh / 2, 7); ctx.globalAlpha = 1;
    text(cap(ITEMS[i].name), x + 32, y + nh / 2 - 9, strong, ok ? css.ink : css.dim, 'left', nw - 40);
    const how = r ? `${cap(TYPE[r.by])}, ${r.time} s${r.n > 1 ? ', makes ' + r.n : ''}` : i === 'coal' ? 'Mine it. Fuel for machines and plants' : 'Mine on a deposit';
    text(ok ? how : `${r ? cap(TYPE[r.by]) : 'Mine'}, after order ${u}`, x + 32, y + nh / 2 + 10, small, ok ? css.dim : u === idx + 1 ? css.haz : css.dim, 'left', nw - 40);
  }
  for (const [bx, by2, n, on] of badges) {
    ctx.fillStyle = css.floor; ctx.strokeStyle = on ? css.dim : css.joint; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(bx, by2, 8.5, 0, 7); ctx.fill(); ctx.stroke();
    text(String(n), bx, by2 + 1, `600 13px ${css.body}`, on ? css.ink : css.dim, 'center');
  }

  // buildings
  const u = unl(), madeBy = b => Object.keys(RECIPES).filter(r => RECIPES[r].by === b), openOf = b => `${madeBy(b).filter(open).length} of ${madeBy(b).length} products open`;
  const B = [['Mine', COST.mine, true, 'On an ore or stone deposit'], ['Smelter', COST.smelter, true, openOf('smelter')],
    ['Assembler', COST.assembler, open('gear'), openOf('assembler'), `After order ${unlockOf('gear')}`, idx + 1 === unlockOf('gear')],
    ['Steel mill', COST.mill, open('steel'), '2 iron plates make a steel bar', `After order ${unlockOf('steel')}`, idx + 1 === unlockOf('steel')],
    ['Warehouse', COST.store, u.store, `Stores one item, ${STORE_PER_LEVEL} a level`, 'When the belt limit holds up a smelter or assembler', true],
    ['Market', COST.market, u.market, 'Sells one item at half value', `${u.store ? 'When' : 'After warehouses, when'} the depot has scrapped ${MARKET_SCRAP} items (now ${S.scrapped || 0})`, u.store],
    ...[['plant', 'Coal power plant', `Coal into up to ${PLANT_KW} kW`], ['battery', 'Battery', `Stores ${BAT_KJ} kJ a level`],
      ['solar', 'Solar panel', `Up to ${SOLAR_KW} kW in daylight`], ['wind', 'Windmill', `Up to ${WIND_KW} kW, with the wind`]]
      .map(([t, name, note]) => [name, COST[t], idx >= POWER_UNLOCK[t], note, `After order ${POWER_UNLOCK[t]}`, idx + 1 === POWER_UNLOCK[t]]),
    ['Geothermal generator', COST.geo, true, `${GEO_KW} kW per time a deposit is deepened`],
    ['Stock exchange', COST.exchange, idx >= PROJ_UNLOCK, `Trades ${STOCK_N[1]}, ${STOCK_N[2]}, then ${STOCK_N[3]} stocks`, `After order ${PROJ_UNLOCK}`, idx + 1 === PROJ_UNLOCK],
    ['Special Project Area', COST.space, idx >= PROJ_UNLOCK, 'For something big', `After order ${PROJ_UNLOCK}`, idx + 1 === PROJ_UNLOCK]];
  const bw5 = (w - 2 * pad - 6 * gap) / 7;
  B.forEach(([name, cost, ok, note, need, next], i) => {
    const x = pad + (i % 7) * (bw5 + gap), y = by + Math.floor(i / 7) * (bh + 8);
    box(x, y, bw5, bh, ok ? css.ok : next ? css.haz : css.joint, !ok);
    text(`${name}  $${cost}`, x + 10, y + 15, strong, ok ? css.ink : css.dim, 'left', bw5 - 18);
    text(ok ? note : need, x + 10, y + 33, small, ok || !next ? css.dim : css.haz, 'left', bw5 - 18);
  });
}

/* ---------- power page (E) ----------
   Left: every building on a wire, network by network, with what it makes or uses now and over
   the last minute or so. Right: power made and used over the last 20 minutes of walking, by
   source, in the same up-and-down bars as the production charts. */
const PGEN = [['g:plant', 'Coal plants', '#e0874f'], ['g:solar', 'Solar', '#f4c531'], ['g:wind', 'Wind', '#5ab4e5'], ['g:geo', 'Geothermal', '#e36bae'], ['g:battery', 'From batteries', '#74d391']];
const PUSE = [['u:smelter', 'Smelters', '#d9534f'], ['u:mill', 'Steel mills', '#8ecae6'], ['u:assembler', 'Assemblers', '#c9a0f2'], ['u:battery', 'Into batteries', '#4f9a6a'], ['u:hq', 'To the depot', '#b8bec6'], ['u:beam', 'Special project', '#4fd1c5']];
function drawPower() {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = css.floor; ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.setLineDash([]);
  const text = (t, x, y, font, color, align, maxW) => { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.fillText(t, x, y, maxW); };
  const head = `20px ${css.display}`, small = `400 14px ${css.body}`, body = `400 16px ${css.body}`, strong = `600 16px ${css.body}`, pad = 18, kw = v => Math.round(v || 0);

  // buildings on wires, by network
  const leftW = Math.max(300, Math.min(440, w * 0.34)), net = nets(), byNet = new Map();
  S.slots.forEach((sl, si) => { const m = sl.m; if (m && m.on && (crafts(m) || isGen(m) || takesSpare(m))) { if (!byNet.has(net[si])) byNet.set(net[si], []); byNet.get(net[si]).push(si); } });
  text('POWER NOW', pad, 24, head, css.ink);
  text(`Sun ${Math.round(sunNow(S.t) * 100)}%   Wind ${Math.round(windNow(S.t) * 100)}%`, pad + leftW, 24, body, css.dim, 'right');
  const burners = S.slots.filter(sl => burnsCoal(sl.m)).length;
  text(burners ? `${burners} machine${burners === 1 ? '' : 's'} off the wire, burning coal` : 'No machines are burning coal', pad, 48, body, css.dim, 'left', leftW);
  let y = 76; const rowH = 22, bottom = h - 36, scale = Math.max(100, ...S.slots.map(sl => Math.abs(sl.m && sl.m.on ? sl.m.kw || 0 : 0)));
  if (!byNet.size) {
    text('Nothing is on a wire yet.', pad, y + 4, strong, css.ink);
    const tips = [`A coal power plant opens at order ${POWER_UNLOCK.plant + 1}. Build one on an empty plot (More, then Power).`,
      'Lay wires from it to the machines with L as you pass each plot,', 'then press C at each machine to run it on power instead of coal.'];
    tips.forEach((t, i) => text(t, pad, y + 30 + i * 22, small, css.dim, 'left', leftW));
  }
  let k = 0; const nets2 = [...byNet.values()];
  for (const plots of nets2) {
    if (y > bottom - rowH * 2) break;
    k++;
    const ms = plots.map(si => S.slots[si].m), made = ms.reduce((a, m) => a + Math.max(0, m.kw || 0), 0), used = ms.reduce((a, m) => a - Math.min(0, m.kw || 0), 0);
    const bats = ms.filter(m => m.type === 'battery'), st = bats.reduce((a, m) => a + (m.store || 0), 0), capb = bats.reduce((a, m) => a + batCap(m), 0);
    const short = ms.some(m => m.state === 'nopower');
    text(`Wire ${k}: making ${kw(made)} kW, using ${kw(used)} kW${capb ? `, batteries ${Math.round(100 * st / capb)}%` : ''}`, pad, y, strong, short ? css.bad : css.ink, 'left', leftW);
    y += rowH + 2;
    for (const si of plots) {
      if (y > bottom - rowH) { text(`and more on this wire`, pad + 12, y, small, css.dim); y += rowH; break; }
      const m = S.slots[si].m, v = m.kw || 0, name = `Plot ${si + 1} ${TYPE[m.type]}${crafts(m) ? ', ' + pl(m.recipe) : ''}`;
      const bx = pad + leftW * 0.56, bw = leftW * 0.3, mid = bx + bw / 2;
      text(name, pad + 12, y, small, m.state === 'nopower' ? css.bad : css.dim, 'left', bx - pad - 18);
      ctx.fillStyle = css.joint; ctx.fillRect(mid, y - 7, 1, 14);
      if (Math.abs(v) > 0.5) { ctx.fillStyle = v > 0 ? css.ok : '#d9534f'; const L2 = bw / 2 * Math.min(1, Math.abs(v) / scale); ctx.fillRect(v > 0 ? mid : mid - L2, y - 5, L2, 10); }
      text(`${v > 0.5 ? '+' : ''}${kw(v)}`, pad + leftW, y, strong, css.ink, 'right');
      text(`avg ${kw(m.kwA)}`, pad + leftW + 6, y, small, css.dim, 'left');
      y += rowH;
    }
    y += 8;
  }
  if (nets2.length > k) text(`${nets2.length - k} more wire${nets2.length - k === 1 ? '' : 's'} not shown`, pad, Math.min(y, bottom), small, css.dim);
  text('kW now, + making, - using; avg is about the last minute', pad, h - 34, small, css.dim, 'left', leftW);
  if (ui.paused) text(STOP_MSG, pad, h - 12, strong, css.bad);

  // over time
  const gx = pad + leftW + 70, gw = w - gx - pad, pst = pstats(), hist = pst.hist, n = hist.length;
  text('POWER MADE AND USED', gx, 24, head, css.ink);
  text(`average kW over each 30 seconds, last ${KEEP * BUCKET / 60} minutes of walking`, gx, 48, small, css.dim, 'left', gw);
  const avg = (b, key) => (b[key] || 0) / BUCKET;
  const tot = (b, list) => list.reduce((a, [key]) => a + avg(b, key), 0);
  let peak = 0; for (const b of hist) peak = Math.max(peak, tot(b, PGEN), tot(b, PUSE));
  const yMax = Math.max(50, Math.ceil(peak / 50) * 50);
  const px = gx + 46, py = 84, pw = gw - 46 - 10, ph = h - py - 120, midY = py + ph / 2, half = ph / 2, sw = pw / KEEP, bwid = Math.max(1, sw - Math.min(2, sw * 0.25));
  if (ph < 60) return;
  ctx.fillStyle = css.floor2; ctx.fillRect(gx, py - 14, gw, ph + 28);
  for (const f of [1, -1]) { ctx.fillStyle = css.joint; ctx.fillRect(px, midY - half * f, pw, 1); text(String(yMax), px - 6, midY - half * f, small, css.dim, 'right'); }
  text('0', px - 6, midY, small, css.dim, 'right');
  text('made', px - 6, midY - half / 2, small, css.dim, 'right'); text('used', px - 6, midY + half / 2, small, css.dim, 'right');
  const xi = q => px + sw * (KEEP - n + q);
  let show = n - 1, hover = false;
  if (ui.mx != null && ui.mx >= px && ui.mx <= px + pw && ui.my >= py - 14 && ui.my <= py + ph + 14 && n) {
    const q = Math.floor((ui.mx - px) / sw) - (KEEP - n);
    if (q >= 0 && q < n) { show = q; hover = true; ctx.fillStyle = css.joint; ctx.fillRect(xi(q), py, sw, ph); }
  }
  hist.forEach((b, q) => {
    const bx2 = xi(q) + (sw - bwid) / 2; ctx.globalAlpha = hover && q !== show ? 0.55 : 1;
    let up = 0; for (const [key, , c] of PGEN) { const v = half * avg(b, key) / yMax; if (v > 0) { ctx.fillStyle = c; ctx.fillRect(bx2, midY - up - v, bwid, v); up += v; } }
    let dn = 0; for (const [key, , c] of PUSE) { const v = half * avg(b, key) / yMax; if (v > 0) { ctx.fillStyle = c; ctx.fillRect(bx2, midY + dn, bwid, v); dn += v; } }
  });
  ctx.globalAlpha = 1; ctx.fillStyle = css.dim; ctx.fillRect(px, midY - 0.5, pw, 1);
  text(`${KEEP * BUCKET / 60} min ago`, px, py + ph + 6, small, css.dim); text('now', px + pw, py + ph + 6, small, css.dim, 'right');
  if (!n) text('Walk for half a minute to fill this in.', px + pw / 2, midY - 20, small, css.dim, 'center');
  // legend, with the values for the step under the mouse (or the latest one)
  const lb = n ? hist[show] : {}, ly = py + ph + 34, colW2 = gw / PUSE.length;
  [PGEN, PUSE].forEach((list, r) => list.forEach(([key, label, c], i) => {
    const x = gx + i * colW2, yy = ly + r * 24;
    ctx.fillStyle = c; ctx.fillRect(x, yy - 6, 12, 12);
    text(`${label} ${n ? kw(avg(lb, key)) + ' kW' : ''}`, x + 18, yy, small, css.dim, 'left', colW2 - 24);
  }));
  if (hover) text(`${((n - 1 - show) * BUCKET / 60).toFixed(1)} min ago`, gx + gw - 8, py - 2, small, css.ink, 'right');
}

/* ---------- investments page (I) ----------
   A tile for each stock the exchange lists, and any other you hold: the shares you have, the average price
   paid, the price now and what the stock has made or lost you in all (the gain on the shares held plus what
   past sales of it made), over a chart of its price with a mark wherever you bought shares you still hold. */
function holdings() {
  const k = S.stk; if (!k) return { rows: [], gone: 0, worth: 0, paid: 0, total: 0 };
  const won = i => k.won ? k.won[i] : 0, ids = STOCKS.map((_, i) => i), rows = ids.filter(i => k.own[i] > 0).map(i => {
    const worth = stockWorth(i), open = worth - k.paid[i];
    return { i, own: k.own[i], avg: k.paid[i] / k.own[i], px: k.px[i], worth, open, won: won(i), total: open + won(i) };
  });
  const sum = f => rows.reduce((n, r) => n + f(r), 0), gone = ids.filter(i => !k.own[i]).reduce((n, i) => n + won(i), 0);
  return { rows, gone, worth: sum(r => r.worth), open: sum(r => r.open), won: sum(r => r.won) + gone, total: sum(r => r.total) + gone };
}
const gain = v => { const n = Math.round(v); return (n > 0 ? '+' : n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US'); };
// The grid for n tiles in a w by h space that gives them the best room for a chart.
function investCols(n, w, h, gap) {
  let best = 1, top = -1;
  for (let c = 1; c <= Math.min(n, 5); c++) {
    const r = Math.ceil(n / c), cw = (w - (c - 1) * gap) / c, ch = (h - (r - 1) * gap) / r, room = Math.min(cw / 1.7, ch) * (cw < 220 ? 0.3 : 1);
    if (room > top) { top = room; best = c; }
  }
  return best;
}
const CHART_MIN = 20, PRICE_C = '#5ab4e5';      // a chart goes back 20 minutes, or further to take in every purchase
function drawInvest() {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = css.floor; ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.setLineDash([]);
  const text = (t, x, y, font, color, align, maxW) => { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.fillText(t, x, y, maxW); };
  const wide = t => ctx.measureText(t).width, tone = v => Math.round(v) > 0 ? css.ok : Math.round(v) < 0 ? css.bad : css.dim;
  const pad = 18, small = `400 14px ${css.body}`, body = `400 16px ${css.body}`, strong = `600 16px ${css.body}`;
  text('INVESTMENTS', pad, 24, `20px ${css.display}`, css.ink); let tx = pad + wide('INVESTMENTS') + 28;
  if (ui.paused) text(STOP_MSG, w - pad, 24, strong, css.bad, 'right', w * 0.3);
  const k = S.stk, listed = stockList(), ids = STOCKS.map((_, i) => i).filter(i => listed.includes(i) || (k && k.own[i] > 0));
  if (!ids.length) {
    text(k ? 'Build a stock exchange to trade again.' : `Shares are traded at a stock exchange, which opens at order ${PROJ_UNLOCK + 1}.`, w / 2, h / 2, `600 18px ${css.body}`, css.dim, 'center', w - 2 * pad);
    return;
  }
  const H = holdings(), by = {}; H.rows.forEach(r => { by[r.i] = r; });
  for (const [t, v, c] of [['Shares worth', money(H.worth), css.ink], ['Total P&L', gain(H.total), tone(H.total)]]) {
    text(t, tx, 25, body, css.dim); tx += wide(t) + 8; text(v, tx, 25, strong, c); tx += wide(v) + 24;
  }
  const key = h >= 330, gy = key ? 66 : 44, room = h - gy - 10;
  if (key) {
    ctx.fillStyle = css.haz; ctx.beginPath(); ctx.arc(pad + 6, 48, 5, 0, 7); ctx.fill(); text('where you bought shares you hold', pad + 20, 49, small, css.dim); const x = pad + 20 + wide('where you bought shares you hold') + 22;
    ctx.strokeStyle = css.haz; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(x, 48); ctx.lineTo(x + 24, 48); ctx.stroke(); ctx.setLineDash([]); text('average price paid', x + 32, 49, small, css.dim);
  }
  const all = stockHist(), n = k.n, grid = (c, g) => { const rows = Math.ceil(ids.length / c); return { cols: c, gap: g, ch: (room - (rows - 1) * g) / rows }; };
  // tiles too short to have the chart under the figures have it beside them, without its scale
  let G = grid(investCols(ids.length, w - 2 * pad, room, 12), 12); const flat = G.ch < 84; if (flat) G = grid(Math.max(1, Math.min(4, Math.floor((w - 2 * pad) / 330))), 6);
  const { cols, gap, ch } = G;
  ids.forEach((i, t) => {
    // the last row's tiles widen to fill it
    const row = Math.floor(t / cols), inRow = Math.min(cols, ids.length - row * cols), cw = (w - 2 * pad - (inRow - 1) * gap) / inRow, x = pad + (t % cols) * (cw + gap), y = gy + row * (ch + gap);
    const r = by[i], won = k.won ? k.won[i] : 0, d = stockWay(i), tint = stockTone(i), lots = (k.lots && k.lots[i]) || [];
    ctx.fillStyle = css.floor2; ctx.fillRect(x, y, cw, ch);
    const fw = flat ? 215 : cw, y1 = flat ? y + ch / 2 - 9 : y + 16, y2 = flat ? y + ch / 2 + 10 : y + 36;      // the figures' width, and their two lines
    // its name and price, then what you hold of it
    const px$ = stockPx(k.px[i]) + (d > 0 ? ' \u25b2' : d < 0 ? ' \u25bc' : ''); text(px$, x + fw - 10, y1, strong, tint > 0 ? css.ok : tint < 0 ? css.bad : css.dim, 'right'); const pw$ = wide(px$);
    text(STOCKS[i][0], x + 10, y1, strong, r ? css.haz : css.ink); const nw = wide(STOCKS[i][0]);
    if (!flat) text(STOCKS[i][1], x + 18 + nw, y1 + 1, small, css.dim, 'left', fw - 38 - nw - pw$);
    const tot = r ? r.total : won, pl$ = r || Math.round(won) ? `P&L ${gain(tot)}` : ''; text(pl$, x + fw - 10, y2, strong, tone(tot), 'right'); const plW = wide(pl$);
    const own = !r ? 'None held' : `${r.own.toLocaleString('en-US')} at avg ${stockPx(r.avg)}`, more = r ? `${own}, worth ${money(r.worth)}` : own;
    ctx.font = small; text(wide(more) <= fw - 30 - plW ? more : own, x + 10, y2 + 1, small, r ? css.ink : css.dim, 'left', fw - 30 - plW);
    // the chart, on its own price scale
    const foot = !flat && ch >= 118 ? 20 : 8, px = x + (flat ? fw + 4 : 50), py = y + (flat ? 7 : 54), pw = x + cw - 14 - px, ph = y + ch - foot - py; if (ph < 8 || pw < 20) return;
    if (n < 1) { text('Walk to fill this in.', x + cw / 2, py + ph / 2, small, css.dim, 'center'); return; }
    const from = Math.max(0, Math.min(n - CHART_MIN * 60 / STOCK_STEP, ...lots.map(q => q[0]))), span = n - from, line = all[i], fix = k.px[i] / line[n], at = q => line[q] * fix;
    let lo = Infinity, hi = 0; for (let q = from; q <= n; q++) { lo = Math.min(lo, at(q)); hi = Math.max(hi, at(q)); }
    if (r) { lo = Math.min(lo, r.avg); hi = Math.max(hi, r.avg); }
    const air = Math.max((hi - lo) * 0.06, hi * 0.002); lo -= air; hi += air;
    const xi = q => px + pw * (q - from) / span, yi = v => py + ph * (hi - v) / (hi - lo);
    for (const v of [hi, lo]) { ctx.fillStyle = css.joint; ctx.fillRect(px, yi(v) - 0.5, pw, 1); if (!flat) text(stockPx(v), px - 6, yi(v) + (v === hi ? 3 : -3), small, css.dim, 'right', 42); }
    if (foot === 20) { const m = span * STOCK_STEP / 60; text(m >= 1 ? `${Math.round(m)} min ago` : `${Math.round(m * 60)} s ago`, px, y + ch - 10, small, css.dim); text('now', px + pw, y + ch - 10, small, css.dim, 'right'); }
    if (r) { ctx.strokeStyle = css.haz; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(px, yi(r.avg)); ctx.lineTo(px + pw, yi(r.avg)); ctx.stroke(); ctx.setLineDash([]); }
    const skip = Math.max(1, Math.floor(span / pw)); ctx.strokeStyle = PRICE_C; ctx.lineWidth = 2; ctx.beginPath();
    for (let q = from; q < n; q += skip) ctx.lineTo(xi(q), yi(at(q))); ctx.lineTo(xi(n), yi(at(n))); ctx.stroke();
    for (const [q, , v] of lots) { ctx.fillStyle = css.haz; ctx.strokeStyle = '#14171a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(xi(q), Math.max(py, Math.min(py + ph, yi(v))), 5, 0, 7); ctx.fill(); ctx.stroke(); }
    // how many shares each purchase was, where there is room to say so
    const said = []; if (ph >= 50) for (const [q, c, v] of [...lots].reverse()) {
      const s = `+${Math.round(c).toLocaleString('en-US')}`; ctx.font = `600 14px ${css.body}`; const sw = wide(s), sx = Math.max(px, Math.min(px + pw - sw, xi(q) - sw / 2)), sy = yi(v) - 14 < py + 6 ? yi(v) + 15 : yi(v) - 14;
      const box = { x: sx - 3, y: sy - 8, w: sw + 6, h: 16 }; if (said.some(b => hits(b, box)) || lots.some(b => b[0] !== q && hits(box, { x: xi(b[0]) - 6, y: yi(b[2]) - 6, w: 12, h: 12 }))) continue; said.push(box);
      ctx.fillStyle = 'rgba(21,24,27,.8)'; ctx.fillRect(box.x, box.y, box.w, box.h); text(s, sx, sy + 1, `600 14px ${css.body}`, css.haz);
    }
    // under the mouse: the price then, or the purchase there
    if (ui.mx != null && ui.mx >= px - 4 && ui.mx <= px + pw + 4 && ui.my >= y && ui.my <= y + ch) {
      const q = Math.max(from, Math.min(n, Math.round(from + span * (ui.mx - px) / pw))), lot = lots.find(b => Math.abs(xi(b[0]) - ui.mx) <= 6), qq = lot ? lot[0] : q, ago = (n - qq) * STOCK_STEP / 60;
      const s = `${lot ? `Bought at ${stockPx(lot[2])}` : stockPx(at(q))}, ${ago.toFixed(1)} min ago`; ctx.fillStyle = css.ink; ctx.fillRect(xi(qq) - 0.5, py, 1, ph);
      ctx.font = strong; const sw = wide(s), sx = Math.max(px, Math.min(px + pw - sw, xi(qq) - sw / 2)); ctx.fillStyle = '#15181b'; ctx.fillRect(sx - 5, py + ph - 20, sw + 10, 20); text(s, sx, py + ph - 9, strong, css.ink);
    }
  });
}

/* ---------- achievements page ---------- */
function drawGoals() {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = css.floor; ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = 'middle'; ctx.setLineDash([]);
  const text = (t, x, y, font, color, align, maxW) => { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.fillText(t, x, y, maxW); };
  const pad = 18, gap = 10, top = 48, cols = w < 700 ? 2 : w < 1300 ? 3 : 4, rows = Math.ceil(ACH.length / cols);
  const cw = (w - 2 * pad - (cols - 1) * gap) / cols, ch = Math.min(92, (h - top - 12 - (rows - 1) * gap) / rows), k = Math.min(1, ch / 76);
  text(player ? `ACHIEVEMENTS   ${achCount()} / ${ACH.length}` : 'ACHIEVEMENTS', pad, 26, `20px ${css.display}`, css.ink);
  if (!player) text(ONLINE ? 'Sign in to earn these. The link is at the top right.' : 'These are earned with an account at treador.io.', w / 2, 26, `600 16px ${css.body}`, css.haz, 'center', w * 0.5);
  if (player && S.sped) text('Off in this game: it has been run at 4 times speed.', w - pad, 26, `600 16px ${css.body}`, css.haz, 'right', w * 0.5);
  else if (ui.paused && player) text(STOP_MSG, w - pad, 26, `600 16px ${css.body}`, css.bad, 'right', w * 0.5);
  ACH.forEach((a, i) => {
    const x = pad + Math.floor(i / rows) * (cw + gap), y = top + (i % rows) * (ch + gap), at = player && player.ach[a.id], done = at != null, lost = !done && (S.sped || achLost(a));
    const need = achNeed(a), have = Math.min(need, a.have()), fmt = a.fmt || String, ix = x + 14, iw = cw - 28;
    ctx.fillStyle = css.floor2; ctx.fillRect(x, y, cw, ch);
    ctx.fillStyle = done ? css.haz : css.joint; ctx.fillRect(x, y, 5, ch);
    const note = done ? `Earned ${new Date(at).toLocaleDateString()}` : !player ? '' : lost ? (S.sped ? 'Off in this game' : 'Already met when imported') : `${fmt(have)} / ${fmt(need)}`, nf = `600 ${Math.round(15 * k)}px ${css.body}`;
    ctx.font = nf; const nw = ctx.measureText(note).width;
    text(note, x + cw - 14, y + ch * 0.27, nf, done ? css.haz : css.dim, 'right');
    text(a.name, ix, y + ch * 0.27, `600 ${Math.round(19 * k)}px ${css.body}`, css.ink, 'left', iw - nw - 10);
    text(a.what, ix, y + ch * 0.58, `400 ${Math.round(16 * k)}px ${css.body}`, css.dim, 'left', iw);
    ctx.fillStyle = '#15181b'; ctx.fillRect(ix, y + ch * 0.82, iw, 5);
    ctx.fillStyle = done ? css.haz : css.ok; ctx.fillRect(ix, y + ch * 0.82, iw * (done ? 1 : player && !lost ? Math.max(0, have / need) : 0), 5);
  });
}

/* ---------- page ---------- */
const $ = id => document.getElementById(id), last = {};
function put(id, html) { if (last[id] !== html) { last[id] = html; $(id).innerHTML = html; } }
function eta(sec) { const s = Math.round(sec); return s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`; }
function render() {
  const s = sel(); if (s !== ui.lastSel) { ui.lastSel = s; ui.sub = null; }
  put('sCredits', '$' + S.credits); put('ticks', ui.strip ? stripHtml() : '');
  put('sSession', (ui.session / 1609.344).toFixed(2) + ' mi');
  put('sTotal', (S.walked / 1609.344).toFixed(1) + ' mi');
  put('bldBtn', (ui.bld != null ? 'Hide buildings' : 'Buildings') + ' <kbd>B</kbd>');
  put('statsBtn', (S.view === 'stats' ? 'Hide production charts' : 'Production charts') + ' <kbd>P</kbd>');
  put('techBtn', (S.view === 'tech' ? 'Hide tech tree' : 'Tech tree') + ' <kbd>T</kbd>');
  put('powerBtn', (S.view === 'power' ? 'Hide power' : 'Power') + ' <kbd>E</kbd>');
  put('investBtn', (S.view === 'invest' ? 'Hide investments' : 'Investments') + ' <kbd>I</kbd>');
  put('goalsBtn', (S.view === 'goals' ? 'Hide achievements' : 'Achievements') + ' <kbd>G</kbd>');
  put('sPace', S.mph.toFixed(1) + ' mph' + (ui.fast ? ' &times;4' : ''));
  const pay = walkPay();
  put('sIncline', (S.incline || 0).toFixed(1) + '% <small>' + (pay ? `$${pay < 10 ? pay.toFixed(1) : Math.round(pay)} a min` : 'walking pays $0') + '</small>');
  put('sState', ui.paused ? 'STOPPED' : S.dir > 0 ? 'WALK &rarr;' : '&larr; WALK');
  $('sState').className = ui.paused ? 'stop' : 'walk';
  put('tWalk', ui.paused ? 'Walk' : 'Stop'); awake();
  if ($('tWalk').classList.contains('go') !== ui.paused) $('tWalk').classList.toggle('go', ui.paused);
  const mn = menu();
  put('hereTitle', mn.title + (ui.sub ? ' <small style="font:400 16px var(--body);color:var(--dim)">Esc to go back</small>' : ''));
  put('hereStatus', statusLine());
  put('opts', [0, 1, 2, 3].map(i => {
    const o = mn.opts[i];
    if (!o) return `<button class="opt" type="button" disabled id="opt${i}"><span class="key">${i + 1}</span><span></span></button>`;
    const cant = !o.lock && o.cost > S.credits;
    const note = o.lock ? `<small>${o.lock}</small>` : o.cost ? `<small class="${cant ? 'cant' : ''}">$${o.cost}${cant ? ', not enough yet' : ''}</small>` : '';
    return `<button class="opt" type="button" id="opt${i}" data-i="${i}" ${o.lock ? 'disabled' : ''}><span class="key">${i + 1}</span><span>${o.label}${note}</span></button>`;
  }).join(''));
  if (ui.bld != null) {
    const groups = bldGroups(), all = groups.flatMap(g => g.plots);
    if (!all.includes(ui.bld)) ui.bld = all[0];
    const gi = groups.findIndex(g => g.plots.includes(ui.bld)), pg = Math.floor(gi / BLD_ROWS), pages = Math.ceil(groups.length / BLD_ROWS);
    put('sideTitle', `Buildings <small style="font:400 16px var(--body);color:var(--dim)">${all.indexOf(ui.bld) + 1} of ${all.length}${pages > 1 ? `, page ${pg + 1} of ${pages}` : ''}. Up and Down step through, B closes</small>`);
    put('todoList', groups.slice(pg * BLD_ROWS, pg * BLD_ROWS + BLD_ROWS).map((g, i) =>
      `<li class="${pg * BLD_ROWS + i === gi ? 'pick' : ''}"><span>${bldRow(g)}</span></li>`).join(''));
    const pk = $('todoList').querySelector('mark') || $('todoList').querySelector('.pick');     // the panel is a fixed height: keep the chosen one in sight
    if (pk && ui.bldSeen !== ui.bld) { ui.bldSeen = ui.bld; pk.scrollIntoView({ block: 'nearest' }); }
    put('toast', Date.now() - ui.msgT < 6000 ? ui.msg : '');
    return;
  }
  if (ui.bldSeen != null) { ui.bldSeen = null; $('todoList').parentNode.scrollTop = 0; }
  put('sideTitle', 'Next fixes');
  const tip = advise(), list = todos().slice(0, tip ? 3 : 4);
  let html = tip ? `<li class="tip"><span>${esc(tip)}</span></li>` : '';
  html += list.map(t => `<li class="s${t.sev}"><span class="eta">${esc(t.tf <= t.tb ? eta(t.tf) + ' ahead' : eta(t.tb) + ' behind')}</span><span>${esc(t.text)}</span></li>`).join('');
  if (!html) html = '<li class="fine"><span>Everything is running. Upgrade a machine or extend the loop at the depot.</span></li>';
  put('todoList', html);
  put('toast', Date.now() - ui.msgT < 6000 ? ui.msg : '');
}
/* ---------- saving to the server ---------- */
// Only on the hosted site (treador.io). Signed out, the browser makes up a random save code and the
// server keeps one factory per code; the code is the whole key. Signed in, the account holds any
// number of games, whose shorter ids open them for that player only, and the achievements. Either
// way the page's address is play/#CODE or play/#ID, and play/#new starts a game. The two are kept apart, in the browser as well: a signed-out factory gets into the
// account only as a copy, in a game of its own, so nothing already there is ever replaced. Each save
// says which earlier save it follows (`prev`); if another browser has saved since, the server
// refuses and this page says so.
const ONLINE = typeof location !== 'undefined' && /^treador\.io$|\.vercel\.app$|^localhost$/.test(location.hostname);
const PLAYER_KEY = 'treadorio-player', GAME_KEY = 'treadorio-game-';   // GAME_KEY + id: this browser's copy of a game in the account
const CODE_KEY = 'treadorio-code', SYNC_KEY = 'treadorio-sync', CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const cloud = { game: null, code: null, at: null, ready: false, busy: false, again: false, hold: false, stale: null, sent: '', next: 0, providers: [], note: 'Nothing is saved yet. The first save happens once you start walking.' };
function codeNew() {
  const b = crypto.getRandomValues(new Uint8Array(20));
  return codeClean(Array.from(b, x => CODE_ABC[x & 31]).join(''));
}
function codeClean(text) {
  const t = String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (t.length !== 20 || [...t].some(c => !CODE_ABC.includes(c))) return null;
  return t.match(/.{5}/g).join('-');
}
// The code inside a pasted link, or a code typed with or without its dashes.
function codeFind(text) {
  const m = /[A-HJ-NP-Z2-9]{5}(-?[A-HJ-NP-Z2-9]{5}){3}(?![A-Z0-9])/i.exec(String(text || '').replace(/^.*#/, ''));
  return m ? codeClean(m[0]) : codeClean(text);
}
// Keep the address bar on the factory's own link, so the page can be bookmarked or shared as it is.
function cloudLink() { try { history.replaceState(null, '', location.pathname + '#' + (player ? cloud.game : cloud.code)); } catch (e) {} }
// How saving is going: a word or two at the top right, and the whole of it when that is pressed.
function cloudSay(text, short, bad) {
  cloud.note = text; $('saved').textContent = short || $('saved').textContent; $('saved').title = text; $('saved').className = bad ? 'bad' : '';
}
function tell(text) { ui.msg = text; ui.msgT = Date.now(); }
function acctShow() {
  $('who').textContent = player ? player.name : ''; $('who').title = player ? 'Signed in with ' + player.provider : '';
  $('who').hidden = $('signOut').hidden = !player; $('signIn').hidden = !!player || !cloud.providers.length;
}
// A question over the map with two answers. Esc gives the second, which always leaves things as they are.
let askNo = null;
function askDone(fn) { $('ask').hidden = true; askNo = null; if (fn) fn(); }
function ask(title, text, yes, onYes, no, onNo) {
  if ($('askKeep')) $('askKeep').remove();
  $('askTitle').textContent = title; $('askText').textContent = text; $('askYes').textContent = yes; $('askNo').textContent = no;
  askNo = () => askDone(onNo); $('askYes').onclick = () => askDone(onYes); $('askNo').onclick = askNo; $('ask').hidden = false;
}
function askStale() {
  ask('Saved from somewhere else', 'This factory has been saved from another browser or tab since this page loaded it, so this page has stopped saving. Carry on from that save, or keep the factory as it is here and save over the other one?',
    'Load the other save', () => { cloud.ready = false; location.reload(); },
    'Decide later');
  const b = document.createElement('button'); b.type = 'button'; b.id = 'askKeep'; b.textContent = 'Keep this one';
  $('askNo').before(b);
  b.onclick = () => { b.remove(); askDone(() => { cloud.at = cloud.stale; cloud.stale = null; cloud.sent = ''; cloudPush(); }); };
}
function cloudRemember() { if (player) { save(); return; } try { localStorage.setItem(CODE_KEY, cloud.code); localStorage.setItem(SYNC_KEY, JSON.stringify({ code: cloud.code, at: cloud.at })); } catch (e) {} }
// With a code, the save under it; without one, the game that is open.
function cloudCall(method, code, body) {
  const text = body && JSON.stringify(body);
  // A save sent as the page is hidden may be its last: keepalive lets it finish after the page has closed.
  // Browsers refuse that for more than 64 KB.
  const keepalive = !!text && document.visibilityState === 'hidden' && new Blob([text]).size < 60000;
  return fetch(code ? '/api/save' : '/api/games?id=' + cloud.game, { method, cache: 'no-store', headers: Object.assign({ 'content-type': 'application/json' }, code ? { authorization: 'Bearer ' + code } : {}), body: text, keepalive })
    .then(async r => ({ status: r.status, body: await r.json().catch(() => ({})) }));
}
// Each save costs a write to the server's store, and players can only be had as cheaply as those are few
// (Vercel's free plan has 2,000 a month). While walking, one every SAVE_EVERY is enough: this browser keeps
// its own copy every 10 s, and stopping, hiding or leaving the page saves at once. A game the server
// has nothing of yet, or a save that failed, is tried again at the next look, every CLOUD_LOOK.
const SAVE_EVERY = 5 * 60e3, CLOUD_LOOK = 30e3;
function cloudTick() { if (cloud.at == null || Date.now() >= cloud.next) cloudPush(); }
const cloudDoc = () => player ? { S, ach: player.ach } : { S };
async function cloudPush() {
  if (!ONLINE || !cloud.ready || (player && !cloud.game) || cloud.hold || cloud.stale != null) return;
  if (cloud.at == null && !S.t) return; // an untouched new factory is not worth a save
  if (cloud.busy) { cloud.again = true; return; }
  const data = cloudDoc(), text = JSON.stringify(data);
  if (text === cloud.sent) return;
  cloud.busy = true;
  try {
    const r = await cloudCall('PUT', player ? null : cloud.code, { prev: cloud.at, data, player: player ? player.id : undefined });
    if (r.status === 200) { elseTake(r.body.elsewhere); cloud.at = r.body.at; cloud.sent = text; cloud.next = Date.now() + SAVE_EVERY; cloudRemember(); cloudSay('Saved to ' + (player ? 'your account' : 'the server, under the link in the address bar,') + ' at ' + new Date().toLocaleTimeString() + '.', 'Saved'); }
    else if (r.status === 409) {
      cloud.stale = r.body.at;
      cloudSay('This factory was saved from another browser, so this page has stopped saving.', 'Not saving', true); askStale();
    }
    else if (r.status === 410) {
      cloud.hold = true; cloudSay('This game was deleted from your account, so this page has stopped saving.', 'Not saving', true);
      ask('This game was deleted', 'It was deleted from your account in another tab or browser. This page still has it.', 'Save it again', () => { cloud.at = null; cloud.hold = false; cloudPush(); }, 'Leave it deleted', () => { gameForget(cloud.game); home(''); });
    }
    else if (r.status === 401 && player) {
      cloudSay('You are signed out, so this is only kept in this browser. Reload the page and sign in again to save it.', 'Not saving', true); tell('Not saving to your account: you are signed out. Reload the page and sign in again.');
    }
    else cloudSay('The server did not take the save (' + (r.body.error || r.status) + '). It is still kept in this browser.', 'Not saved', true);
  } catch (e) { cloudSay('The server could not be reached. The factory is kept in this browser and will be sent when it can be.', 'Not saved', true); }
  cloud.busy = false;
  if (cloud.again) { cloud.again = false; cloudPush(); }
}
// Put a save from the server in place of what this browser holds.
// Swap the factory being played for another one, stopped.
function swap(d) { S = d; powerMigrate(); ui.paused = true; ui.sub = ui.bld = null; ui.lastSel = -1; ui.session = 0; ui.fast = false; ui.fastAsk = 0; }
function cloudApply(doc) {
  swap(doc.data.S); achTake(doc.data.ach);
  cloud.at = doc.at; cloud.stale = null; cloud.sent = JSON.stringify(cloudDoc()); save(); cloudRemember();
}
function elseTake(m) { if (player && Number.isFinite(m)) player.elsewhere = m; }
// Achievements are the player's, so what another game earned joins what this browser knows of.
function achTake(a) { if (player) player.ach = achClean(Object.assign({}, player.ach, a)); }
function achClean(a) { const out = {}; for (const { id } of ACH) if (a && Number.isFinite(a[id])) out[id] = a[id]; return out; }
// A save can come from anybody: a link, the box for moving a factory, this browser's storage. check.js
// says whether it is a factory: the page writes parts of it out as HTML, and a malformed one would stop
// the page for good, so nothing is taken without asking it. The server asks the same file.
const goodS = d => treadorioCheck.good(d), goodSave = doc => !!doc && !!doc.data && goodS(doc.data.S);
/* ---------- accounts ---------- */
// The signed-out factory this browser holds, if any walking has been done in it.
function guestFactory() { const d = load(); return goodS(d) && d.t ? d : null; }
function gameLocal(id) { try { const d = JSON.parse(localStorage.getItem(GAME_KEY + cloud.game)); return d && d.id === id && goodS(d.S) ? d : null; } catch (e) { return null; } }
function gameForget(id) { try { localStorage.removeItem(GAME_KEY + id); } catch (e) {} }
// Copies of games the server already has need not pile up in this browser.
function gamesTidy() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(GAME_KEY) && k !== GAME_KEY + cloud.game && JSON.parse(localStorage.getItem(k)).synced) localStorage.removeItem(k); } catch (e) {}
}
const GAME_ID = /^[a-z0-9]{10}$/, gameAsked = () => location.hash.slice(1);
// Leave for the landing page, where the games are listed; why is something for it to explain.
function home(why) { cloud.ready = false; cloud.game = null; location.replace('../' + (why ? '?why=' + why : '')); }
// Start a game of its own in the account. It is saved there once there is some walking in it.
function gameNew() {
  cloud.game = Array.from(crypto.getRandomValues(new Uint8Array(10)), x => 'abcdefghijklmnopqrstuvwxyz234567'[x & 31]).join('');
  cloud.at = null; cloud.sent = ''; swap(newGame(newSeed())); save(); cloudLink();
}
// Who this browser was last signed in as, so the page can open on their factory before the server answers.
function playerHint() { try { const p = JSON.parse(localStorage.getItem(PLAYER_KEY)); return ONLINE && p && p.id ? p : null; } catch (e) { return null; } }
function playerSet(p) {
  const d = p && cloud.game && gameLocal(p.id);
  player = p && { id: p.id, name: p.name, provider: p.provider, ach: achClean(d && d.ach) };
  cloud.at = d && typeof d.at === 'number' ? d.at : null;
  try { if (p) localStorage.setItem(PLAYER_KEY, JSON.stringify({ id: p.id, name: p.name, provider: p.provider })); else localStorage.removeItem(PLAYER_KEY); } catch (e) {}
  return d ? d.S : p ? newGame(newSeed()) : load() || newGame(newSeed());
}
// BRING is set as a sign-in starts from the game, so that the page knows on return to take the
// factory being played along. TAKEN is the signed-out factory last copied, for whom, and the game
// it became, so that signing in again opens that game instead of making another copy.
const BRING = 'treadorio-bring', TAKEN = 'treadorio-taken';
function guestMark(d) { let c = ''; try { c = localStorage.getItem(CODE_KEY); } catch (e) {} return [player.id, c, Math.floor(d.t)].join('|'); }
async function playerStart() {
  const asked = gameAsked(), linked = codeFind(location.hash);
  let bring = asked === 'copy'; try { bring = bring || !!sessionStorage.getItem(BRING); sessionStorage.removeItem(BRING); } catch (e) {}
  if (linked) { await playerLink(linked); return; }
  if (bring) {
    const guest = guestFactory(); if (!guest) { gameNew(); return; }
    let had = null; try { const t = (localStorage.getItem(TAKEN) || '').split('|'); had = t.pop(); if (t.join('|') !== guestMark(guest) || !GAME_ID.test(had)) had = null; } catch (e) {}
    if (had) {
      cloud.game = had; const d = gameLocal(player.id); cloud.at = d ? d.at : null; if (d) swap(d.S);
      const r = await gameOpen(); if (r === 200) { cloudLink(); return; }
    }
    gameNew(); importFactory(guest);
    try { localStorage.setItem(TAKEN, guestMark(guest) + '|' + cloud.game); } catch (e) {}
    tell('Copied into your account as a new game. It saves there from now on, and the original is unchanged under its link.'); return;
  }
  if (asked === 'new') { gameNew(); return; }
  if (!cloud.game) { home(asked ? 'missing' : ''); return; }
  const local = gameLocal(player.id), got = await gameOpen();
  if (got === 200) return;
  if (got === 404) { if (!local || local.at != null) { gameForget(cloud.game); home('missing'); } return; }   // a new game not saved yet is only in this browser
  if (!local) { home('offline'); return; }
  cloudSay('Your account could not be reached. The game is kept in this browser and will be sent when it can be.', 'Not saved', true);
}
// Bring in the server's save of the open game, unless this browser's own copy follows on from it.
async function gameOpen() {
  let r = null; try { r = await cloudCall('GET', null); } catch (e) {}
  if (!r || (r.status === 200 && !goodSave(r.body))) return 0;
  if (r.status === 200) elseTake(r.body.data.elsewhere);
  if (r.status === 200) { if (r.body.at !== cloud.at) cloudApply(r.body); else {
      achTake(r.body.data.ach);
      cloud.sent = JSON.stringify({ S: r.body.data.S, ach: achClean(r.body.data.ach) });   // only what the server lacks is worth a save
    }
    cloudSay('Loaded from your account.', 'Saved');
  }
  return r.status;
}
// A factory link opened while signed in: show it, and offer to copy it into the account.
async function playerLink(code) {
  cloud.game = null;
  let r = null; try { r = await cloudCall('GET', code); } catch (e) {}
  if (!r || r.status !== 200 || !goodSave(r.body)) { home(r && r.status === 404 ? 'nolink' : 'offline'); return; }
  const d = JSON.parse(JSON.stringify(r.body.data.S)); swap(r.body.data.S);
  ask('Copy this game?', 'This is a game saved under a link, and you are signed in. You can copy it into your account as a new game. The original stays as it is.',
    'Copy it in', () => { gameNew(); importFactory(d); tell('Copied into your account as a new game. The original is unchanged under its link.'); }, 'Back to my games', () => home(''));
}
function importFactory(d) { swap(JSON.parse(JSON.stringify(d))); achRebase(); save(); cloudPush(); }
async function signOut() {
  ui.paused = true; save(); await cloudPush();
  while (cloud.busy) await new Promise(f => setTimeout(f, 100));
  save();
  if (cloud.at == null && !S.t) gameForget(cloud.game);
  let ok = false; try { ok = (await fetch('/api/auth/logout', { method: 'POST' })).ok; } catch (e) {}
  if (!ok) { tell('The server could not be reached, so you are still signed in. Try again.'); return; }
  // Anything the server has not got stays in this browser until the same player opens that game here again.
  cloud.ready = false; cloud.game = null; gamesTidy();
  try { localStorage.removeItem(PLAYER_KEY); localStorage.removeItem('treadorio-player-save'); } catch (e) {}
  location.href = '../';
}
async function cloudUse(code) {
  let r = null; try { r = await cloudCall('GET', code); } catch (e) {}
  if (!r || r.status !== 200 || !goodSave(r.body)) { tell(r && r.status === 404 ? 'Nothing is saved under that link.' : 'The factory in that link could not be loaded.'); return; }
  save(); keepOld();
  cloud.code = code; cloud.ready = true; cloud.hold = false;
  if (!oldUse(code, r)) cloudApply(r.body);
  cloudLink();
  tell('Loaded the factory from the link. The one it had before is listed on the landing page.');
}
async function cloudInit() {
  if (!ONLINE) return;
  const why = new URLSearchParams(location.search).get('signin');   // read first: the address is tidied below
  $('moveBtn').hidden = $('reset').hidden = true;
  // The logo leads to the landing page and its other games: finish saving this one on the way, within reason.
  document.querySelector('.brand').addEventListener('click', async e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); ui.paused = true; save();
    await Promise.race([cloudPush(), new Promise(f => setTimeout(f, 3000))]);
    location.href = '../';
  });
  $('signOut').addEventListener('click', signOut);
  $('saved').addEventListener('click', () => { $('saved').blur(); if (cloud.stale != null) askStale(); else tell(cloud.note); });
  $('signIn').addEventListener('click', async e => {
    e.preventDefault(); ui.paused = true; save(); await cloudPush();
    try { sessionStorage.setItem(BRING, '1'); } catch (e) {}
    location.href = $('signIn').href;
  });
  let me = null; try { const r = await fetch('/api/auth/me', { cache: 'no-store' }); if (r.ok) me = await r.json(); } catch (e) {}
  let opened = null;   // who the page opened as
  if (me) {
    cloud.providers = me.providers;
    const was = player; opened = was;
    if ((me.player && me.player.id) !== (was && was.id)) {
      swap(playerSet(me.player));
    }
  }
  if (me && !player && GAME_ID.test(gameAsked())) { home('needed'); return; }
  if (me && !player && opened && gameAsked() === 'new') { location.reload(); return; }   // signed out since: start again as a signed-out page
  acctShow();
  if (player) await playerStart(); else { try { sessionStorage.removeItem(BRING); } catch (e) {} await guestStart(); }
  if (why) {
    ui.msg = why === 'cancelled' ? 'Sign-in was cancelled.' : why === 'expired' ? 'That sign-in took too long. Try again.' : 'Sign-in did not work. Try again.'; ui.msgT = Date.now();
  }
  if (player) { if (!cloud.game && !askNo) return; gamesTidy(); }   // on the way to the landing page
  cloud.ready = true;
  window.addEventListener('hashchange', () => {
    const c = codeFind(location.hash);
    if (player || GAME_ID.test(gameAsked())) { if (gameAsked() !== cloud.game) { save(); cloudPush().then(() => location.reload()); } }
    else if (c && c !== cloud.code) cloudUse(c).then(cloudLink); else cloudLink();
  });
  cloudPush();
  setInterval(cloudTick, CLOUD_LOOK);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') cloudPush(); });
}
// Signed out, a browser has one factory and its code at a time, and a link is enough to change both: a
// factory link, or play/#new, which any site can send somebody to. So before they are replaced they are
// put by here, under OLD_KEY + code, and the landing page lists them. The code is what matters; the
// factory itself is kept only for the latest few, for what the server had not got yet.
const OLD_KEY = 'treadorio-old-', OLD_FULL = 5;
function oldGet(code) { try { const d = JSON.parse(localStorage.getItem(OLD_KEY + code)); return d && typeof d === 'object' ? d : null; } catch (e) { return null; } }
function oldDrop(code) { try { localStorage.removeItem(OLD_KEY + code); } catch (e) {} }
function keepOld() {
  let code = null, sync = null; const d = load();
  try { code = codeClean(localStorage.getItem(CODE_KEY)); sync = JSON.parse(localStorage.getItem(SYNC_KEY)); } catch (e) {}
  if (!code || !d || !d.t) return;   // no walking done in it: nothing to lose
  const rec = { when: Date.now(), at: sync && sync.code === code && typeof sync.at === 'number' ? sync.at : null, order: d.order.idx + 1, walked: d.walked, plots: d.slots.length };
  const set = (c, r) => { try { localStorage.setItem(OLD_KEY + c, JSON.stringify(r)); return true; } catch (e) { return false; } };
  if (!set(code, rec)) return;       // the code first, in case there is no room for the factory
  set(code, { ...rec, S: d });
  try {
    const all = Object.keys(localStorage).filter(k => k.startsWith(OLD_KEY)).map(k => k.slice(OLD_KEY.length)).map(c => [c, oldGet(c)]).filter(x => x[1] && x[1].S);
    for (const [c, r] of all.sort((a, b) => b[1].when - a[1].when).slice(OLD_FULL)) if (r.at != null) { delete r.S; set(c, r); }   // never one the server has nothing of
  } catch (e) {}
}
// A game put by earlier is opened again: carry on from this browser's copy if the server has nothing newer.
function oldUse(code, r) {
  const k = oldGet(code); if (!k) return false;
  const mine = goodS(k.S) && (!r || r.status !== 200 || !goodSave(r.body) || r.body.at === k.at);
  if (mine) { swap(k.S); cloud.at = k.at; cloud.stale = null; cloud.sent = ''; save(); cloudRemember(); }
  if (mine || (r && r.status === 200 && goodSave(r.body))) oldDrop(code);
  return mine;
}
async function guestStart() {
  let sync = null;
  try { cloud.code = codeClean(localStorage.getItem(CODE_KEY)); sync = JSON.parse(localStorage.getItem(SYNC_KEY)); } catch (e) {}
  if (!cloud.code) { cloud.code = codeNew(); try { localStorage.setItem(CODE_KEY, cloud.code); } catch (e) {} }
  if (sync && sync.code === cloud.code && typeof sync.at === 'number') cloud.at = sync.at;
  // A link to a factory (treador.io/play/#CODE) wins over the code this browser remembers, but only once
  // there is a factory to show for it. Otherwise the browser keeps its own code: one picked by whoever
  // made the link would be known to them.
  const linked = codeFind(location.hash), get = async code => { try { return await cloudCall('GET', code); } catch (e) { return null; } };
  let r = null, said = '';
  if (linked && linked !== cloud.code) {
    r = await get(linked);
    const there = !!r && r.status === 200 && goodSave(r.body), k = oldGet(linked);
    if (there || (k && goodS(k.S))) {
      keepOld(); cloud.code = linked; cloud.at = null;
      if (!oldUse(linked, r)) cloudApply(r.body);
      cloudSay('Loaded the factory from the link. The one this browser had before is listed on the landing page.', 'Saved');
      cloudLink(); return;
    }
    said = r && r.status === 404 ? 'Nothing is saved under the link that was opened, so this browser kept its own factory.' : 'The factory in the link could not be loaded, so this browser kept its own.';
  }
  r = await get(cloud.code);
  if (!r || (r.status !== 200 && r.status !== 404)) {
    cloudSay('The server could not be reached. The factory is kept in this browser and will be sent when it can be.', 'Not saved', true);
  } else if (r.status === 200 && !goodSave(r.body)) {
    // Not something this page can open. Leave it alone and save under a new code instead.
    cloud.code = codeNew(); cloud.at = null;
    said = 'The save under your link could not be read, so this factory now has a link of its own.';
  } else if (r.status === 200 && r.body.at !== cloud.at) {   // saved elsewhere under the same code: take it
    cloudApply(r.body); cloudSay('Loaded the latest save from the server.', 'Saved');
  }
  if (said) tell(said);
  try { localStorage.setItem(CODE_KEY, cloud.code); } catch (e) {}
  cloudLink();
}
/* ---------- moving a factory between copies of the page ---------- */
function moveToggle(show) {
  const box = $('move'); box.hidden = show == null ? !box.hidden : !show;
  if (box.hidden) return;
  save();
  $('moveOut').value = JSON.stringify({ treadline: 1, S });
  $('moveMsg').textContent = 'Esc closes this.';
  $('moveOut').focus(); $('moveOut').select();
}
function moveLoad() {
  let d = null; try { d = JSON.parse($('moveIn').value); } catch (e) {}
  if (!d || d.treadline !== 1 || !goodS(d.S)) {
    $('moveMsg').textContent = 'That is not a Treadorio factory. Copy the whole text from step 1 and paste it again.'; return;
  }
  swap(d.S); save();
  $('moveIn').value = '';
  $('moveMsg').textContent = 'Loaded. This copy now has that factory. Esc closes this.';
}
// V swaps the overhead map and the walking view. P opens the production charts and T the tech
// tree; the same key again (or V) goes back to whichever of the two views you were on.
const isPage = () => S.view === 'stats' || S.view === 'tech' || S.view === 'power' || S.view === 'goals' || S.view === 'invest';
function toggleView() { S.view = isPage() ? S.back || 'top' : S.view === 'fp' ? 'top' : 'fp'; save(); }
function togglePage(pg) { if (S.view === pg) S.view = S.back || 'top'; else { if (!isPage()) S.back = S.view === 'fp' ? 'fp' : 'top'; S.view = pg; } save(); }
// Keep the screen on while walking: a tablet otherwise dims and locks with no touch for a minute
// or two. The browser drops the lock whenever the page is hidden, so it is asked for again on return.
// awake() is called with every refresh of the stats, so it follows any change to ui.paused.
let wake = null, waking = false;
function awake() {
  if (typeof navigator === 'undefined' || !navigator.wakeLock || waking || document.visibilityState !== 'visible') return;
  if (!ui.paused && !wake) {
    waking = true;
    navigator.wakeLock.request('screen').then(l => { wake = l; l.addEventListener('release', () => { if (wake === l) wake = null; }); }, () => {}).finally(() => { waking = false; });
  } else if (ui.paused && wake) { wake.release().catch(() => {}); wake = null; }
}
// On a touchscreen the prompt names the Walk button instead of the Space key.
const STOP_MSG = typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches ? 'Stopped. Tap Walk to start.' : 'Stopped. Press Space to walk.';
function boot(saved) {
  S = goodS(saved) ? saved : player ? playerSet(player) : load() || newGame(newSeed());
  powerMigrate();
  cv = $('cv'); ctx = cv.getContext('2d');
  const cs = getComputedStyle(document.documentElement);
  for (const k of ['floor', 'floor2', 'joint', 'ink', 'dim', 'lane', 'haz', 'bad', 'warn', 'ok', 'display', 'body']) css[k] = cs.getPropertyValue('--' + k).trim();
  window.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    const typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
    if (k === 'Escape' && askNo) { askNo(); e.preventDefault(); return; }
    if (k === 'Escape' && !$('move').hidden) { moveToggle(false); e.target.blur(); e.preventDefault(); return; }
    if (!$('move').hidden && typing) return;
    if (typing) return;
    if (k === 'f' && e.repeat) return;   // held down, it must not answer its own question
    if (act(k)) e.preventDefault();
  });
  // The touch bar: the same actions as the keys, for a tablet or a treadmill screen with no keyboard.
  $('touch').addEventListener('click', e => {
    const b = e.target.closest('[data-key]'); if (!b) return;
    const k = b.dataset.key;
    if (k === 'Escape' && askNo) askNo();
    else if (k === 'Escape' && !$('move').hidden) moveToggle(false);
    else act(k);
    b.blur();
  });
  // Every action a key (or a touch-bar button) can take. Returns false for a key that does nothing.
  function act(k) {
    if (player && !cloud.game) return false;   // only looking at a linked game
    if (k === ' ') { ui.paused = !ui.paused; if (ui.paused) { save(); cloudPush(); } }
    else if (k === 'ArrowRight' || k === 'd') S.dir = 1;
    else if (k === 'ArrowLeft' || k === 'a') S.dir = -1;
    else if (k >= '1' && k <= '4') choose(+k - 1);
    else if (k === 'b') bldToggle();
    else if (ui.bld != null && (k === 'ArrowDown' || k === 's')) bldStep(1);
    else if (ui.bld != null && (k === 'ArrowUp' || k === 'w')) bldStep(-1);
    else if (k === 'Escape' && ui.bld != null) ui.bld = null;
    else if (k === 'Escape' || k === 'Backspace' || k === '0') ui.sub = null;
    else if (k === '=' || k === '+') S.mph = Math.min(6, Math.round(S.mph * 10 + 1) / 10);
    else if (k === '-' || k === '_') S.mph = Math.max(0.5, Math.round(S.mph * 10 - 1) / 10);
    else if (k === ']' || k === '}' || k === '[' || k === '{') {
      const up = k === ']' || k === '}';
      S.incline = Math.max(0, Math.min(MAX_INCLINE, Math.round((S.incline || 0) * 2 + (up ? 1 : -1)) / 2));
      const pay = walkPay();
      ui.msg = `Incline ${S.incline.toFixed(1)}%. ` + (pay ? `Walking pays $${pay.toFixed(1)} a minute at this pace.` : 'Walking pays nothing on the flat; money comes from orders and markets.');
      ui.msgT = Date.now(); save();
    }
    else if (k === 'f') fastKey();
    else if (k === 't') togglePage('tech');
    else if (k === 'e') togglePage('power');
    else if (k === 'g') togglePage('goals');
    else if (k === 'i') togglePage('invest');
    else if (k === 'l') wireAhead();
    else if (k === 'c') connectHere();
    else if (k === 'v') toggleView();
    else if (k === 'p') togglePage('stats');
    else return false;
    return true;
  }
  $('opts').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { choose(+b.dataset.i); b.blur(); } });
  cv.addEventListener('mousemove', e => { const r = cv.getBoundingClientRect(); ui.mx = e.clientX - r.left; ui.my = e.clientY - r.top; });
  cv.addEventListener('mouseleave', () => { ui.mx = null; });
  $('moveBtn').addEventListener('click', () => { moveToggle(); $('moveBtn').blur(); });
  $('moveLoad').addEventListener('click', moveLoad);
  cloudInit();
  $('moveCopy').addEventListener('click', () => {
    const done = ok => { $('moveMsg').textContent = ok ? 'Copied. Now open the other copy and paste it in step 2.' : 'Could not copy. Click in the box above, press Ctrl+A then Ctrl+C.'; };
    try { navigator.clipboard.writeText($('moveOut').value).then(() => done(true), () => done(false)); } catch (e) { done(false); }
  });
  $('view').addEventListener('click', () => { toggleView(); $('view').blur(); });
  $('bldBtn').addEventListener('click', () => { bldToggle(); $('bldBtn').blur(); });
  $('statsBtn').addEventListener('click', () => { togglePage('stats'); $('statsBtn').blur(); });
  $('techBtn').addEventListener('click', () => { togglePage('tech'); $('techBtn').blur(); });
  $('powerBtn').addEventListener('click', () => { togglePage('power'); $('powerBtn').blur(); });
  $('investBtn').addEventListener('click', () => { togglePage('invest'); $('investBtn').blur(); });
  $('goalsBtn').addEventListener('click', () => { togglePage('goals'); $('goalsBtn').blur(); });
  // Only for a copy of the page away from the site, which has no landing page to start a new game from.
  $('reset').addEventListener('click', () => {
    if (Date.now() - ui.armed < 4000) { swap(newGame(newSeed())); ui.armed = 0; save(); $('reset').textContent = 'New factory'; }
    else { ui.armed = Date.now(); $('reset').textContent = 'Click again to wipe this factory'; setTimeout(() => { $('reset').textContent = 'New factory'; }, 4000); }
    $('reset').blur();
  });
  if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(() => S);
  setInterval(() => { if (!ui.paused) save(); }, 10000);
  // Frames are paced by a timer, not drawn on every screen refresh: repainting the whole canvas at
  // a 165 Hz panel's rate kept the GPU flat out and tripled a laptop's power draw, and nothing here
  // moves fast enough to need it. Each tick asks for one animation frame, so drawing still lines up
  // with the screen and still stops while the page is hidden. Stopped, with nothing animating, it
  // idles at IDLE_FPS (enough for a toast to clear or a save to arrive) and any input redraws at once.
  const FPS = 20, IDLE_FPS = 2;
  let prev = performance.now(), timer = 0, due = 0;
  const schedule = at => {
    due = at; clearTimeout(timer);
    timer = setTimeout(() => { due = 0; requestAnimationFrame(frame); }, Math.max(0, at - performance.now()));
  };
  const frame = now => {
    let rem = Math.min(0.25, (now - prev) / 1000) * (ui.fast ? 4 : 1); prev = now;
    if (!ui.paused) while (rem > 1e-6) { const h = Math.min(0.1, rem); advance(h); rem -= h; }
    render(); if (S.view === 'fp') drawFP(); else if (S.view === 'stats') drawStats(); else if (S.view === 'tech') drawTech(); else if (S.view === 'power') drawPower(); else if (S.view === 'goals') drawGoals(); else if (S.view === 'invest') drawInvest(); else draw();
    if (S.view !== 'top' && S.view) placeToast(null);
    const idle = ui.paused && ui.bld == null;          // the picked building's frame breathes, so it keeps the full rate
    schedule(now + 1000 / (idle ? IDLE_FPS : FPS) - 3);  // 3 ms early: the animation frame then waits for the next refresh
  };
  // Input while idling brings the next frame forward to the normal pace, so a key or a tap shows at once.
  const kick = () => { const at = prev + 1000 / FPS - 3; if (at < due) schedule(at); };
  for (const ev of ['keydown', 'pointerdown', 'click', 'mousemove', 'input', 'resize']) window.addEventListener(ev, kick, true);
  requestAnimationFrame(frame);
}
if (typeof document !== 'undefined') {
  // play/#new (the landing page's Play button, when this browser already has a factory) starts a
  // fresh factory under a fresh save code. The old one stays on the server under its own link.
  player = playerHint(); if (player && GAME_ID.test(gameAsked())) cloud.game = gameAsked();
  const fresh = location.hash === '#new' && !player;
  if (fresh) {
    keepOld();
    for (const k of [SAVE_KEY, CODE_KEY, SYNC_KEY]) try { localStorage.removeItem(k); } catch (e) {}
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.ready) hot.ready(d => boot(fresh ? null : d)); else boot(fresh ? null : hot && hot.data);
} else {
  module.exports = { STOCKS, STOCK_STEP, STOCK_N, exchAt, stockList, invested, holdings, stockHist, stockTone, STAGES, SCAN, COMP, BEAM, COMP_TIME, compNeed, compFlops, flops, PROJ_UNLOCK, spaceAt, UP_TIME, WORLD_B, upSent, upRate, upNeed, bytes, watts, stalled, nets, goodS, TYPE, K, runLoad, runsAt, connectLock, wireLock, statusLine, ACH, achCheck, achRebase, fastKey, get player() { return player; }, set player(p) { player = p; }, beltUse, wireRuns, quotaNow, init(seed) { S = newGame(seed); return S; }, windNow, load(d) { S = d; powerMigrate(); return S; }, get S() { return S; }, nets, gridStep, powerOpts, statusOf, todos, bldGroups, bldRow, extend, wireAhead, connectHere, inCap, wouldUse, wouldStarve, mk, price, RECIPES, ITEMS, ORDERS, orderAt, storeCap, ui, advance, choose, menu, todos, advise, sel, SPACING };
}
