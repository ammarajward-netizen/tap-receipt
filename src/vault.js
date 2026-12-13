// The Square token can be pasted in the admin instead of being set as a Cloudflare secret.
// It is kept ENCRYPTED (AES-GCM; the key is derived from ADMIN_TOKEN, which only lives in Cloudflare), is write-only
// (the admin page can set or remove it but never read it back), and a new token is tested with Square before it replaces anything.
// If ADMIN_TOKEN is ever changed the saved token can no longer be read: it is then ignored and the Cloudflare secret (if any) is used.
import { hmac } from './util.js';

const KEY = 'meta:apptoken';
const b64 = u8 => btoa(String.fromCharCode(...u8));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const aesKey = async env => crypto.subtle.importKey('raw', await hmac(env.ADMIN_TOKEN, 'square-token-vault-v1'), 'AES-GCM', false, ['encrypt', 'decrypt']);

export const looksLikeToken = t => typeof t === 'string' && /^[A-Za-z0-9_.~+\/=-]{20,400}$/.test(t);

export async function saveToken(env, store, token) {
  if (!env.ADMIN_TOKEN) throw new Error('ADMIN_TOKEN is not set.');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), new TextEncoder().encode(token)));
  await store.put(KEY, { v: 1, iv: b64(iv), ct: b64(ct), at: Date.now() }); await store.del('meta:tokenFail');
}
export const clearToken = async store => { await store.del(KEY); await store.del('meta:tokenFail'); };

// The saved token, or '' when none is saved or it cannot be decrypted any more.
export async function savedToken(env, store) {
  const s = await store.get(KEY);
  if (!s || !env.ADMIN_TOKEN) return '';
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(s.iv) }, await aesKey(env), unb64(s.ct))); } catch { return ''; }
}
// The token the app itself uses: the one saved in the admin, else the SQUARE_ACCESS_TOKEN secret.
export async function appToken(env, store) { return (await savedToken(env, store)) || env.SQUARE_ACCESS_TOKEN || ''; }

// Where the token in use comes from, for the admin page (never the token itself).
export async function tokenInfo(env, store) {
  const s = await store.get(KEY), mine = s ? await savedToken(env, store) : '';
  return { source: mine ? 'admin' : env.SQUARE_ACCESS_TOKEN ? 'secret' : 'none', unreadable: !!s && !mine, savedAt: mine ? s.at : null };
}
