import { dialFor } from './dial.js';
import { appToken } from './vault.js';

// ---- Square accounts. Accounts connected with the "Connect to Square" button keep their tokens in the Store ("acct:<merchantId>").
// The app's own token (saved in the admin, or the optional SQUARE_ACCESS_TOKEN secret) works as one more account. Tokens are never sent to the admin page.
export const SQ_BASE = env => env.SQUARE_API || 'https://connect.squareup.com';
export const oauthReady = env => !!(env.SQUARE_APP_ID && env.SQUARE_APP_SECRET);
export const SCOPES = 'MERCHANT_PROFILE_READ+PAYMENTS_READ+ORDERS_READ+LOYALTY_READ+CUSTOMERS_READ+CUSTOMERS_WRITE';
export const MID = /^[\w-]{1,64}$/;
export async function oauthPost(env, path, body, headers = {}) {
  const r = await fetch(SQ_BASE(env) + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Square-Version': '2024-10-17', ...headers }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.errors?.[0]?.detail || d.message || `Square returned ${r.status}`);
  return d;
}
// A connected account's access token, renewed when it is within 7 days of expiring (Square tokens last 30 days).
export async function accountToken(env, store, a) {
  if (a.refreshToken && a.expiresAt && Date.parse(a.expiresAt) - Date.now() < 7 * 864e5 && oauthReady(env)) {
    try {
      const d = await oauthPost(env, '/oauth2/token', { client_id: env.SQUARE_APP_ID, client_secret: env.SQUARE_APP_SECRET, grant_type: 'refresh_token', refresh_token: a.refreshToken });
      a = { ...a, accessToken: d.access_token, expiresAt: d.expires_at, error: '' };
    } catch (e) { a = { ...a, error: 'Could not renew the connection: ' + e.message }; }
    await store.put('acct:' + a.id, a);
  }
  return a.accessToken;
}
export async function tokenFor(env, store, merchantId) {
  const a = merchantId && await store.get('acct:' + merchantId);
  if (a) return accountToken(env, store, a);
  const own = await appToken(env, store);
  if (own && merchantId) { // a sale of another Square account (e.g. one that was disconnected) must never be read with the app's own token
    const m = (await store.get('cache:branches'))?.m || {}, ownId = Object.entries(m).find(([, x]) => x.source === 'secret')?.[0];
    if (ownId && ownId !== 'secret' && ownId !== merchantId) return null;
  }
  return own || null;
}
// The token that belongs to one Square account (by merchant id): a connected account's own, or the app's own token when that is the account.
// Never another account's token: Square refuses it with "Not authorized".
export async function tokenOfAccount(env, store, info, mid) {
  if (!mid) return null;
  if (await store.get('acct:' + mid)) return tokenFor(env, store, mid);
  return info?.m?.[mid]?.source === 'secret' ? (await appToken(env, store)) || null : null;
}
export async function allTokens(env, store) {
  const out = [];
  for (const [, a] of await store.list('acct:')) out.push({ id: a.id, tok: await accountToken(env, store, a) });
  const own = await appToken(env, store); // the token saved in the admin, else the SQUARE_ACCESS_TOKEN secret
  if (own) out.push({ id: '', tok: own });
  return out;
}
// What Square tells us about every connected account: business details, branches and which account owns each branch. Cached for an hour.
export async function squareInfo(env, store, force) {
  const c = await store.get('cache:branches');
  if (!force && c && c.m && c.v === 2 && Date.now() - c.at < 3600e3) return c;
  const names = {}, acct = {}, m = {}, locs = []; let firstErr = null;
  for (const { id, tok } of await allTokens(env, store)) {
    try {
      const [me, ls] = await Promise.all([sq(env, '/v2/merchants/me', {}, tok).catch(() => ({})), sq(env, '/v2/locations', { version: '2026-08-19' }, tok).catch(() => sq(env, '/v2/locations', {}, tok))]);
      const mer = me.merchant || {}, mid = id || mer.id || 'secret';
      if (!id && m[mid]) continue; // the secret token belongs to an account that is already connected
      m[mid] = { businessName: mer.business_name || '', country: mer.country || '', currency: mer.currency || '', source: id ? 'oauth' : 'secret' };
      for (const l of ls.locations || []) { names[l.id] = l.name || l.business_name || l.id; acct[l.id] = mid; locs.push({ ...squareLocation(l), accountId: mid }); }
    } catch (e) { firstErr ||= e; if (id) m[id] = { businessName: '', country: '', currency: '', source: 'oauth', error: e.message }; }
  }
  if (firstErr && !locs.length) { if (force) throw firstErr; if (c?.m) return c; }
  const v = { at: Date.now(), v: 2, names, acct, m, locs };
  if (Object.keys(m).length) await store.put('cache:branches', v);
  return v;
}

// ---- Signups -> Square customers. Someone who signs up on a receipt is added to that account's Square customer list,
// unless a customer with the same email (or phone number) is already there. Nothing existing is ever changed.
const KEEP_ZERO = ['39', '378']; // dialing codes where the leading 0 stays (Italy, San Marino, Vatican)
export function normPhone(v, country) {
  v = String(v || '').trim().replace(/[\s().-]/g, '');
  if (!/^\+?\d{7,15}$/.test(v)) return '';
  const cc = dialFor(country); // a local number with a leading 0 gets the shop's country code (from Square)
  if (/^00\d{7,13}$/.test(v)) return '+' + v.slice(2); // 0039... -> +39...
  if (!cc || !/^0\d{6,12}$/.test(v)) return v;
  return '+' + cc + (KEEP_ZERO.includes(cc) ? v : v.slice(1)); // a few countries (Italy) keep the 0 after the country code
}
async function addToSquare(env, tok, d) {
  const call = (path, body) => sq(env, path, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(5000) }, tok);
  const find = async filter => (await call('/v2/customers/search', { query: { filter }, limit: 1 })).customers?.[0];
  try {
    let f = await find({ email_address: { exact: d.email } }) || (d.phone && await find({ phone_number: { exact: d.phone } }));
    if (f) return { square: 'existing', customerId: f.id };
    const [given, ...rest] = String(d.name || '').split(/\s+/).filter(Boolean);
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(d.email)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
    const body = { idempotency_key: 'su-' + hash, given_name: given, family_name: rest.join(' ') || undefined, email_address: d.email, phone_number: d.phone || undefined, note: 'Added from the receipt page' };
    let made;
    try { made = await call('/v2/customers', body); }
    catch (e) { if (!d.phone || e.status === 401 || e.status === 403) throw e; made = await call('/v2/customers', { ...body, phone_number: undefined }); } // Square refused the phone format: keep the person, drop the phone
    return { square: 'added', customerId: made?.customer?.id };
  } catch (e) { return { square: 'failed', squareError: String(e.message || e).slice(0, 160) }; }
}
// Receipt pages: the shop's own WhatsApp button needs a country code; when none is typed in the admin, take Square's.
export async function withWaCountry(env, store, cfg, mid = '') { return cfg.whatsapp?.button && !cfg.whatsapp.country ? { ...cfg, whatsapp: { ...cfg.whatsapp, country: dialFor(await shopCountry(env, store, mid)) } } : cfg; }
// The country Square reports for the shop (first connected account), e.g. "US". Empty when unknown.
export async function shopCountry(env, store, mid) { try { const m = (await squareInfo(env, store)).m; return mid && m[mid] ? m[mid].country || '' : Object.values(m).find(x => x.country)?.country || ''; } catch { return ''; } }
export async function signupToSquare(env, store, mid, d) {
  const tok = (await tokenFor(env, store, mid)) || (mid ? '' : (await allTokens(env, store))[0]?.tok); // a known account is never swapped for another one
  if (!tok) return { square: 'failed', squareError: 'No Square account is connected.' };
  const country = await shopCountry(env, store, mid);
  return addToSquare(env, tok, { ...d, phone: normPhone(d.phone, country) });
}

// ---- Own loyalty program. A sale with a Square customer attached earns one stamp (once per order, so split bills count once).
// It works without the customer tapping anything. Reading the customer's name and phone only fills the admin list.
// Smallest-unit factor of a currency: 100 for most, 1 for yen, 1000 for dinar. The loyalty minimum is typed in normal money (e.g. 1000 yen).
const minorUnits = cur => { try { return 10 ** new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits; } catch { return 100; } };
export const loyaltyMin = (cfg, cur) => Math.round((cfg.loyalty.minAmount || 0) * minorUnits(cur));
export async function awardLoyalty(env, store, cfg, p, mid, tok, o, cust) {
  const amount = o?.total_money?.amount ?? p.total_money?.amount ?? 0;
  if (amount < loyaltyMin(cfg, o?.total_money?.currency || p.total_money?.currency)) return;
  const m = await store.awardStamp(mid, p.customer_id, p.order_id || p.id);
  if (m && !m.name && !m.phone && !m.email && tok) {
    const c = cust || (await sq(env, `/v2/customers/${encodeURIComponent(p.customer_id)}`, {}, tok)).customer || {};
    await store.setMember(mid, p.customer_id, { name: [c.given_name, c.family_name].filter(Boolean).join(' '), phone: c.phone_number || '', email: c.email_address || '' });
  }
}

// Square location names (id -> name), so registers can say which branch they belong to.
export async function branchNames(env, store) { try { return (await squareInfo(env, store)).names; } catch { return {}; } }

// Square API helper (production by default; set SQUARE_API for sandbox).
export async function sq(env, path, init = {}, tok = env.SQUARE_ACCESS_TOKEN) {
  const { version, ...rest } = init; // optional newer API version for one call (the return policy and receipt text fields exist only from 2026-08-19)
  const r = await fetch(`${SQ_BASE(env)}${path}`, { signal: AbortSignal.timeout(10000), ...rest, // a slow Square call cannot hang a tap or webhook for long
    headers: { Authorization: `Bearer ${tok}`, 'Square-Version': version || '2024-10-17', 'Content-Type': 'application/json' } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.errors?.[0]?.detail || `Square returned ${r.status}`), { status: r.status });
  return d;
}

// Refunds Square lists for one payment. Cash refunds made at the register often have no refund id on the payment, but they are in this list.
export async function refundsOfPayment(env, tok, p) {
  const q = new URLSearchParams({ location_id: p.location_id, begin_time: new Date((Date.parse(p.created_at) || Date.now()) - 60e3).toISOString(), sort_order: 'ASC', limit: '100' });
  const out = []; let cursor = '';
  for (let i = 0; i < 3; i++) { // up to 300 refunds after the sale
    if (cursor) q.set('cursor', cursor);
    const d = await sq(env, '/v2/refunds?' + q, {}, tok);
    for (const f of d.refunds || []) if (f.payment_id === p.id) out.push(f);
    cursor = d.cursor; if (!cursor) break;
  }
  return out;
}

// Square Loyalty balance, looked up when the receipt is opened so it includes this purchase. Best effort.
export async function loyaltyFor(env, store, customerId, tok, mid = '') {
  try {
    const pk = 'cache:loyaltyProgram' + (mid ? ':' + mid : '');
    let prog = await store.get(pk);
    if (!prog || Date.now() - prog.at > 3600e3) { prog = { at: Date.now(), program: (await sq(env, '/v2/loyalty/programs/main', {}, tok)).program || null }; await store.put(pk, prog); }
    if (!prog.program || prog.program.status !== 'ACTIVE') return undefined;
    const acc = (await sq(env, '/v2/loyalty/accounts/search', { method: 'POST', body: JSON.stringify({ query: { customer_ids: [customerId] }, limit: 1 }) }, tok)).loyalty_accounts?.[0];
    if (!acc) return undefined;
    const tiers = (prog.program.reward_tiers || []).slice().sort((a, b) => a.points - b.points), bal = acc.balance || 0;
    const next = tiers.find(t => t.points > bal), got = tiers.filter(t => t.points <= bal).pop();
    return { balance: bal, term: prog.program.terminology?.other || 'points', nextPoints: next?.points, nextName: next?.name, canRedeem: got?.name };
  } catch { return undefined; }
}

// Sample receipt for test mode (never a real sale).
// Optional: take social links, return policy and custom text live from this branch's Square location (cached for an hour).
// Used by the real receipt and by the admin preview, so both always look the same.
export async function withSquareNotes(env, store, cfg, r, loc, fallbackFirst) {
  if (!(cfg.fromSquare.social || cfg.fromSquare.policy || cfg.fromSquare.text)) return { cfg, r };
  try {
    const L = (await squareInfo(env, store)).locs, id = r.locationId || loc, q = L.find(l => l.id === id) || (fallbackFirst ? L[0] : null);
    if (q) {
      if (cfg.fromSquare.social) { const sc = [['Instagram', q.instagram], ['Facebook', q.facebook], ['X', q.twitter]].filter(x => x[1]).map(([name, url]) => ({ name, url })); if (sc.length) cfg = { ...cfg, social: sc }; }
      r = { ...r, sqNote: { policy: cfg.fromSquare.policy ? q.returnPolicy : '', text: cfg.fromSquare.text ? q.receiptText : '' } };
    }
  } catch {}
  return { cfg, r };
}

// Items from the Square catalog, for the admin "Test sale" tab (cached 10 minutes per account).
export async function catalogItems(env, store, loc) {
  const info = await squareInfo(env, store), mid = loc && info.acct[loc], toks = await allTokens(env, store);
  const own = mid ? await tokenOfAccount(env, store, info, mid) : null, t = mid ? (own ? { id: mid, tok: own } : null) : toks[0];
  if (!t || !t.tok) return { items: [], error: mid ? 'This branch belongs to a Square account that is not connected. Reconnect it on the Locations tab.' : 'Square is not connected yet.' };
  const key = 'cache:catalog:' + (t.id || 'secret'), c = await store.get(key);
  if (c && Date.now() - c.at < 600e3) return c;
  const items = []; let cursor = '';
  for (let i = 0; i < 6; i++) {
    const d = await sq(env, '/v2/catalog/list?types=ITEM' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''), {}, t.tok);
    for (const o of d.objects || []) {
      if (o.is_deleted || o.type !== 'ITEM' || !o.item_data) continue;
      const vs = (o.item_data.variations || []).map(v => ({ id: v.id, name: String(v.item_variation_data?.name || '').slice(0, 60), price: Number(v.item_variation_data?.price_money?.amount ?? 0), currency: v.item_variation_data?.price_money?.currency || '' }));
      if (vs.length) items.push({ id: o.id, name: String(o.item_data.name || '').slice(0, 80), variations: vs });
    }
    cursor = d.cursor || ''; if (!cursor) break;
  }
  items.sort((a, b) => a.name.localeCompare(b.name));
  const out = { at: Date.now(), items: items.slice(0, 600) };
  await store.put(key, out);
  return out;
}

const handle = v => /^[\w.]{1,40}$/.test(v || '') ? v : '';
function squareLocation(l) {
  const a = l.address || {};
  return {
    id: l.id, name: l.name || '', businessName: l.business_name || '', status: l.status, timezone: l.timezone || '', currency: l.currency || '',
    address: [a.address_line_1, a.address_line_2, a.locality, a.administrative_district_level_1, a.postal_code].filter(Boolean).join(', '),
    phone: l.phone_number || '', website: l.website_url || '', email: l.business_email || '', logoUrl: l.logo_url || '',
    instagram: handle(l.instagram_username) ? 'https://instagram.com/' + l.instagram_username : '',
    twitter: handle(l.twitter_username) ? 'https://x.com/' + l.twitter_username : '',
    facebook: /^https?:\/\//.test(l.facebook_url || '') ? l.facebook_url : '',
    returnPolicy: String(l.return_policy || '').slice(0, 1000), receiptText: String(l.custom_receipt_text || '').slice(0, 1000)
  };
}
