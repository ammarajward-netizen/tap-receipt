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

export const sessionValue = async env => [...await hmac(env.ADMIN_TOKEN, 'admin-session-v1')].map(b => b.toString(16).padStart(2, '0')).join('');
export async function isAdmin(req, env) {
  if (!env.ADMIN_TOKEN) return false;
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (bearer && await safeEq(bearer, env.ADMIN_TOKEN)) return true;
  const c = (req.headers.get('Cookie') || '').match(/(?:^|; )ra_session=([0-9a-f]+)/);
  return !!c && await safeEq(c[1], await sessionValue(env));
}
