import { handleClimateRoute, createClimateContext } from '../supabase/functions/climate/core.mjs';
const req = new Request('https://x/api/climate/heat?lat=28.2282&lon=112.9388');
const ctx = createClimateContext({ dataMode:'live', fetch: async (u, o) => { try { const r = await globalThis.fetch(u, o); console.error('FETCH', o && o.headers && o.headers['User-Agent'], '->', r.status, String(u).slice(0,120)); return r; } catch (e) { console.error('FETCHERR', e.message); throw e; } } });
const res = await handleClimateRoute(req, async () => null, ctx);
console.log(res.status, JSON.stringify(await res.clone().json()).slice(0,320));
