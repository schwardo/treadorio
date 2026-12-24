'use strict';
// Draws the buildings in the map key, working, with the game's own pictures.
{
  const ITEM = { mine: { c: '#7c95b4', shape: 'circle' }, smelter: { c: '#dde7f2', shape: 'square' }, assembler: { c: '#62c98a', shape: 'chip' }, mill: { c: '#8ecae6', shape: 'bar' },
    store: { c: '#9fb4cc', shape: 'hex' }, market: { c: '#c9a0f2', shape: 'ring' }, hq: { c: '#9fb4cc', shape: 'hex' } };
  const all = [...document.querySelectorAll('[data-tile]')], still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const paint = a => all.forEach((cv, i) => {
    const c = cv.getContext('2d'), type = cv.dataset.tile; c.clearRect(0, 0, 96, 96);
    treadorioTiles.draw(c, type, 48, 48, 88, { a: a + i * 0.7, w: true, level: 2, edge: '#74d391', lw: 6, item: ITEM[type], fill: 0.7, sale: (a * 0.6) % 1, day: 0.1 + 0.3 * ((a / 12) % 1) });
  });
  paint(1.3);
  if (!still) setInterval(() => { if (!document.hidden) paint(1.3 + performance.now() / 1000); }, 50);
}
