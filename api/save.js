import { guard } from './_lib/live.js';
import { save } from './_lib/store.js';
export const GET = guard(save.GET);
export const PUT = guard(save.PUT);
