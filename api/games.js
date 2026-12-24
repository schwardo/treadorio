import { guard } from './_lib/live.js';
import { games } from './_lib/store.js';
export const GET = guard(games.GET);
export const PUT = guard(games.PUT);
export const DELETE = guard(games.DELETE);
