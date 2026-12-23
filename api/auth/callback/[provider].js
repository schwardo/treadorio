import { auth, guard } from '../../_lib/live.js';
export const GET = guard(auth.callback);
