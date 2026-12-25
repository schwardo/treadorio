'use strict';
// The picture of each building on the map, also shown in the key on the rules page.
//   treadorioTiles.item(ctx, it, x, y, s, lw)       an item, as on the belt; `it` is an entry of ITEMS in game.js
//   treadorioTiles.draw(ctx, type, x, y, s, v)      a building's tile, s pixels square, centred on x, y
//     v.a  seconds of work, which move the picture: it stands still unless this grows
//     v.w  working now    v.level 1 to 3    v.edge  frame colour, v.lw  frame width in pixels
//     v.item  what it makes, stores, sells or (depot) wants    v.fill  how full, 0 to 1 (warehouse, battery)
//     v.sale  0 to 1 since the last sale (market)    v.day  0 to 1 round a day, whose first half is light (solar)
// The pictures are drawn on a square 100 units wide. Those of `gauge` buildings are close-ups with
// the level up the left side; the others are side views with it along the bottom; the depot has none.
globalThis.treadorioTiles = (() => {
  const INK = '#14171a', HAZ = '#f4c531', JOINT = '#4b545c', FLOOR2 = '#3a4147', PALE = '#e4e8ea', METAL = '#a9b4bb', IRON = '#6d7880',
    DEEP = '#22282c', HOT = '#ff9a3d', GLOW = '#ffdf7a', EARTH = '#5b4a37', TAU = Math.PI * 2;
  const saw = x => x - Math.floor(x), tri = x => 1 - Math.abs(2 * saw(x) - 1), ease = x => x * x * (3 - 2 * x);

  function item(ctx, it, x, y, s, lw = 1.5) {
    ctx.fillStyle = it.c; ctx.strokeStyle = it.edge || INK; ctx.lineWidth = lw;
    ctx.beginPath();
    if (it.shape === 'circle') ctx.arc(x, y, s, 0, 7);
    else if (it.shape === 'square' || it.shape === 'chip') ctx.rect(x - s, y - s, 2 * s, 2 * s);
    else if (it.shape === 'diamond') { ctx.moveTo(x, y - s * 1.25); ctx.lineTo(x + s * 1.25, y); ctx.lineTo(x, y + s * 1.25); ctx.lineTo(x - s * 1.25, y); ctx.closePath(); }
    else if (it.shape === 'hex') { for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ctx[i ? 'lineTo' : 'moveTo'](x + s * 1.15 * Math.cos(a), y + s * 1.15 * Math.sin(a)); } ctx.closePath(); }
    else if (it.shape === 'bar') ctx.rect(x - s * 1.35, y - s * 0.7, s * 2.7, s * 1.4);
    else if (it.shape === 'tri') { ctx.moveTo(x, y - s * 1.3); ctx.lineTo(x + s * 1.3, y + s); ctx.lineTo(x - s * 1.3, y + s); ctx.closePath(); }
    else if (it.shape === 'drill') { for (const [a, b] of [[-1.25, -0.8], [0.35, -0.8], [1.45, 0], [0.35, 0.8], [-1.25, 0.8]]) ctx.lineTo(x + a * s, y + b * s); ctx.closePath(); }
    else if (it.shape === 'star') { for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = s * (i % 2 ? 0.65 : 1.45); ctx[i ? 'lineTo' : 'moveTo'](x + r * Math.cos(a), y + r * Math.sin(a)); } ctx.closePath(); }
    else ctx.arc(x, y, s * 1.2, 0, 7);
    ctx.fill(); ctx.stroke();
    if (it.shape === 'ring' || it.shape === 'hex' || it.shape === 'chip') {
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x, y, s * 0.42, 0, 7); ctx.fill();
    }
  }

  // Short names for the few shapes the pictures are made of.
  const pen = c => ({
    c,
    rect(f, x, y, w, h) { c.fillStyle = f; c.fillRect(x, y, w, h); },
    round(f, x, y, w, h, r) { c.fillStyle = f; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); },
    disc(f, x, y, r) { c.fillStyle = f; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fill(); },
    path(q) { c.beginPath(); for (let i = 0; i < q.length; i += 2) c.lineTo(q[i], q[i + 1]); },
    poly(f, ...q) { this.path(q); c.closePath(); c.fillStyle = f; c.fill(); },
    line(s, w, ...q) { this.path(q); c.strokeStyle = s; c.lineWidth = w; c.lineCap = 'round'; c.stroke(); c.lineCap = 'butt'; },
    turned(x, y, a, fn) { c.save(); c.translate(x, y); c.rotate(a); fn(); c.restore(); },
    within(q, fn) { c.save(); this.path(q); c.closePath(); c.clip(); fn(); c.restore(); },
    bolt(f, x, y, s) { this.path([[.25, -1], [-.55, .15], [0, .15], [-.25, 1], [.55, -.15], [0, -.15]].flatMap(([a, b]) => [x + a * s, y + b * s])); c.closePath(); c.strokeStyle = INK; c.lineWidth = 5; c.stroke(); c.fillStyle = f; c.fill(); },
    arch(f, x, y, r, foot) { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, Math.PI, 0); c.lineTo(x + r, foot); c.lineTo(x - r, foot); c.fill(); },
    coin(x, y) { this.disc(INK, x, y, 14); this.disc(HAZ, x, y, 11.5); this.dollar(INK, x, y, 17); },
    dollar(f, x, y, px) { c.fillStyle = f; c.font = `900 ${px}px "Arial Black",Arial,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('$', x, y + px * .04); },
    smoke(x, y, a, size, rise) { for (let i = 0; i < 3; i++) { const t = saw(a * .5 + i / 3); c.globalAlpha = (1 - t) * .85; this.disc('#cdd3d6', x + t * 11, y - t * rise, size * (.45 + t * .75)); } c.globalAlpha = 1; },
  });

  const TILES = {
    mine: { gauge: true, ground: '#6a4e33', badge: true, draw(k, v) {        // a drill boring into rock
      k.rect('#3e2d1d', 0, 58, 100, 42);
      for (const [x, y, r] of [[30, 82, 7], [84, 68, 5], [72, 90, 6]]) k.disc('#7b5e41', x, y, r);
      const d = v.w ? Math.sin(v.a * 20) * 1.2 : 0, bit = [36, 16 + d, 82, 16 + d, 59, 84 + d];
      k.rect(IRON, 44, 0, 30, 16 + d); k.poly(PALE, ...bit);
      k.within(bit, () => { for (let i = -1; i < 5; i++) { const y = i * 18 + saw(v.a * 1.3) * 18 + d; k.line(INK, 6, 32, y + 6, 86, y + 18); } });
      if (v.w && v.item) for (let i = 0; i < 4; i++) { const t = saw(v.a * 1.1 + i / 4), s = i % 2 ? 1 : -1; k.disc(v.item.c, 59 + s * (14 + t * 26), 60 - Math.sin(t * Math.PI) * 24 + t * 8, 4.5); }
    } },
    smelter: { gauge: true, ground: '#471f1a', badge: true, draw(k, v) {     // a crucible pouring metal
      const cold = '#7a3a22';
      k.rect('#2a1210', 24, 80, 76, 20);
      if (v.w) { k.rect(HOT, 46, 38, 9, 46); k.rect(GLOW, 49, 38, 4, 46); }
      k.rect(IRON, 30, 82, 42, 12); k.rect(v.w ? HOT : cold, 34, 82, 34, 5);
      k.turned(72, 34, v.w ? -.75 - .12 * Math.sin(v.a * 1.4) : -.25, () => { k.poly(METAL, -24, -20, 24, -20, 17, 24, -17, 24); k.poly(IRON, 6, -20, 24, -20, 17, 24, 4, 24); k.rect(v.w ? GLOW : cold, -20, -20, 40, 7); k.disc(INK, 0, 2, 5); });
      if (v.w) for (let i = 0; i < 3; i++) { const q = saw(v.a * .9 + i / 3); k.disc(GLOW, 50 + (i - 1) * 24 * q, 80 - 30 * q * (1.4 - q), 2.8 * (1 - q) + 1); }
    } },
    mill: { gauge: true, ground: '#4a4478', badge: true, draw(k, v) {        // a hammer striking a hot billet
      const t = saw(v.a * .9), up = Math.max(0, t < .7 ? 30 * ease(t / .7) : 30 * (1 - (t - .7) / .12));
      k.rect('#2c2850', 22, 78, 78, 22); k.rect(METAL, 30, 72, 60, 14); k.rect(v.w ? HOT : '#8b6a58', 36, 60, 48, 12); if (v.w) k.rect(GLOW, 40, 62, 40, 5);
      k.rect(PALE, 54, 0, 12, 40 - up); k.rect('#8ecae6', 36, 34 - up, 48, 24); k.rect('#5d9fbe', 36, 50 - up, 48, 8);
      if (v.w && t > .8) for (let i = 0; i < 6; i++) { const s = i < 3 ? -1 : 1, a = (i % 3) * .4, r = 8 + (t - .8) * 90; k.line(GLOW, 3.5, 60 + s * 26, 62, 60 + s * (26 + r * Math.cos(a)), 60 - r * Math.sin(a)); }
    } },
    wind: { gauge: true, ground: '#5b9cbc', draw(k, v) {                     // a large rotor
      const blades = (f, r, w) => { for (let i = 0; i < 3; i++) k.turned(60, 48, v.a * 2.6 + i * TAU / 3, () => k.poly(f, -w * .35, 0, -w, -r * .28, 0, -r, w * .35, 0)); };
      k.poly('#dfe5e8', 55, 50, 65, 50, 69, 100, 51, 100); k.poly('#aab5bb', 60, 50, 65, 50, 69, 100, 60, 100);
      if (v.w) for (let i = 0; i < 3; i++) { const x = saw(v.a * .7 + i * .37) * 130; k.line('rgba(255,255,255,.55)', 3, x, 14 + i * 32, x + 18, 14 + i * 32); }
      blades(INK, 46, 13); blades('#ffffff', 42, 9.5); k.disc(INK, 60, 48, 9); k.disc(HAZ, 60, 48, 5.5);
    } },
    hq: { ground: '#e2dcc6', draw(k, v) {                                    // the order's item dropping into a box
      const t = saw(v.a * .55), y = v.w ? 14 + 44 * t * t : 26;
      k.rect('#c4bb9b', 0, 86, 100, 14); k.rect('#6b1e33', 16, 44, 68, 12); if (v.item) item(k.c, v.item, 50, y, 15, 3);
      k.rect('#8d2f45', 12, 52, 76, 38); k.poly('#a94059', 12, 52, 2, 40, 16, 40, 26, 52); k.poly('#a94059', 88, 52, 98, 40, 84, 40, 74, 52);
      k.poly('#fff', 44, 58, 56, 58, 56, 70, 66, 70, 50, 85, 34, 70, 44, 70);
    } },
    space: { ground: '#4a5a4f', draw(k, v) {                                 // a hard hat over a barrier: what is being built is a surprise
      const b = v.w ? -2.5 * Math.abs(Math.sin(v.a * 4)) : 0, dome = (f, r) => { k.c.fillStyle = f; k.c.beginPath(); k.c.arc(50, 55 + b, r, Math.PI, 0); k.c.fill(); };
      k.rect(EARTH, 0, 78, 100, 22); k.rect(HAZ, 0, 80, 100, 13);
      k.within([0, 80, 100, 80, 100, 93, 0, 93], () => { for (let q = 0; q < 7; q++) k.poly(INK, q * 18 - 6, 93, q * 18 + 3, 93, q * 18 + 11, 80, q * 18 + 2, 80); });
      dome(INK, 37); dome(HAZ, 33);
      k.c.globalAlpha = .45; k.line('#ffffff', 5, 27, 44 + b, 33, 35 + b); k.c.globalAlpha = 1;
      k.line('#b98d12', 4, 33, 54 + b, 36, 32 + b); k.line('#b98d12', 4, 67, 54 + b, 64, 32 + b);
      k.round(INK, 40, 13 + b, 20, 43, 7); k.round('#ffe27a', 43, 16 + b, 14, 38, 5);          // the ridge over the top
      k.round(INK, 5, 51 + b, 90, 17, 8); k.round(HAZ, 9, 55 + b, 82, 9, 4);                  // the brim
    } },
    assembler: { ground: '#27506f', badge: true, draw(k, v) {                // a robot arm over a belt, moving the product
      k.rect(INK, 0, 64, 100, 12); for (let i = -1; i < 5; i++) k.rect(IRON, (i + saw(v.a * .5)) * 24, 66, 12, 4);
      const s = ease(tri(v.a * .4)), ex = 48 - 16 * s, ey = 22 + 4 * s, hx = 78 - 50 * s, hy = 40 + 6 * Math.cos(s * TAU);
      k.rect(HAZ, 10, 6, 28, 9);
      k.line(INK, 15, 24, 14, ex, ey, hx, hy - 8); k.line(HAZ, 10, 24, 14, ex, ey, hx, hy - 8); k.disc(INK, ex, ey, 6); k.disc(INK, 24, 14, 5);
      k.line(PALE, 5, hx - 9, hy + 5, hx - 9, hy - 5, hx + 9, hy - 5, hx + 9, hy + 5); if (v.item) item(k.c, v.item, hx, hy + 9, 8, 3);
    } },
    store: { badge: true, draw(k, v) {                                       // an open shed, with a crate for each eighth it is full
      k.poly('#d0a35a', 4, 28, 50, 5, 96, 28, 96, 34, 4, 34); k.rect('#8a6534', 9, 34, 82, 42); k.rect(DEEP, 18, 38, 64, 38);
      for (let i = 0; i < Math.min(8, Math.ceil(v.fill * 8)); i++) { const x = 19 + (i % 4) * 15.6, y = 58 - Math.floor(i / 4) * 18; k.rect('#c98f45', x, y, 14, 17); k.line('#7b5425', 2, x + 2, y + 2, x + 12, y + 15); }
    } },
    market: { badge: true, draw(k, v) {                                      // a stall; a coin rises from it with each sale
      k.rect('#75583a', 12, 32, 6, 44); k.rect('#75583a', 82, 32, 6, 44); k.rect('#a97b4b', 7, 56, 86, 20); k.rect('#c99a63', 5, 53, 90, 7);
      for (let i = 0; i < 6; i++) { const f = i % 2 ? '#f3f0e4' : '#c93d5b', x = 5 + i * 15; k.rect(f, x, 10, 15.2, 20); k.disc(f, x + 7.5, 30, 7.6); }
      if (v.w) { k.c.globalAlpha = Math.max(0, Math.min(1, 2 - 2 * v.sale)); k.coin(50, 50 - v.sale * 26); k.c.globalAlpha = 1; } else k.coin(50, 48);
    } },
    exchange: { ground: '#1f3a33', draw(k, v) {                              // a share price climbing across a board, over a row of columns
      k.rect(PALE, 6, 6, 88, 44); k.rect(DEEP, 10, 10, 80, 36);
      const y = i => 30 - 9 * Math.sin(i * 1.3) - 6 * Math.sin(i * 0.47 + 1), n = Math.floor(v.a * 2), pts = [];
      for (let i = 0; i < 9; i++) pts.push(14 + i * 9, y(n + i));
      k.line('#74d391', 4, ...pts); k.disc(HAZ, pts[16], pts[17], 5);
      k.rect(PALE, 6, 52, 88, 5); for (let i = 0; i < 5; i++) k.rect(PALE, 11 + i * 17.5, 57, 8, 19);
    } },
    plant: { draw(k, v) {                                                    // a powerhouse with a striped chimney
      k.rect('#454f55', 0, 68, 100, 32); if (v.w) k.smoke(68, 12, v.a, 10, 16);
      k.poly(PALE, 60, 14, 76, 14, 80, 74, 56, 74); k.poly('#c9493a', 59.5, 20, 76.5, 20, 77.3, 32, 58.8, 32); k.poly('#c9493a', 58, 44, 78, 44, 78.8, 56, 57.2, 56);
      k.rect('#77848c', 8, 38, 50, 36); k.rect('#929fa7', 6, 34, 54, 6); k.disc(INK, 32, 56, 15); k.bolt(v.w ? HAZ : JOINT, 32, 56, 15);
    } },
    solar: { draw(k, v) {                                                    // a panel that follows the sun across the sky; by night there is none
      const t = saw(v.day) * 2, day = t < 1, an = Math.PI * (1.15 + .7 * t);
      k.rect(day ? '#2d4a78' : '#1b2438', 0, 0, 100, 68); k.rect(EARTH, 0, 68, 100, 32);
      if (day) { const x = 50 + 38 * Math.cos(an), y = 44 + 36 * Math.sin(an); k.disc('rgba(244,197,49,.3)', x, y, 17 + 2 * Math.sin(v.a * 4)); k.disc(HAZ, x, y, 11); }
      else for (const [x, y] of [[20, 14], [44, 26], [66, 10], [84, 24]]) k.disc(PALE, x, y, 2.2);
      k.rect(METAL, 46, 50, 8, 24); k.turned(50, 52, day ? (t - .5) * .8 : 0, () => { k.rect(PALE, -40, -10, 80, 20); for (let i = 0; i < 4; i++) k.rect('#1d4fa0', -37 + i * 19, -7, 16.5, 14); });
    } },
    geo: { ground: EARTH, draw(k, v) {                                       // a well down to hot rock, steam rising from the top
      k.rect('#2d4a5e', 0, 0, 100, 34); k.rect('#46382a', 0, 50, 100, 26); k.rect(v.w ? HOT : '#7a3a22', 0, 66, 100, 10);
      if (v.w) { k.smoke(30, 16, v.a, 9, 14); for (let i = 0; i < 4; i++) k.disc(GLOW, 12 + i * 26, 71 + 2 * Math.sin(v.a * 3 + i * 2), 3); }
      k.rect(INK, 24, 14, 12, 56); k.rect(PALE, 26, 14, 8, 54);
      if (v.w) for (let i = 0; i < 3; i++) k.rect(HOT, 27, 62 - saw(v.a * .8 + i / 3) * 44, 6, 6);
      k.rect('#77848c', 40, 18, 50, 20); k.rect('#929fa7', 38, 14, 54, 6); k.rect(IRON, 34, 24, 8, 6); k.bolt(v.w ? HAZ : JOINT, 66, 40, 16);
    } },
    battery: { draw(k, v) {                                                  // an upright cell with five charge bars
      k.rect(PALE, 40, 5, 20, 9); k.round(PALE, 25, 12, 50, 64, 6); k.rect(DEEP, 31, 18, 38, 52);
      const n = v.fill * 5; for (let i = 0; i < 5; i++) if (i < n) { k.c.globalAlpha = i + 1 > n && v.w ? .4 + .6 * tri(v.a) : 1; k.rect(HAZ, 33, 61 - i * 10, 34, 8); } k.c.globalAlpha = 1;
    } },
  };

  function draw(ctx, type, x, y, s, v) {
    const d = TILES[type], k = pen(ctx), u = 100 / s;
    ctx.save(); ctx.translate(x - s / 2, y - s / 2); ctx.scale(s / 100, s / 100); ctx.lineJoin = 'round'; ctx.setLineDash([]);
    k.within([0, 0, 100, 0, 100, 100, 0, 100], () => {
      k.rect(d.ground || FLOOR2, 0, 0, 100, 100); d.draw(k, v);
      if (d.gauge) { k.rect(INK, 0, 0, 22, 100); for (let i = 0; i < 3; i++) k.rect(i < v.level ? HAZ : JOINT, 9, 68 - i * 28, 9, 22); }
      else if (type !== 'hq' && type !== 'space') { k.rect(DEEP, 0, 76, 100, 24); for (let i = 0; i < 3; i++) k.rect(i < v.level ? HAZ : JOINT, 10 + i * 19, 80, 15, 10); }
    });
    if (d.badge && v.item) { k.disc(INK, 82, 82, 17); item(ctx, v.item, 82, 82, 11, 2); }
    ctx.strokeStyle = v.edge; ctx.lineWidth = v.lw * u; ctx.strokeRect(0, 0, 100, 100);
    ctx.restore();
  }
  return { item, draw, TYPES: Object.keys(TILES) };
})();
