// How hard are the random layouts? A bot plays the real game, through its menus and at its prices, on the
// old fixed layout and on random ones, and this prints how long each took to fill the first ten orders.
//   node dev/sim.js [layouts] [bots] [incline]        10 layouts, 4 bots each and a flat treadmill if not said
//   node dev/sim.js 40 6 0 --json                     one line per game instead, for looking into further
// Several bots play each layout, so that what the layout does can be told from what play does. The bot walks
// at 3 mph, acts only on the plot it is passing, lets one plot in five go by and saves up for what the
// order needs. It burns coal for everything: it never uses power, warehouses, markets or extra lanes, and
// never demolishes, so it says nothing about those, about the wind or about play after order ten. Trust
// it to compare layouts, not for the times themselves.
// It rests as long as it works, to take about half of one processor core.
import { loadGame } from '../test/load-game.js';
const args = process.argv.slice(2), json = args.includes('--json'), [layouts = 10, bots = 4, incline = 0] = args.filter(a => a !== '--json').map(Number);
if (![layouts, bots, incline].every(n => n >= 0) || bots < 1) { console.error('node dev/sim.js [layouts] [bots] [incline] [--json]'); process.exit(1); }
// The bot lays no wires, so the sums for power are left out, which saves a third of the time.
const g = loadGame(src => { const call = '\n  gridStep(dt); stockTick(dt);\n'; if (src.split(call).length !== 2) throw new Error('the call to gridStep in play/game.js has changed'); return src.replace(call, '\n  stockTick(dt);\n'); });
const { RECIPES, ITEMS, ORDERS, ui } = g, RAW = ['ore','coal','cuore','stone'];
const LAST = 10, CAP = 5*3600, DT = 0.5;      // stop once order 10 is filled, or after 5 h of walking
const chain = it => { const out = []; const go = i => { if (RECIPES[i]) Object.keys(RECIPES[i].in).forEach(go); if (!out.includes(i)) out.push(i); }; go(it); return out; };
function play(seed, bot) {
  const S = g.init(seed); S.incline = incline; let x = 7919*(bot+1)+13; const rnd = () => (x = (x*48271)%2147483647)/2147483647;
  const coal0 = S.slots[1]; let late = null; ui.sub = null; let last = -1; const done = []; let ext = 0, prospects = 0, coalDry = 0;
  const makers = X => S.slots.filter(sl => sl.m && (sl.m.type==='mine' ? sl.terrain===X && sl.amount>0 : sl.m.recipe===X));
  const wants = () => {                       // what to build next, most pressing first
    const now = ['coal', ...chain(S.order.item)], nx = ORDERS[S.order.idx+1], next = nx && S.order.idx < LAST-1 ? chain(nx.item) : [], w = [];
    for (const X of now) if (!makers(X).length) w.push(X);
    for (const X of new Set(now)) { const mk = makers(X); if (!mk.length || mk.length >= 4) continue;
      const starving = S.slots.some(sl => sl.m && sl.m.state==='starved' && sl.m.bad>25 && (sl.m.miss||'').split(' and ').includes(ITEMS[X].name));
      if ((starving || X===S.order.item) && mk.every(sl => sl.m.state==='working')) w.push(X); }
    for (const X of next) if (!makers(X).length && !w.includes(X) && !(RECIPES[X] && S.order.idx < RECIPES[X].unlock)) w.push(X);
    return { w, use: new Set([...now, ...next]) };
  };
  let keep = 0;                               // money to hold back for something more pressing
  const pick = (re, sub) => { ui.sub = sub||null; ui.pg = 0; for (let p=0;p<4;p++) { ui.pg = p; const o = g.menu().opts, i = o.findIndex(q => q && !q.lock && !q.sub && !q.stay && re.test(q.label)); if (i>=0) { if (S.credits < o[i].cost + keep) { ui.sub=null; return false; } g.choose(i); ui.sub=null; return true; } } ui.sub=null; return false; };
  const cap = s => s[0].toUpperCase()+s.slice(1), pl = i => /wire/.test(i) ? 'Wire' : cap(ITEMS[i].name)+'s';
  const build = X => { const by = RECIPES[X].by; return by==='mill' ? pick(/^Steel mill/) || pick(/^Steel mill/, 'cover') : pick(new RegExp('^'+pl(X)), by==='smelter'?'smelt':'asm'); };
  while (S.order.idx < LAST && S.t < CAP) {
    const was = S.order.idx; g.advance(DT); if (S.order.idx > was) done.push(Math.round(S.t/60*10)/10);
    if (!makers('coal').length) coalDry += DT;
    const si = g.sel(); if (si === last) continue; last = si; if (rnd() < 0.2) continue;       // one plot in five goes by unused
    for (let act=0; act<2; act++) {
      const sl = S.slots[si], m = sl.m, { w, use } = wants(), bare = X => S.slots.some(q => !q.m && q.terrain===X && q.amount>0), empty = S.slots.some(q => !q.m && !q.terrain);
      const urgent = w[0], missing = urgent && !makers(urgent).length && chain(S.order.item).concat('coal').includes(urgent); let did = false;
      const X0 = m ? (m.type==='mine' ? sl.terrain : m.recipe) : sl.terrain && sl.amount>0 ? sl.terrain : null; keep = missing ? (X0===urgent ? 0 : 130) : 100;
      if (m && m.type==='hq') { if (missing && (RAW.includes(urgent) ? !bare(urgent) : !empty)) keep = 0; const need = w.some(X => RAW.includes(X) ? !bare(X) && (X!=='stone' || !empty) : !empty); if (need && pick(/^Extend the loop/)) { did = true; ext++; if (ext===1) late = !S.slots.some(q => q.terrain==='coal' && q!==coal0) ? 'coal' : S.slots.filter(q => q.terrain==='cuore').length===2 ? 'copper' : ''; } }
      else if (m && m.type==='mine') {
        const X = sl.terrain;
        if (sl.amount <= 20 && use.has(X) && (sl.prospects < 4 || !bare(X))) { if (pick(/^Prospect deeper/)) { did = true; prospects++; } }
        else if (w.includes(X) && !bare(X) && m.level<3) did = pick(/^Upgrade to/);
      }
      else if (m) { if (w.includes(m.recipe) && m.level<3 && m.state==='working' && (!empty || S.credits > 300)) did = pick(/^Upgrade to/); }
      else if (sl.terrain && w.includes(sl.terrain) && sl.amount>0) did = pick(/^Build a mine/);
      else if (!sl.terrain || sl.amount<=0 || (missing && !RAW.includes(urgent) && !empty && S.slots.some(q => q!==sl && q.terrain===sl.terrain && q.amount>40))) { const X = w.find(i => !RAW.includes(i) || (i==='stone' && !bare('stone')));
        if (X && missing && X===urgent) keep = 0; if (X) did = X==='stone' ? pick(/^Dig for stone/, 'more') : build(X); }
      if (!did) break;
    }
  }
  return { incline, late, seed: seed||0, bot, done, idx: S.order.idx, ext, prospects, plots: S.slots.length, coalDry: Math.round(coalDry/60) };
}
const rest = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function run(seed, bot) { const t = performance.now(), d = play(seed, bot); if (json) console.log(JSON.stringify(d)); rest(performance.now() - t); return d; }
const fixed = [], random = [];
for (let b = 0; b < layouts * bots; b++) if (b < 60) fixed.push(run(undefined, b));
for (let s = 1001; s < 1001 + layouts; s++) for (let b = 0; b < bots; b++) random.push(run(s, b));

const mean = a => a.reduce((x, y) => x + y, 0) / a.length, vari = a => a.reduce((x, y) => x + (y - mean(a)) ** 2, 0) / (a.length - 1);
const ends = games => games.filter(d => d.idx === LAST).map(d => d.done[LAST - 1]).sort((a, b) => a - b), at = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(0);
function report(name, games) {
  const e = ends(games); if (!e.length) { console.log(`${name}: none of ${games.length} games finished`); return; }
  console.log(`${name}: ${games.length} games, ${games.length - e.length} never finished. Minutes: fastest ${at(e, 0)}, middle 80% ${at(e, 0.1)} to ${at(e, 0.9)}, median ${at(e, 0.5)}, slowest ${at(e, 1)}. Out of coal 3 minutes or more: ${Math.round(100 * games.filter(d => d.coalDry >= 3).length / games.length)}%`);
}
if (!json && layouts) {
  report('Fixed layout', fixed); report('Random layouts', random);
  for (const [late, name] of [['', 'nothing late'], ['copper', 'copper late'], ['coal', 'coal late']]) { const some = random.filter(d => d.late === late); if (some.length) report('  ' + name, some); }
  const per = [...new Set(random.map(d => d.seed))].map(s => ends(random.filter(d => d.seed === s))).filter(e => e.length > 1);
  if (per.length > 1) {
    const within = mean(per.map(vari)), between = Math.max(0, vari(per.map(mean)) - within / mean(per.map(e => e.length)));
    console.log(`Standard deviation: ${Math.sqrt(within).toFixed(1)} minutes from play on one layout, ${Math.sqrt(between).toFixed(1)} from the layout (rough, unless there are many games)`);
  }
}
