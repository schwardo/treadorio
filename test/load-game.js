// The game's script, loaded without a page: what play/game.js exports when there is no document.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import '../play/check.js';

// `edit` may change the script first (dev/sim.js leaves a part out).
export function loadGame(edit = src => src) {
  const src = readFileSync(new URL('../play/game.js', import.meta.url), 'utf8'), mod = { exports: {} };
  new Function('module', 'require', edit(src))(mod, createRequire(import.meta.url));
  return mod.exports;
}
