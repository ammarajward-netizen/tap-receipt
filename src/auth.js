import { hmac, safeEq } from './util.js';

// The address Square calls. Uses SQUARE_NOTIFICATION_URL when it is set to a real address (older setups); otherwise the Worker's own address.
// Safe: a forged request still needs the signature key, so a made-up Host header cannot pass.
export const webhookUrl = (env, u) => (env.SQUARE_NOTIFICATION_URL && !/CHANGE-ME/i.test(env.SQUARE_NOTIFICATION_URL)) ? env.SQUARE_NOTIFICATION_URL : u.origin + '/webhook';
// Signature key: the Cloudflare secret wins; otherwise the key saved by "Create the webhook for me" (admin).
export const sigKey = async (env, store) => env.SQUARE_WEBHOOK_SIGNATURE_KEY || (await store.get('meta:sigkey')) || '';
export async function verifySquare(env, body, sig, u, store) {
  const key = await sigKey(env, store);
  if (!key || !sig) return false; // fail closed
  return safeEq(btoa(String.fromCharCode(...await hmac(key, webhookUrl(env, u) + body))), sig);
}
// Private bookmark link for the Sales page (no password): /s/<key>. The key is derived from ADMIN_TOKEN, so it needs no new secret.
export const salesKey = async env => [...await hmac(env.ADMIN_TOKEN, 'sales-link-v1')].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);

// Admin sign-in. The cookie holds the time it was made plus a signature of that time and the "sign-out counter" (meta:sessgen).
// So a session really ends after 7 days on the server, and "Sign out" cancels every session by raising the counter.
const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
const SESSION_MS = 7 * 864e5;
const sessionGen = async store => (await store.get('meta:sessgen')) || 0;
export async function newSession(env, store) { const ts = Date.now(); return ts + '.' + hex(await hmac(env.ADMIN_TOKEN, `admin-session-v2:${ts}:${await sessionGen(store)}`)); }
export const revokeSessions = async store => store.put('meta:sessgen', (await sessionGen(store)) + 1);

// Wrong-guess lockout (5 wrong in a row = 15 minutes), counted per visitor address. Used by the sign-in form AND by the Bearer header.
export const clientIp = req => (req.headers.get('CF-Connecting-IP') || 'x').replace(/[^\w:.]/g, '').slice(0, 45);
export async function isLocked(store, ip) { const f = await store.get('auth:fails:' + ip); return !!f && Date.now() < f.until; }
export async function failedAttempt(store, ip) {
  const f = (await store.get('auth:fails:' + ip)) || { n: 0, until: 0 }, n = f.n + 1;
  await store.put('auth:fails:' + ip, n >= 5 ? { n: 0, until: Date.now() + 15 * 60e3, at: Date.now() } : { n, until: 0, at: Date.now() });
}
export const clearFails = (store, ip) => store.put('auth:fails:' + ip, { n: 0, until: 0 });

export async function isAdmin(req, env, store) {
  if (!env.ADMIN_TOKEN) return false;
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (bearer && await safeEq(bearer, env.ADMIN_TOKEN)) return true;
  const c = (req.headers.get('Cookie') || '').match(/(?:^|; )ra_session=(\d{10,15})\.([0-9a-f]{64})/);
  if (!c) return false;
  const ts = +c[1], age = Date.now() - ts;
  if (age > SESSION_MS || age < -60e3) return false;
  return safeEq(c[2], hex(await hmac(env.ADMIN_TOKEN, `admin-session-v2:${ts}:${await sessionGen(store)}`)));
}
