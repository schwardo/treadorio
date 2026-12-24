// The deployed functions' saves.
import { makeHandlers } from './saves.js';
import { auth } from './live.js';
import { blob } from './blob.js';

export const { save, games } = makeHandlers(blob, { player: auth.player });
