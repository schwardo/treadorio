import { auth, guard } from '../_lib/live.js';
export const POST = guard(auth.logout);
