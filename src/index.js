// Tap-for-receipt on Cloudflare Workers + Durable Object (strongly consistent storage), with an admin panel.
import { DurableObject } from 'cloudflare:workers';
import BASE_CONFIG from '../config.json';
import ADMIN_HTML from './admin.html';
import SALES_HTML from './sales.html';
import { ICON_B64 } from './icon.js';
import { SQ_FONTS } from './fonts.js';
import { H2C_B64 } from './html2canvas.js';
import makeRender from './render.js';
import { sanitizeConfig, effectiveConfig, LABELS } from './config-util.js';
import { qrSvg, qrFill } from './qr.js';
import { VERSION, BUILD_DATE } from './version.js';
import { dialFor } from './dial.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Square amounts are in the currency's smallest unit (cents, but whole yen, or 1/1000 dinar), so use the currency's own digits.
const money = (m, cur) => {
  if (m == null) return '';
  cur = /^[A-Za-z]{3}$/.test(cur || '') ? cur.toUpperCase() : 'USD';
  try {
    const f = new Intl.NumberFormat('en', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol' });
    return f.format(m / 10 ** f.resolvedOptions().maximumFractionDigits);
  } catch { return (m / 100).toFixed(2) + ' ' + cur; }
};
const SEC = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Robots-Tag': 'noindex, nofollow' };
const html = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html;charset=utf-8', ...SEC } });
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...SEC } });
const msg = t => html(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font:18px system-ui;display:grid;place-items:center;height:100vh;margin:0;text-align:center;padding:24px"><p>${t}</p>`);
const LOGIN = (err = '') => html(`<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name=color-scheme content="light dark"><title>Receipt admin</title>
<style>:root{--page:#f2f2f7;--card:#fff;--ink:#1e293b;--mute:#64748b;--line:#e2e8f0;--ctl:#f1f3f6;--ac:#2f6fdb;--aci:#fff;--bad:#d14343}
@media(prefers-color-scheme:dark){:root{--page:#1c1e20;--card:#191b1c;--ink:#e8eaed;--mute:#9aa0a6;--line:#2b2e31;--ctl:#232527;--ac:#0a84ff;--aci:#00121f;--bad:#ff453a}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;background:var(--page);color:var(--ink);font:16px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,system-ui,"Segoe UI",Roboto,sans-serif}
form{width:min(360px,100%);background:var(--card);border:1px solid var(--line);border-radius:16px;padding:28px 24px;display:grid;gap:14px;justify-items:stretch}
svg{width:48px;height:48px;border-radius:12px;justify-self:center}h1{margin:0;font-size:1.3rem;font-weight:800;letter-spacing:-.02em;text-align:center}p.s{margin:-8px 0 4px;text-align:center;color:var(--mute);font-size:.92rem}
input,button{font:inherit;min-height:48px;border-radius:12px;padding:0 14px;width:100%}input{border:1.5px solid transparent;background:var(--ctl);color:var(--ink)}
input:focus{outline:none;border-color:var(--ac)}button{border:0;background:var(--ac);color:var(--aci);font-weight:600;cursor:pointer;transition:transform .2s}button:active{transform:scale(.97)}button:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
#e{margin:0;color:var(--bad);font-size:.9rem;text-align:center;min-height:1.2em}</style>
<body><form id=f><svg viewBox="0 0 32 32" aria-hidden=true><rect width=32 height=32 rx=8 fill="#1b2232"/><rect x=7 y=8 width=13 height=16 rx=3 fill="#2f6fdb"/><rect x=12 y=11 width=13 height=16 rx=3 fill="#6ea2f5"/></svg>
<h1>Receipt admin</h1><p class=s>Enter your admin token to continue.</p>
<input id=t type=password placeholder="Admin token" aria-label="Admin token" autocomplete="current-password" enterkeyhint=go autofocus>
<button type=submit>Sign in</button><p id=e role=alert>${esc(err)}</p></form>
<script>f.onsubmit=async e=>{e.preventDefault();const r=await fetch('/admin/login',{method:'POST',headers:{'Content-Type':'application/json','X-Admin':'1'},body:JSON.stringify({token:t.value})});
if(r.ok)location.reload();else e.target.querySelector('#e').textContent=r.status==429?'Too many attempts. Try again in 15 minutes.':'Wrong token.'}</script>`);

const lumHex = c => { c = c.replace('#', ''); if (c.length === 3) c = [...c].map(x => x + x).join(''); const [r, g, b] = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const onHex = c => lumHex(c) > 0.45 ? '#14192b' : '#ffffff';
const labelsOf = cfg => ({ ...LABELS, ...(cfg.labels || {}) });
// Fetches the business logo image (https, raster only, up to 1.5 MB) and keeps it for 10 minutes. SVG logos are refused: nothing scriptable is ever passed on.
const logoCache = new Map();
async function fetchLogo(url) {
  if (!/^https:\/\//i.test(url || '')) return null;
  const hit = logoCache.get(url); if (hit && Date.now() - hit.at < 600e3) return hit.v;
  try {
    const res = await fetch(url, { redirect: 'follow' }), type = (res.headers.get('Content-Type') || '').split(';')[0];
    if (!res.ok || !/^image\/(png|jpeg|webp|gif)$/.test(type)) return null;
    const buf = new Uint8Array(await res.arrayBuffer()); if (buf.length > 1.5e6) return null;
    const v = { type, buf }; logoCache.set(url, { at: Date.now(), v }); return v;
  } catch { return null; }
}
async function logoUrlFor(env, store, eff, locId) {
  let url = eff.brand.logoUrl;
  if (!url) { try { const L = (await squareInfo(env, store)).locs; url = (L.find(l => l.id === locId && l.logoUrl) || L.find(l => l.logoUrl))?.logoUrl; } catch {} }
  return url;
}
// Logo for the middle of a QR code: the location's logo image (embedded, so the SVG is self-contained), else a monogram badge.
async function qrLogo(env, store, eff, locId) {
  const name = (eff.brand.name || '').trim(), badge = { letter: name[0] || '•', bg: eff.brand.accent, fg: onHex(eff.brand.accent) };
  const img = await fetchLogo(await logoUrlFor(env, store, eff, locId)); if (!img) return badge;
  let bin = ''; for (let i = 0; i < img.buf.length; i += 0x8000) bin += String.fromCharCode(...img.buf.subarray(i, i + 0x8000));
  return { href: `data:${img.type};base64,${btoa(bin)}` };
}

// ---- Square accounts. Accounts connected with the "Connect to Square" button keep their tokens in the Store ("acct:<merchantId>").
// The optional SQUARE_ACCESS_TOKEN secret still works as one more account. Tokens are never sent to the admin page.
const SQ_BASE = env => env.SQUARE_API || 'https://connect.squareup.com';
const oauthReady = env => !!(env.SQUARE_APP_ID && env.SQUARE_APP_SECRET);
const SCOPES = 'MERCHANT_PROFILE_READ+PAYMENTS_READ+ORDERS_READ+LOYALTY_READ+CUSTOMERS_READ+CUSTOMERS_WRITE';
const MID = /^[\w-]{1,64}$/;
async function oauthPost(env, path, body, headers = {}) {
  const r = await fetch(SQ_BASE(env) + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Square-Version': '2024-10-17', ...headers }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.errors?.[0]?.detail || d.message || `Square returned ${r.status}`);
  return d;
}
// A connected account's access token, renewed when it is within 7 days of expiring (Square tokens last 30 days).
async function accountToken(env, store, a) {
  if (a.refreshToken && a.expiresAt && Date.parse(a.expiresAt) - Date.now() < 7 * 864e5 && oauthReady(env)) {
    try {
      const d = await oauthPost(env, '/oauth2/token', { client_id: env.SQUARE_APP_ID, client_secret: env.SQUARE_APP_SECRET, grant_type: 'refresh_token', refresh_token: a.refreshToken });
      a = { ...a, accessToken: d.access_token, expiresAt: d.expires_at, error: '' };
    } catch (e) { a = { ...a, error: 'Could not renew the connection: ' + e.message }; }
    await store.put('acct:' + a.id, a);
  }
  return a.accessToken;
}
async function tokenFor(env, store, merchantId) {
  const a = merchantId && await store.get('acct:' + merchantId);
  return a ? accountToken(env, store, a) : (env.SQUARE_ACCESS_TOKEN || null);
}
async function allTokens(env, store) {
  const out = [];
  for (const [, a] of await store.list('acct:')) out.push({ id: a.id, tok: await accountToken(env, store, a) });
  if (env.SQUARE_ACCESS_TOKEN) out.push({ id: '', tok: env.SQUARE_ACCESS_TOKEN });
  return out;
}
// What Square tells us about every connected account: business details, branches and which account owns each branch. Cached for an hour.
async function squareInfo(env, store, force) {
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
function normPhone(v, country) {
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
async function withWaCountry(env, store, cfg) { return cfg.whatsapp?.button && !cfg.whatsapp.country ? { ...cfg, whatsapp: { ...cfg.whatsapp, country: dialFor(await shopCountry(env, store, '')) } } : cfg; }
// The country Square reports for the shop (first connected account), e.g. "LK". Empty when unknown.
async function shopCountry(env, store, mid) { try { const m = (await squareInfo(env, store)).m; return m[mid || '']?.country || Object.values(m).find(x => x.country)?.country || ''; } catch { return ''; } }
async function signupToSquare(env, store, mid, d) {
  const tok = (await tokenFor(env, store, mid)) || (await allTokens(env, store))[0]?.tok;
  if (!tok) return { square: 'failed', squareError: 'No Square account is connected.' };
  const country = await shopCountry(env, store, mid);
  return addToSquare(env, tok, { ...d, phone: normPhone(d.phone, country) });
}

// ---- Own loyalty program. A sale with a Square customer attached earns one stamp (once per order, so split bills count once).
// It works without the customer tapping anything. Reading the customer's name and phone only fills the admin list.
// Smallest-unit factor of a currency: 100 for most, 1 for yen, 1000 for dinar. The loyalty minimum is typed in normal money (e.g. 1000 yen).
const minorUnits = cur => { try { return 10 ** new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits; } catch { return 100; } };
const loyaltyMin = (cfg, cur) => Math.round((cfg.loyalty.minAmount || 0) * minorUnits(cur));
async function awardLoyalty(env, store, cfg, p, mid, tok, o, cust) {
  const amount = o?.total_money?.amount ?? p.total_money?.amount ?? 0;
  if (amount < loyaltyMin(cfg, o?.total_money?.currency || p.total_money?.currency)) return;
  const m = await store.awardStamp(mid, p.customer_id, p.order_id || p.id);
  if (m && !m.name && !m.phone && !m.email && tok) {
    const c = cust || (await sq(env, `/v2/customers/${encodeURIComponent(p.customer_id)}`, {}, tok)).customer || {};
    await store.setMember(mid, p.customer_id, { name: [c.given_name, c.family_name].filter(Boolean).join(' '), phone: c.phone_number || '', email: c.email_address || '' });
  }
}

// Square location names (id -> name), so registers can say which branch they belong to.
async function branchNames(env, store) { try { return (await squareInfo(env, store)).names; } catch { return {}; } }

// Small branded page used for the tap steps (waiting / "is this your total?" / nothing found).
const themed = (cfg, body, refresh) => html(`<!doctype html><html lang="${esc(cfg.labels?.lang || 'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${refresh ? `<meta http-equiv="refresh" content="${refresh}">` : ''}<title>${esc(cfg.brand.name)}</title></head>
<body style="margin:0;background:${cfg.brand.bg};color:${cfg.brand.ink};font:18px/1.45 system-ui,-apple-system,'Segoe UI',sans-serif;display:grid;place-items:center;min-height:100vh;text-align:center;padding:24px"><main style="max-width:380px;width:100%"><p style="margin:0 0 18px;font-weight:700;letter-spacing:.04em">${esc(cfg.brand.name)}</p>${body}</main></body></html>`);
const dayKey = (t, tz) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC' }).format(t); } catch { return new Date(t).toISOString().slice(0, 10); } };
const REPEAT_MS = 30e3; // tapping again within 30 s reopens the same receipt for the same phone

// One global instance holds all data, so a tap always sees the latest webhook write.
export class Store extends DurableObject {
  get(k) { return this.ctx.storage.get(k); }
  put(k, v) { return this.ctx.storage.put(k, v); }
  del(k) { return this.ctx.storage.delete(k); }
  append(prefix, v) { return this.ctx.storage.put(`${prefix}:${Date.now()}:${crypto.randomUUID().slice(0, 6)}`, v); }
  async list(prefix, limit) { return [...(await this.ctx.storage.list({ prefix, limit })).entries()]; }
  // ---- tap queue: each sale can be claimed by one tap, oldest first. Runs inside the object, so two simultaneous taps can't take the same sale.
  async cands(key, maxAge) {
    const now = Date.now(), claimed = new Set((await this.list('claim:')).map(([k]) => k.slice(6)));
    return (await this.list('receipt:')).map(e => e[1])
      .filter(r => !r.test && !claimed.has(r.id) && now - r.at < maxAge && (key === 'any' || r.locationId === key || r.deviceId === key))
      .sort((a, b) => a.at - b.at);
  }
  // ---- own loyalty program: members are kept per Square customer ("lc:<merchantId>:<customerId>"); one stamp per paid order ("ls:<orderId>").
  memberKey(mid, cid) { return 'lc:' + (mid || '-') + ':' + cid; }
  async awardStamp(mid, cid, orderKey) {
    const mk = 'ls:' + orderKey; if (await this.get(mk)) return null; // this order already gave its stamp
    await this.put(mk, Date.now());
    const k = this.memberKey(mid, cid), c = (await this.get(k)) || { mid: mid || '', cid, stamps: 0, earned: 0, redeemed: 0, since: Date.now(), log: [] };
    c.stamps++; c.earned++; c.last = Date.now(); c.log = [{ at: c.last, t: 'sale' }, ...(c.log || [])].slice(0, 20);
    await this.put(k, c); return c;
  }
  async setMember(mid, cid, f) {
    const k = this.memberKey(mid, cid), c = (await this.get(k)) || { mid: mid || '', cid, stamps: 0, earned: 0, redeemed: 0, since: Date.now(), last: Date.now(), log: [] };
    Object.assign(c, f); await this.put(k, c); return c;
  }
  async adjustMember(key, act, needed) {
    const c = await this.get(key); if (!c) return null;
    if (act === 'add') { c.stamps++; c.earned++; }
    else if (act === 'remove') c.stamps = Math.max(0, c.stamps - 1);
    else if (act === 'redeem') { if (c.stamps < needed) return { error: 'not enough' }; c.stamps -= needed; c.redeemed++; }
    else return null;
    c.last = Date.now(); c.log = [{ at: c.last, t: act }, ...(c.log || [])].slice(0, 20); await this.put(key, c); return c;
  }
  async claimIt(r) { const nonce = crypto.randomUUID(); await this.put('claim:' + r.id, { at: Date.now(), nonce }); return nonce; }
  async tap(key, maxAge, n = 0) {
    const c = await this.cands(key, maxAge);
    if (!c.length) return { status: 'none' };
    if (n >= c.length) return { status: 'end' };
    if (c.length === 1 && n === 0) return { status: 'claimed', id: c[0].id, nonce: await this.claimIt(c[0]) };
    const r = c[n];
    return { status: 'confirm', n, count: c.length, id: r.id, total: r.total, currency: r.currency, deviceId: r.deviceId, locationId: r.locationId };
  }
  async claim(id, key, maxAge) { const r = (await this.cands(key, maxAge)).find(x => x.id === id); return r ? this.claimIt(r) : null; }
  // Counts an event once per receipt (so a refresh or a script can't inflate numbers or flood storage).
  async count(id, type, day, reg) {
    if (await this.get(`ev:${id}:${type}`)) return false;
    await this.put(`ev:${id}:${type}`, Date.now());
    const k = 'stat:' + day, s = (await this.get(k)) || { c: {}, r: {} };
    s.c[type] = (s.c[type] || 0) + 1; const g = s.r[reg] ||= {}; g[type] = (g[type] || 0) + 1;
    await this.put(k, s); return true;
  }
  maint(force) { return maintenance(this, force); }
  async arm() { const s = this.ctx.storage; if (s.getAlarm && !(await s.getAlarm())) await s.setAlarm(Date.now() + 3600e3); }
  async alarm() { try { await maintenance(this, true); } finally { await this.ctx.storage.setAlarm(Date.now() + 3600e3); } }
}

// Housekeeping, at most hourly: delete data past the retention period, drop stale helper records, and send the "no sales" alert.
async function maintenance(store, force) {
  const now = Date.now();
  if (!force && now - ((await store.get('meta:lastMaint')) || 0) < 3600e3) return;
  await store.put('meta:lastMaint', now - 3300e3); // if the work below fails, it is tried again in about 5 minutes; success sets the full hour at the end
  const cfg = await getConfig(store), rs = await store.list('receipt:');
  const cutoff = cfg.retentionDays ? now - cfg.retentionDays * 864e5 : 0;
  const gone = new Set(rs.slice().sort((a, b) => b[1].at - a[1].at)
    .filter(([, r], i) => i >= 3000 || (cutoff && r.at < cutoff) || (r.test && now - r.at > 7 * 864e5)).map(([k]) => k));
  for (const k of gone) await store.del(k);
  const keep = new Set(rs.map(([k]) => k).filter(k => !gone.has(k)));
  for (const [k, v] of await store.list('claim:')) if (now - v.at > 864e5 || !keep.has('receipt:' + k.slice(6))) await store.del(k);
  for (const [k] of await store.list('wa:')) if (!keep.has('receipt:' + k.slice(3))) await store.del(k);
  for (const [k, at] of await store.list('ls:')) if (now - at > 120 * 864e5) await store.del(k);
  for (const [k] of await store.list('ev:')) if (!keep.has('receipt:' + k.split(':')[1])) await store.del(k);
  for (const [k, v] of await store.list('latest:')) if (!keep.has('receipt:' + v.id)) await store.del(k);
  if (cutoff) for (const [k, v] of await store.list('feedback', 5000)) if (Date.parse(v.at) < cutoff) await store.del(k);
  for (const [k] of await store.list('once:')) if (!keep.has('receipt:' + k.split(':')[2])) await store.del(k); // one-signup/one-feedback markers of deleted receipts
  for (const [k, v] of await store.list('auth:fails:')) if ((v.until || 0) < now && (v.at || 0) < now - 864e5) await store.del(k); // old login-failure counters
  for (const [k] of await store.list('rl:')) if (Number(k.split(':')[3]) < Math.floor(now / 3600e3) - 1) await store.del(k); // hourly spam counters
  for (const [k] of await store.list('stat:', 1000)) if (k.slice(5) < dayKey(now - 400 * 864e5, 'UTC')) await store.del(k);
  // Keep connected accounts' tokens fresh even on quiet days.
  if (store.env && store.env.SQUARE_APP_ID) for (const [, a] of await store.list('acct:')) { try { await accountToken(store.env, store, a); } catch {} }
  // "No sales" alert: one message per quiet spell, to a URL you choose (e.g. an ntfy.sh topic that pushes to your phone).
  const al = cfg.alerts, last = Math.max(0, ...rs.filter(([k, r]) => keep.has(k) && !r.test).map(([, r]) => r.at));
  if (al.notifyUrl && !cfg.testMode && last && now - last > al.noSalesHours * 3600e3 && (await store.get('meta:alertFor')) !== last) {
    await store.put('meta:alertFor', last);
    try { await fetch(al.notifyUrl, { method: 'POST', headers: { Title: 'Receipt alert' }, body: `${cfg.brand.name}: no sales received for over ${al.noSalesHours} hours. If the shop is open, check the Square webhook.` }); } catch {}
  }
  await store.put('meta:lastMaint', Date.now());
}

const enc = new TextEncoder();
async function hmac(keyStr, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(keyStr), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
const safeEq = async (a, b) => { // constant-time compare of arbitrary strings
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  return crypto.subtle.timingSafeEqual(x, y);
};
// The address Square calls. Uses SQUARE_NOTIFICATION_URL when it is set to a real address (older setups); otherwise the Worker's own address.
// Safe: a forged request still needs the signature key, so a made-up Host header cannot pass.
const webhookUrl = (env, u) => (env.SQUARE_NOTIFICATION_URL && !/CHANGE-ME/i.test(env.SQUARE_NOTIFICATION_URL)) ? env.SQUARE_NOTIFICATION_URL : u.origin + '/webhook';
// Signature key: the Cloudflare secret wins; otherwise the key saved by "Create the webhook for me" (admin).
const sigKey = async (env, store) => env.SQUARE_WEBHOOK_SIGNATURE_KEY || (await store.get('meta:sigkey')) || '';
async function verifySquare(env, body, sig, u, store) {
  const key = await sigKey(env, store);
  if (!key || !sig) return false; // fail closed
  return safeEq(btoa(String.fromCharCode(...await hmac(key, webhookUrl(env, u) + body))), sig);
}
// Private bookmark link for the Sales page (no password): /s/<key>. The key is derived from ADMIN_TOKEN, so it needs no new secret.
const salesKey = async env => [...await hmac(env.ADMIN_TOKEN, 'sales-link-v1')].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
async function salesList(env, store) {
    const cfg = await getConfig(store), names = await branchNames(env, store), sent = Object.fromEntries((await store.list('wa:')).map(([k, at]) => [k.slice(3), at]));
    const sales = (await store.list('receipt:')).map(e => e[1]).filter(r => !r.test).sort((a, b) => (b.paidAt || b.at) - (a.paidAt || a.at)).slice(0, 600).map(r => ({
      id: r.id, at: r.paidAt || r.at, total: r.total, currency: r.currency, refunded: r.refunded || 0, method: r.card || '', register: r.deviceName || '', branch: names[r.locationId] || '',
      items: (r.items || []).slice(0, 4).map(i => (Number(i.qty) > 1 ? i.qty + ' × ' : '') + i.name).join(', ') + ((r.items || []).length > 4 ? ' …' : ''), name: r.buyer?.name || '', phone: r.buyer?.phone || '', sentAt: sent[r.id] || null }));
    const waCountry = cfg.whatsapp.country || dialFor(await shopCountry(env, store, '')); // empty setting = follow the Square country
    return json({ shop: cfg.brand.name, wa: { ...cfg.whatsapp, country: waCountry }, branches: [...new Set(sales.map(x => x.branch).filter(Boolean))], sales });
}
async function salesSent(store, id) {
  if (!/^[\w-]{1,80}$/.test(id || '') || !(await store.get('receipt:' + id))) return json({ error: 'not found' }, 404);
  await store.put('wa:' + id, Date.now()); return json({ ok: true });
}
const sessionValue = async env => [...await hmac(env.ADMIN_TOKEN, 'admin-session-v1')].map(b => b.toString(16).padStart(2, '0')).join('');
async function isAdmin(req, env) {
  if (!env.ADMIN_TOKEN) return false;
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (bearer && await safeEq(bearer, env.ADMIN_TOKEN)) return true;
  const c = (req.headers.get('Cookie') || '').match(/(?:^|; )ra_session=([0-9a-f]+)/);
  return !!c && await safeEq(c[1], await sessionValue(env));
}

const TEST_MODE_HOURS = 48;
async function getConfig(store) {
  const saved = await store.get('config');
  const cfg = saved ? sanitizeConfig(saved, BASE_CONFIG) : sanitizeConfig(BASE_CONFIG, BASE_CONFIG);
  // Safety: test mode (which shows the latest receipt at any age) switches itself off after 48 hours.
  if (cfg.testMode) { const since = await store.get('meta:testSince'); if (!since || Date.now() - since > TEST_MODE_HOURS * 3600e3) cfg.testMode = false; }
  return cfg;
}

// Part of the order's tax that is already inside the prices (inclusive). undefined when Square does not say.
function inclTax(o) {
  const t = o.taxes || [], inc = t.filter(x => x.type === 'INCLUSIVE');
  if (!inc.length) return 0;
  if (inc.length === t.length) return o.total_tax_money?.amount ?? undefined;
  return inc.every(x => x.applied_money?.amount != null) ? inc.reduce((n, x) => n + x.applied_money.amount, 0) : undefined;
}
// Square API helper (production by default; set SQUARE_API for sandbox).
async function sq(env, path, init = {}, tok = env.SQUARE_ACCESS_TOKEN) {
  const { version, ...rest } = init; // optional newer API version for one call (the return policy and receipt text fields exist only from 2026-08-19)
  const r = await fetch(`${SQ_BASE(env)}${path}`, { signal: AbortSignal.timeout(10000), ...rest, // a slow Square call cannot hang a tap or webhook for long
    headers: { Authorization: `Bearer ${tok}`, 'Square-Version': version || '2024-10-17', 'Content-Type': 'application/json' } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.errors?.[0]?.detail || `Square returned ${r.status}`), { status: r.status });
  return d;
}
// Registers learned from Square's own sales history (saved as reg:<deviceId>) plus those seen on stored receipts.
const mergeRegs = (saved, list) => { const have = new Set(list.map(g => g.deviceId)); return list.concat(saved.filter(g => !have.has(g.deviceId))).sort((a, b) => b.lastAt - a.lastAt); };
const title = s => String(s || '').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

// A payment taken at the counter comes from a Square device/POS app. Web orders (Square Online or another web
// shop) have no device and would otherwise hijack the "latest sale" pointer a counter customer taps on.
const ONLINE_PRODUCTS = new Set(['ONLINE_STORE', 'ECOMMERCE_API']);
const COUNTER_PRODUCTS = new Set(['SQUARE_POS', 'RESTAURANTS', 'RETAIL', 'TERMINAL_API']);
const isOnlineOrder = p => {
  const prod = p.application_details?.square_product;
  return ONLINE_PRODUCTS.has(prod) || (!p.device_details && !COUNTER_PRODUCTS.has(prod));
};

async function handlePayment(env, store, p, mid = '') {
  if (!p || p.status !== 'COMPLETED') return;
  const cfg = await getConfig(store), rule = (mid && cfg.accounts?.[mid]) || {};
  if (rule.paused) return; // this account is switched off in the admin: no tap receipts, nothing stored
  const ignoreWeb = rule.ignoreOnline === 'yes' ? true : rule.ignoreOnline === 'no' ? false : cfg.ignoreOnline;
  if (ignoreWeb && isOnlineOrder(p)) {
    const m = (await store.get('meta:onlineSkipped')) || { n: 0, recent: [] };
    const seen = m.id === p.id; // payment.updated can fire several times for one payment
    const entry = { at: Date.now(), product: p.application_details?.square_product || 'unknown', hasDevice: !!p.device_details, source: p.source_type || '' };
    await store.put('meta:onlineSkipped', { n: seen ? m.n : m.n + 1, id: p.id, ...entry, recent: seen ? m.recent : [entry, ...(m.recent || [])].slice(0, 8) });
    return; // nothing about this customer is stored
  }
  let url = p.receipt_url, items = [], o = {}, orderOk = false;
  const tok = await tokenFor(env, store, mid);
  if (tok) {
    try { if (!url) url = (await sq(env, `/v2/payments/${p.id}`, {}, tok)).payment?.receipt_url; } catch {}
    if (p.order_id) {
      try {
        o = (await sq(env, `/v2/orders/${p.order_id}`, {}, tok)).order || {}; orderOk = !!(o.line_items?.length || o.total_money); // an empty answer (deleted/voided order) counts as not fetched
        items = (o.line_items || []).map(i => ({ name: i.name, variation: i.variation_name && i.variation_name !== 'Regular' ? i.variation_name : '',
          qty: i.quantity, total: i.gross_sales_money?.amount ?? i.total_money?.amount, mods: (i.modifiers || []).map(m => m.name).slice(0, 6) }));
      } catch {}
    }
  }
  // `at` = when we first saw this sale. It stays fixed on later updates (tips, refunds) so the tap window and
  // the "new sale" pointer are not reset by them; `paidAt` is the real payment time shown on the receipt.
  const existing = await store.get('receipt:' + p.id);
  // Who paid (only when the cashier attached a Square customer): kept for the staff /sales page, never shown on the receipt.
  let buyer = existing?.buyer, cust;
  if (!buyer && p.customer_id && MID.test(p.customer_id) && tok) { try { const c = cust = (await sq(env, `/v2/customers/${encodeURIComponent(p.customer_id)}`, {}, tok)).customer || {}; buyer = { name: [c.given_name, c.family_name].filter(Boolean).join(' ').slice(0, 100), phone: String(c.phone_number || '').slice(0, 30) }; } catch {} }
  // Paid in more than one part (several people, or one person with two methods): square lists every part on the order.
  const split = (o.tenders || []).length > 1 ? { parts: o.tenders.map(t => ({ id: t.payment_id || t.id, type: t.type || '', amount: t.amount_money?.amount })) } : existing?.split;
  // Refund details (reason + date) as Square's own receipt shows them; only looked up for refunded payments.
  let refunds = existing?.refunds;
  if (tok && p.refund_ids?.length && (!refunds || refunds.length !== p.refund_ids.length)) {
    refunds = [];
    for (const id of p.refund_ids.slice(0, 5)) {
      if (!MID.test(id)) continue;
      try { const f = (await sq(env, `/v2/refunds/${encodeURIComponent(id)}`, {}, tok)).refund || {};
        refunds.push({ amount: f.amount_money?.amount, reason: String(f.reason || '').slice(0, 200), at: Date.parse(f.created_at) || undefined }); } catch {}
    }
  }
  // Fallback (1.29.1): some refunds (e.g. cash) come without refund ids; Square keeps the reason on the order itself.
  if (p.refunded_money?.amount && !(refunds || []).some(f => f.reason || f.at) && (o.refunds || []).length) {
    refunds = o.refunds.slice(0, 5).map(f => ({ amount: f.amount_money?.amount, reason: String(f.reason || '').slice(0, 200), at: Date.parse(f.created_at) || undefined }));
  }
  // If the order could not be fetched this time (a hiccup on a later update), keep what an earlier update already stored.
  const keep = !!(p.order_id && !orderOk && existing);
  if (keep) items = existing.items || [];
  const at = existing?.at ?? Date.now(), paidAt = Date.parse(p.created_at) || at;
  const deviceId = p.device_details?.device_id, card = p.card_details?.card;
  await store.put('receipt:' + p.id, { id: p.id, at, paidAt, url, taxIncluded: keep ? existing.taxIncluded : (o.taxes || []).some(t => t.type === 'INCLUSIVE'), taxInclAmt: keep ? existing.taxInclAmt : inclTax(o), refunded: p.refunded_money?.amount, refunds, currency: p.total_money?.currency, total: p.total_money?.amount,
    tip: p.tip_money?.amount, tax: keep ? existing.tax : o.total_tax_money?.amount, discount: keep ? existing.discount : o.total_discount_money?.amount, service: keep ? existing.service : o.total_service_charge_money?.amount,
    items, number: p.receipt_number, locationId: p.location_id, merchantId: mid || undefined, deviceId, deviceName: p.device_details?.device_name, product: p.application_details?.square_product,
    card: card ? `${title(card.card_brand)} ••${card.last_4 || ''}` : (p.source_type === 'CASH' ? 'Cash' : ''), customerId: p.customer_id || existing?.customerId, orderId: p.order_id, buyer, split, sqSignup: existing?.sqSignup });
  // The other parts of the same order may have arrived earlier without knowing about this one: tell them.
  if (split) for (const t of split.parts) if (t.id && t.id !== p.id) { const sib = await store.get('receipt:' + t.id); if (sib) await store.put('receipt:' + t.id, { ...sib, split }); }
  if (cfg.loyalty.auto && p.customer_id && MID.test(p.customer_id)) { try { await awardLoyalty(env, store, cfg, p, mid, tok, o, cust); } catch {} }
  await store.put('meta:currency', p.total_money?.currency);
  if (!existing) for (const k of ['any', p.location_id, deviceId]) if (k) await store.put('latest:' + k, { id: p.id, at });
  await store.maint(false);
  await store.arm();
}

// Square Loyalty balance, looked up when the receipt is opened so it includes this purchase. Best effort.
async function loyaltyFor(env, store, customerId, tok, mid = '') {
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
async function withSquareNotes(env, store, cfg, r, loc, fallbackFirst) {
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
async function catalogItems(env, store, loc) {
  const info = await squareInfo(env, store), mid = loc && info.acct[loc], toks = await allTokens(env, store);
  const t = (mid && toks.find(x => x.id === mid)) || toks[0];
  if (!t || !t.tok) return { items: [], error: 'Square is not connected yet.' };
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

async function demoReceipt(store, id = 'demo', locationId) {
  return { id, test: true, at: Date.now(), currency: (await store.get('meta:currency')) || 'USD', number: 'TEST', locationId,
    items: [{ name: 'Flat white', variation: 'Large', qty: '2', total: 700 }, { name: 'Almond croissant', qty: '1', total: 450, mods: ['Warmed'] }],
    discount: 50, tax: 58, tip: 100, total: 1258, card: 'Visa ••4242',
    loyalty: { balance: 7, term: 'points', nextPoints: 10, nextName: 'Free coffee' } };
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
const csvCell = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }; // blocks spreadsheet formula injection
const toCsv = rows => rows.length ? [Object.keys(rows[0]).map(csvCell).join(','), ...rows.map(r => Object.values(r).map(csvCell).join(','))].join('\n') : '';

async function admin(req, env, store, u) {
  const p = u.pathname;
  if (!env.ADMIN_TOKEN) return msg('Admin is disabled. Set the ADMIN_TOKEN secret in Cloudflare to enable it.');

  if (p === '/admin/login' && req.method === 'POST') {
    // Lockout is counted per visitor address, so a stranger guessing wrong cannot lock the owner out of their own shop.
    const ip = (req.headers.get('CF-Connecting-IP') || 'x').replace(/[^\w:.]/g, '').slice(0, 45), fk = 'auth:fails:' + ip;
    const f = (await store.get(fk)) || { n: 0, until: 0 };
    if (Date.now() < f.until) return json({ error: 'locked' }, 429);
    let token = ''; try { token = (await req.json()).token || ''; } catch {}
    if (token && await safeEq(token, env.ADMIN_TOKEN)) {
      await store.put(fk, { n: 0, until: 0 });
      return new Response('ok', { headers: { 'Set-Cookie': `ra_session=${await sessionValue(env)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800` } });
    }
    const n = f.n + 1;
    await store.put(fk, n >= 5 ? { n: 0, until: Date.now() + 15 * 60e3, at: Date.now() } : { n, until: 0, at: Date.now() });
    return json({ error: 'wrong' }, 401);
  }
  if (!(await isAdmin(req, env))) return p === '/admin' || p === '/sales' ? LOGIN() : json({ error: 'unauthorised' }, 401);
  if (p === '/admin' && req.method === 'GET') return html(ADMIN_HTML);
  if (p === '/sales' && req.method === 'GET') return html(SALES_HTML.replace(/\{\{SHOP\}\}/g, esc((await getConfig(store)).brand.name)));

  // Staff sales list (the /sales page): newest first, with the customer's phone when a Square customer was attached.
  if (p === '/admin/api/sales' && req.method === 'GET') {
    return salesList(env, store);
  }
  if (p === '/admin/api/sales/sent' && req.method === 'POST') { // the cashier pressed the WhatsApp button for this sale (same header + origin check as every other change)
    if (req.headers.get('X-Admin') !== '1' || (req.headers.get('Origin') && req.headers.get('Origin') !== u.origin)) return json({ error: 'bad request' }, 400);
    return salesSent(store, (await req.json().catch(() => ({}))).id);
  }

  if (p === '/admin/export' && req.method === 'GET') {
    const type = u.searchParams.get('type') === 'feedback' ? 'feedback' : 'signup';
    let rows = (await store.list(type)).map(e => e[1]);
    if (type === 'signup') rows = rows.map(r => ({ at: r.at, name: r.name || '', email: r.email, phone: r.phone || '', square: r.square || '' }));
    return new Response(toCsv(rows), { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="${type}.csv"`, ...SEC } });
  }

  // QR code (SVG) for a tap link on this site, to print next to the NFC card.
  if (p === '/admin/qr' && req.method === 'GET') {
    const t = u.searchParams.get('u') || '';
    if (t.length > 200 || !t.startsWith(u.origin + '/r/') || !/^https?:\/\/[\w.:-]+\/r\/[\w-]+$/.test(t)) return json({ error: 'bad link' }, 400);
    const cfg = await getConfig(store), tg = t.split('/r/')[1], byName = Object.entries(cfg.locations || {}).find(([, l]) => l.tag === tg)?.[0];
    const eff = effectiveConfig(cfg, byName || tg), sp = u.searchParams, Q = cfg.qr;
    const style = ['dots', 'square'].includes(sp.get('style')) ? sp.get('style') : Q.style, mode = ['black', 'brand', 'gradient'].includes(sp.get('color')) ? sp.get('color') : Q.color;
    const eyes = ['round', 'sharp'].includes(sp.get('eyes')) ? sp.get('eyes') : Q.eyes;
    const second = /^[0-9a-f]{6}$/i.test(sp.get('c2') || '') ? '#' + sp.get('c2') : Q.color2;
    const logo = (sp.has('logo') ? sp.get('logo') !== '0' : Q.logo) ? await qrLogo(env, store, eff, byName || tg) : null;
    const label = (sp.has('label') ? sp.get('label') !== '0' : Q.label) ? eff.brand.name : '';
    const h = { 'Content-Type': 'image/svg+xml', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:", ...SEC };
    if (u.searchParams.get('download') === '1') h['Content-Disposition'] = `attachment; filename="qr-${tg}.svg"`;
    return new Response(qrSvg(t, { px: 6, logo, style, eyes, fill: qrFill(mode, eff.brand.accent, second), label, transparent: sp.get('bg') === '0' }), { headers: h });
  }

  // Pull business + locations from every connected Square account (read-only; nothing is saved until you press Save in the admin).
  if (p === '/admin/api/square' && req.method === 'GET') {
    if (!(await allTokens(env, store)).length) return json({ error: 'No Square account is connected yet. Use "Connect a Square account" on the Locations tab, or add the SQUARE_ACCESS_TOKEN secret in Cloudflare.' }, 400);
    try {
      const info = await squareInfo(env, store, true), [firstId, first] = Object.entries(info.m).find(([, x]) => !x.error) || ['', {}];
      if (first.currency && !(await store.get('meta:currency'))) await store.put('meta:currency', first.currency); // shop currency from Square, until a real sale sets it
      return json({ merchant: { id: firstId, businessName: first.businessName || '', country: first.country || '', currency: first.currency || '' }, locations: info.locs, accounts: info.m });
    } catch (e) { return json({ error: e.message || 'Could not reach Square.' }, 502); }
  }

  // Streams the business logo that Square holds for a location so the admin can read its colours in the browser.
  // The address comes from Square's own API (never from the request), and only small images are passed on.
  if (p === '/admin/api/square-logo' && req.method === 'GET') {
    if (!(await allTokens(env, store)).length) return json({ error: 'No Square account is connected yet.' }, 400);
    try {
      const l = (await squareInfo(env, store, true)).locs.find(x => x.id === u.searchParams.get('id'));
      if (!l?.logoUrl || !/^https:\/\//.test(l.logoUrl)) return json({ error: 'Square has no logo for this location. Add one in Square Dashboard → Account & Settings → Business information.' }, 404);
      const res = await fetch(l.logoUrl, { redirect: 'follow' }), type = res.headers.get('Content-Type') || '';
      if (!res.ok || !/^image\//.test(type)) return json({ error: 'Could not load the logo from Square.' }, 502);
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 3e6) return json({ error: 'The logo file is too large (over 3 MB).' }, 413);
      return new Response(buf, { headers: { 'Content-Type': type, 'Content-Security-Policy': "default-src 'none'; sandbox", ...SEC } });
    } catch (e) { return json({ error: e.message || 'Could not reach Square.' }, 502); }
  }

  // "Connect a Square account": send the owner to Square to approve. The one-time state value ties the way back to this admin session.
  if (p === '/admin/square/connect' && req.method === 'GET') {
    if (!oauthReady(env)) return msg('Add the SQUARE_APP_ID and SQUARE_APP_SECRET secrets in Cloudflare first (see the Locations tab), then try again.');
    for (const [k, at] of await store.list('oauth:')) if (Date.now() - at > 3600e3) await store.del(k);
    const state = crypto.randomUUID();
    await store.put('oauth:' + state, Date.now());
    return new Response(null, { status: 302, headers: { ...SEC, Location: `${SQ_BASE(env)}/oauth2/authorize?client_id=${encodeURIComponent(env.SQUARE_APP_ID)}&scope=${SCOPES}&session=false&state=${state}&redirect_uri=${encodeURIComponent(u.origin + '/oauth/square/callback')}` } });
  }

  // "Is everything wired up?" checklist. Never returns secrets, only yes/no.
  if (p === '/admin/api/diagnostics' && req.method === 'GET') {
    const toks = await allTokens(env, store);
    const out = { tokenSet: toks.length > 0, signatureKeySet: !!(await sigKey(env, store)), sigKeyAuto: !env.SQUARE_WEBHOOK_SIGNATURE_KEY && !!(await store.get('meta:sigkey')), canAutoWebhook: !!env.SQUARE_ACCESS_TOKEN && !env.SQUARE_WEBHOOK_SIGNATURE_KEY, notificationUrl: webhookUrl(env, u),
      urlLooksReal: webhookUrl(env, u).startsWith(u.origin) && webhookUrl(env, u).endsWith('/webhook'), urlAuto: webhookUrl(env, u) === u.origin + '/webhook' && !(env.SQUARE_NOTIFICATION_URL && !/CHANGE-ME/i.test(env.SQUARE_NOTIFICATION_URL)),
      expectedUrl: u.origin + '/webhook', lastWebhook: (await store.get('meta:lastWebhook')) || null, rejected: (await store.get('meta:rejected')) || null,
      onlineSkipped: (await store.get('meta:onlineSkipped')) || null, oauthReady: oauthReady(env), accounts: [] };
    for (const t of toks) {
      try { const me = (await sq(env, '/v2/merchants/me', {}, t.tok)).merchant || {}; out.accounts.push({ id: t.id || me.id || '', ok: true, business: me.business_name || me.id }); }
      catch (e) { out.accounts.push({ id: t.id, ok: false, error: e.message }); }
    }
    if (toks.length) { const bad = out.accounts.find(x => !x.ok); out.token = bad ? { ok: false, error: bad.error } : { ok: true, business: out.accounts.map(x => x.business).join(', ') }; }
    if (env.SQUARE_ACCESS_TOKEN) { // only the app's own token may list webhook subscriptions
      try {
        const subs = (await sq(env, '/v2/webhooks/subscriptions')).subscriptions || [];
        const mine = subs.find(s => s.notification_url === webhookUrl(env, u));
        out.webhook = { checked: true, registered: !!mine, enabled: !!mine?.enabled, hasEvent: !!mine?.event_types?.includes('payment.updated'), total: subs.length };
      } catch (e) { out.webhook = { checked: false, error: e.message }; }
    }
    return json(out);
  }

  // "Create the webhook for me": registers this app's address in Square and keeps the signature key (no copy-paste).
  // Needs the app's own production token (the SQUARE_ACCESS_TOKEN secret); Square does not allow this with a connected-account token.
  if (p === '/admin/api/webhook/create' && req.method === 'POST') {
    if (!env.SQUARE_ACCESS_TOKEN) return json({ ok: false, error: 'Add the SQUARE_ACCESS_TOKEN secret in Cloudflare first (Square Developer Dashboard -> your app -> Credentials -> Production access token).' });
    if (env.SQUARE_WEBHOOK_SIGNATURE_KEY) return json({ ok: false, error: 'A SQUARE_WEBHOOK_SIGNATURE_KEY secret is already set, so nothing was changed. Delete that secret first if you want the app to manage the key.' });
    const url = webhookUrl(env, u);
    try {
      const subs = (await sq(env, '/v2/webhooks/subscriptions')).subscriptions || [];
      const mine = subs.find(x => x.notification_url === url);
      let key = '', how = '';
      if (mine) { // already registered: ask Square for a fresh key (the old one cannot be read back)
        key = (await sq(env, `/v2/webhooks/subscriptions/${encodeURIComponent(mine.id)}/signature-key`, { method: 'POST', body: JSON.stringify({ idempotency_key: crypto.randomUUID() }) })).signature_key;
        how = 'renewed';
        if (!mine.enabled || !mine.event_types?.includes('payment.updated')) how += '; but in Square the subscription is switched off or lacks payment.updated. Fix that in Square -> Webhooks -> Subscriptions.';
      } else {
        const d = await sq(env, '/v2/webhooks/subscriptions', { method: 'POST', body: JSON.stringify({ idempotency_key: crypto.randomUUID(),
          subscription: { name: 'Receipts', event_types: ['payment.updated'], notification_url: url } }) });
        key = d.subscription?.signature_key; how = 'created';
      }
      if (!key) return json({ ok: false, error: 'Square did not return a signature key.' });
      await store.put('meta:sigkey', key);
      await store.del('meta:rejected');
      return json({ ok: true, how });
    } catch (e) { return json({ ok: false, error: e.message }); }
  }

  if (p === '/admin/api/state' && req.method === 'GET') {
    const cfg = await getConfig(store);
    const receipts = (await store.list('receipt:')).map(e => e[1]).sort((a, b) => b.at - a.at);
    const evMap = {}; for (const [k] of await store.list('ev:', 3000)) { const [, id, t] = k.split(':'); (evMap[id] ||= []).push(t); }
    const info = await squareInfo(env, store).catch(() => ({ names: {}, acct: {}, m: {} })), accounts = [];
    for (const [id, m] of Object.entries(info.m)) {
      const rec = await store.get('acct:' + id), lw = await store.get('meta:lastWebhook:' + id), mine = receipts.filter(r => !r.test && (r.merchantId || info.acct[r.locationId]) === id);
      accounts.push({ id, source: m.source, businessName: m.businessName, country: m.country, currency: m.currency, connectedAt: rec?.connectedAt || null, expiresAt: rec?.expiresAt || null,
        error: m.error || rec?.error || '', lastWebhookAt: lw?.at || null, sales: mine.length, lastSaleAt: mine[0]?.at || null,
        locations: Object.keys(info.acct).filter(k => info.acct[k] === id).map(k => ({ id: k, name: info.names[k] })) });
    }
    const regSaved = (await store.list('reg:', 500)).map(([, v]) => v), real = receipts.filter(r => !r.test), lastSaleAt = real.length ? real[0].at : null, rej = await store.get('meta:rejected'), lw = await store.get('meta:lastWebhook');
    return json({
      loyalty: (await store.list('lc:', 2000)).map(([key, c]) => ({ key, name: c.name || '', phone: c.phone || '', email: c.email || '', stamps: c.stamps, earned: c.earned, redeemed: c.redeemed, last: c.last || c.since })).sort((a, b) => b.last - a.last),
      config: cfg, waAuto: dialFor(Object.values(info.m).find(x => x.country)?.country || ''), accounts, oauth: { ready: oauthReady(env), redirectUri: u.origin + '/oauth/square/callback' },
      alert: { lastSaleAt, hours: cfg.alerts.noSalesHours, stale: !cfg.testMode && !!lastSaleAt && Date.now() - lastSaleAt > cfg.alerts.noSalesHours * 3600e3,
        rejected: rej && rej.at > (lw?.at || 0) ? rej : null, notify: !!cfg.alerts.notifyUrl },
      stats: Object.fromEntries((await store.list('stat:', 1000)).slice(-30).map(([k, v]) => [k.slice(5), v])),
      receipts: receipts.slice(0, 50).map(r => ({ id: r.id, at: r.at, total: money(r.total, r.currency), number: r.number, locationId: r.locationId, deviceId: r.deviceId, test: !!r.test, device: r.deviceName, product: r.product, ev: evMap[r.id] || [] })),
      receiptCount: receipts.filter(r => !r.test).length,
      registers: mergeRegs(regSaved, Object.values(receipts.filter(r => !r.test && r.deviceId).reduce((m, r) => {
        const g = m[r.deviceId] ||= { deviceId: r.deviceId, name: '', lastAt: 0, count: 0, locationId: r.locationId };
        g.count++; if (r.at > g.lastAt) { g.lastAt = r.at; g.name = r.deviceName || g.name; g.locationId = r.locationId || g.locationId; } return m; }, {})).sort((a, b) => b.lastAt - a.lastAt)),
      signups: (await store.list('signup', 2000)).map(([key, v]) => ({ key, ...v })),
      feedback: (await store.list('feedback', 2000)).map(([key, v]) => ({ key, ...v })),
      customised: !!(await store.get('config')),
      salesLink: '/s/' + await salesKey(env), version: VERSION, buildDate: BUILD_DATE, labelDefaults: LABELS, branches: info.names
    });
  }

  // Mutations: require JSON content type + custom header (blocks cross-site form posts) and same origin.
  if (req.method !== 'GET') {
    const origin = req.headers.get('Origin');
    if (req.headers.get('X-Admin') !== '1' || (origin && origin !== u.origin)) return json({ error: 'bad request' }, 400);
  }
  if (p === '/admin/api/testmode' && req.method === 'POST') {
    const { on } = await req.json();
    const saved = await getConfig(store); saved.testMode = on === true;
    await store.put('config', sanitizeConfig(saved, BASE_CONFIG));
    if (saved.testMode) await store.put('meta:testSince', Date.now()); else await store.del('meta:testSince');
    return json({ testMode: saved.testMode });
  }
  if (p === '/admin/api/catalog' && req.method === 'GET') {
    try { const c = await catalogItems(env, store, u.searchParams.get('loc') || ''); return json({ items: c.items, error: c.error || '', currency: (await store.get('meta:currency')) || '' }); }
    catch (e) { return json({ items: [], error: e.message || 'Could not read the Square catalog.', currency: '' }); }
  }
  if (p === '/admin/api/test-sale' && req.method === 'POST') {
    if (!(await getConfig(store)).testMode) return json({ error: 'Turn test mode on first.' }, 400);
    const body = await req.json().catch(() => ({})), { locationId } = body;
    const loc = typeof locationId === 'string' && /^[\w:-]{1,80}$/.test(locationId) ? locationId : undefined;
    const id = 'TEST-' + Date.now().toString(36), at = Date.now();
    let rec = await demoReceipt(store, id, loc);
    // Checkout from the Test sale tab: your own items instead of the sample ones. Nothing is charged; it is only a receipt.
    if (Array.isArray(body.items) && body.items.length) {
      const num = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
      const items = body.items.slice(0, 100).map(i => { const qty = Math.max(1, Math.min(99, Math.round(Number(i.qty) || 1))), price = num(i.price, 1e9);
        return { name: String(i.name || 'Item').slice(0, 80), ...(i.variation ? { variation: String(i.variation).slice(0, 60) } : {}), qty: String(qty), total: price * qty }; });
      const sub = items.reduce((t, i) => t + i.total, 0), discount = Math.min(sub, num(body.discount, 1e9)), tip = num(body.tip, 1e9);
      const tax = Math.round((sub - discount) * Math.min(30, Math.max(0, Number(body.taxPct) || 0)) / 100);
      const cur = /^[A-Z]{3}$/.test(body.currency || '') ? body.currency : rec.currency;
      rec = { ...rec, currency: cur, items, discount, tax, tip, total: sub - discount + tax + tip };
      if (!discount) delete rec.discount; if (!tax) delete rec.tax; if (!tip) delete rec.tip;
    }
    await store.put('receipt:' + id, rec);
    for (const k of ['any', loc]) if (k) await store.put('latest:' + k, { id, at });
    return json({ id });
  }
  if (p === '/admin/api/clear-test' && req.method === 'POST') {
    const rs = await store.list('receipt:'), ids = rs.filter(([, r]) => r.test).map(([k]) => k);
    for (const k of ids) await store.del(k);
    for (const [k, v] of await store.list('latest:')) if (ids.includes('receipt:' + v.id)) await store.del(k);
    return json({ removed: ids.length });
  }
  // Learn the registers from Square's own sales of the last 90 days, so they can be named before the next sale.
  // Read-only on Square; only counter payments (those that carry a device) count, web orders are skipped.
  if (p === '/admin/api/registers/import' && req.method === 'POST') {
    const toks = await allTokens(env, store);
    if (!toks.length) return json({ error: 'No Square account is connected yet.' }, 400);
    try {
      const info = await squareInfo(env, store), since = new Date(Date.now() - 90 * 864e5).toISOString(), found = {};
      for (const l of info.locs.filter(x => !x.status || x.status === 'ACTIVE')) {
        const tok = (toks.find(t => t.id === info.acct[l.id]) || toks[0]).tok;
        let cursor = '';
        for (let page = 0; page < 5; page++) {
          const d = await sq(env, `/v2/payments?location_id=${encodeURIComponent(l.id)}&begin_time=${encodeURIComponent(since)}&limit=100${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`, {}, tok);
          for (const x of d.payments || []) {
            const id = x.device_details?.device_id; if (!id || !/^[\w:-]{1,80}$/.test(id)) continue;
            const at = Date.parse(x.created_at) || 0, g = found[id] ||= { deviceId: id, name: '', locationId: x.location_id || l.id, lastAt: 0, count: 0 };
            g.count++; if (at > g.lastAt) { g.lastAt = at; g.name = x.device_details.device_name || g.name; g.locationId = x.location_id || g.locationId; }
          }
          cursor = d.cursor || ''; if (!cursor) break;
        }
      }
      for (const g of Object.values(found)) await store.put('reg:' + g.deviceId, g);
      return json({ found: Object.keys(found).length });
    } catch (e) { return json({ error: e.message || 'Could not reach Square.' }, 502); }
  }
  // Remove stored sales that have no register (older web orders saved before web orders were filtered out).
  if (p === '/admin/api/purge-noregister' && req.method === 'POST') {
    const gone = (await store.list('receipt:')).filter(([, r]) => !r.test && !r.deviceId).map(([k]) => k);
    for (const k of gone) await store.del(k);
    for (const [k, v] of await store.list('latest:')) if (gone.includes('receipt:' + v.id)) await store.del(k);
    return json({ removed: gone.length });
  }
  // Live preview of unsaved settings, rendered with the sample receipt. Nothing is stored.
  if (p === '/admin/api/preview' && req.method === 'POST') {
    const { config, locationId, pdf } = await req.json().catch(() => ({}));
    const clean = sanitizeConfig(config || {}, BASE_CONFIG); clean.testMode = false;
    const loc = typeof locationId === 'string' && /^[\w:-]{1,80}$/.test(locationId) ? locationId : undefined;
    let r = { ...(await demoReceipt(store, 'preview', loc)), test: false, number: '1042', url: 'https://squareup.com/receipt/preview' };
    let cfg = effectiveConfig(clean, undefined, loc);
    ({ cfg, r } = await withSquareNotes(env, store, cfg, r, loc, true));
    let html = makeRender({ CONFIG: await withWaCountry(env, store, cfg), esc, money, version: VERSION }).renderReceipt(r);
    // PDF view: show the printable page on screen, like a sheet of paper.
    if (pdf) html = html.replace('@media print{', '@media all{').replace('</head>', '<style>html{background:#d9d9dc}main>*:not(#pdfdoc){display:none!important}main{max-width:none!important;padding:0!important}#pdfdoc{display:block!important;width:794px;min-height:1123px;margin:0;background:#fff;color:#111}</style></head>');
    return json({ html });
  }
  if (p === '/admin/api/account/disconnect' && req.method === 'POST') {
    const { id } = await req.json().catch(() => ({})), a = MID.test(id || '') && await store.get('acct:' + id);
    if (!a) return json({ error: 'not found' }, 404);
    if (oauthReady(env)) { try { await oauthPost(env, '/oauth2/revoke', { client_id: env.SQUARE_APP_ID, access_token: a.accessToken }, { Authorization: 'Client ' + env.SQUARE_APP_SECRET }); } catch {} }
    await store.del('acct:' + id); await store.del('cache:branches');
    return json({ ok: true });
  }
  if (p === '/admin/api/loyalty' && req.method === 'POST') { // +1 / -1 / redeem / remove a loyalty member
    const b = await req.json().catch(() => ({})), key = String(b.key || '');
    if (!/^lc:[\w-]*:[\w-]+$/.test(key)) return json({ error: 'bad key' }, 400);
    if (b.action === 'delete') { await store.del(key); return json({ ok: true }); }
    const r = await store.adjustMember(key, b.action, (await getConfig(store)).loyalty.stamps);
    return r ? (r.error ? json({ error: 'Not enough stamps yet.' }, 400) : json({ ok: true })) : json({ error: 'not found' }, 404);
  }
  if (p === '/admin/api/loyalty/find' && req.method === 'POST') { // look a customer up in Square by exact phone or email
    const q = String((await req.json().catch(() => ({}))).q || '').trim().slice(0, 100), info = await squareInfo(env, store).catch(() => ({ m: {} }));
    const secretId = Object.entries(info.m).find(([, x]) => x.source === 'secret')?.[0] || '', country = Object.values(info.m)[0]?.country || '';
    const filter = q.includes('@') ? { email_address: { exact: q.toLowerCase() } } : normPhone(q, country) ? { phone_number: { exact: normPhone(q, country) } } : null;
    if (!filter) return json({ error: 'Type a full phone number or an email address.' }, 400);
    const found = []; let err = '';
    for (const { id, tok } of await allTokens(env, store)) {
      try { for (const c of (await sq(env, '/v2/customers/search', { method: 'POST', body: JSON.stringify({ query: { filter }, limit: 5 }) }, tok)).customers || []) found.push({ mid: id || secretId, id: c.id, name: [c.given_name, c.family_name].filter(Boolean).join(' '), phone: c.phone_number || '', email: c.email_address || '' }); }
      catch (e) { err = e.message; }
    }
    return found.length || !err ? json({ found }) : json({ error: err }, 502);
  }
  if (p === '/admin/api/loyalty/member' && req.method === 'POST') { // add a Square customer to the loyalty list (0 stamps)
    const b = await req.json().catch(() => ({}));
    if (!MID.test(b.id || '') || (b.mid && !MID.test(b.mid))) return json({ error: 'bad customer' }, 400);
    await store.setMember(b.mid || '', b.id, { name: String(b.name || '').slice(0, 100), phone: String(b.phone || '').slice(0, 30), email: String(b.email || '').slice(0, 200) });
    return json({ ok: true });
  }
  if (p === '/admin/api/signup/square' && req.method === 'POST') { // try again for a signup that did not reach Square
    const { key } = await req.json().catch(() => ({})), rec = typeof key === 'string' && key.startsWith('signup:') ? await store.get(key) : null;
    if (!rec) return json({ error: 'not found' }, 404);
    if (rec.square === 'added' || rec.square === 'existing') return json({ ok: true, square: rec.square });
    const upd = { ...rec, ...(await signupToSquare(env, store, rec.merchantId, rec)) }; delete upd.customerId; if (upd.square !== 'failed') delete upd.squareError;
    await store.put(key, upd); return json({ ok: true, square: upd.square, error: upd.squareError || '' });
  }
  if (p === '/admin/api/account/refresh' && req.method === 'POST') { await store.del('cache:branches'); return json({ ok: true }); } // re-read account details and branches from Square
  if (p === '/admin/logout' && req.method === 'POST') return new Response('ok', { headers: { 'Set-Cookie': 'ra_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' } });
  if (p === '/admin/api/config' && req.method === 'PUT') {
    const clean = sanitizeConfig(await req.json(), BASE_CONFIG);
    await store.put('config', clean);
    await store.arm();
    return json({ config: clean });
  }
  if (p === '/admin/api/reset' && req.method === 'POST') { await store.del('config'); return json({ config: await getConfig(store) }); }
  if (p === '/admin/api/delete' && req.method === 'POST') {
    const { key } = await req.json();
    if (/^(signup|feedback):/.test(key)) await store.del(key);
    return json({ ok: true });
  }
  return json({ error: 'not found' }, 404);
}

// Where Square sends the owner after they approve (or refuse). It cannot rely on the admin cookie, so the one-time state value is the proof.
async function oauthCallback(env, store, u) {
  const page = (ok, text) => html(`<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Square connection</title><body style="font:18px/1.5 system-ui;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px"><main style="max-width:420px"><h1 style="font-size:1.4rem">${ok ? 'Square account connected' : 'Not connected'}</h1><p>${esc(text)}</p><p><a href="/admin${ok ? '#accounts' : ''}">Back to the admin</a></p></main><script>${ok ? "setTimeout(function(){location.replace('/admin#accounts')},1200)" : ''}</script>`);
  const state = u.searchParams.get('state') || '', code = u.searchParams.get('code') || '', err = u.searchParams.get('error');
  const at = /^[\w-]{36}$/.test(state) ? await store.get('oauth:' + state) : null;
  if (at) await store.del('oauth:' + state); // one use only
  if (!at || Date.now() - at > 600e3) return page(false, 'This link expired or was not started from your admin. Open the admin and press "Connect a Square account" again.');
  if (err || !code) return page(false, err === 'access_denied' ? 'The connection was cancelled in Square.' : 'Square did not approve the connection.');
  if (!oauthReady(env)) return page(false, 'SQUARE_APP_ID and SQUARE_APP_SECRET are not set in Cloudflare.');
  try {
    const d = await oauthPost(env, '/oauth2/token', { client_id: env.SQUARE_APP_ID, client_secret: env.SQUARE_APP_SECRET, code, grant_type: 'authorization_code', redirect_uri: u.origin + '/oauth/square/callback' });
    if (!MID.test(d.merchant_id || '') || !d.access_token) throw new Error('Square sent an unexpected answer.');
    await store.put('acct:' + d.merchant_id, { id: d.merchant_id, accessToken: d.access_token, refreshToken: d.refresh_token || '', expiresAt: d.expires_at || '', connectedAt: Date.now(), error: '' });
    await store.del('cache:branches');
    return page(true, 'Taking you back to the admin…');
  } catch (e) { return page(false, 'Square said: ' + e.message); }
}

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    const store = env.STORE.get(env.STORE.idFromName('main'));
    const maxAge = (+env.RECEIPT_MAX_AGE_SECONDS || 180) * 1000;

    if (u.pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain', ...SEC } });
    if (u.pathname === '/version') return new Response(`tap-receipt ${VERSION} (${BUILD_DATE})`, { headers: { 'Content-Type': 'text/plain', ...SEC } });
    const fm = u.pathname.match(/^\/fonts\/sqmarket-(regular|medium|bold)\.woff$/); // SQ Market web font (public: pages need it before sign-in)
    if (fm && req.method === 'GET') return new Response(Uint8Array.from(atob(SQ_FONTS[fm[1]]), c => c.charCodeAt(0)), { headers: { 'Content-Type': 'font/woff', 'Cache-Control': 'public, max-age=2592000' } });
    if (u.pathname === '/vendor/html2canvas.min.js' && req.method === 'GET') return new Response(Uint8Array.from(atob(H2C_B64), c => c.charCodeAt(0)), { headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=2592000', 'X-Content-Type-Options': 'nosniff' } }); // picture-saving library, served from this shop so no outside site is contacted
    if (u.pathname === '/sales-icon.png') { // home-screen icon for the Sales page: the shop's logo if it is a PNG/JPEG, else a plain receipt picture
      const cfg = await getConfig(store), img = await fetchLogo(await logoUrlFor(env, store, { brand: cfg.brand }, ''));
      const body = img && /png|jpeg/.test(img.type) ? img.buf : Uint8Array.from(atob(ICON_B64), c => c.charCodeAt(0));
      return new Response(body, { headers: { 'Content-Type': img && /png|jpeg/.test(img.type) ? img.type : 'image/png', 'Cache-Control': 'public, max-age=3600' } });
    }
    const sl = u.pathname.match(/^\/s\/([0-9a-f]{32})(\/list|\/sent)?$/);
    if (sl && env.ADMIN_TOKEN) { // private Sales link, no password
      if (!(await safeEq(sl[1], await salesKey(env)))) return new Response('not found', { status: 404 });
      if (!sl[2] && req.method === 'GET') return html(SALES_HTML.replace(/\{\{SHOP\}\}/g, esc((await getConfig(store)).brand.name)));
      if (sl[2] === '/list' && req.method === 'GET') return salesList(env, store);
      if (sl[2] === '/sent' && req.method === 'POST') return salesSent(store, (await req.json().catch(() => ({}))).id);
      return new Response('not found', { status: 404 });
    }
    if (u.pathname === '/admin' || u.pathname === '/sales' || u.pathname.startsWith('/admin/')) return admin(req, env, store, u);

    if (req.method === 'GET' && u.pathname === '/oauth/square/callback') return oauthCallback(env, store, u);

    if (req.method === 'POST' && u.pathname === '/webhook') {
      const body = await req.text();
      if (!(await verifySquare(env, body, req.headers.get('x-square-hmacsha256-signature'), u, store))) {
        const m = (await store.get('meta:rejected')) || { n: 0, at: 0 };
        if (Date.now() - m.at > 10e3) await store.put('meta:rejected', { n: m.n + 1, at: Date.now() }); // throttled: junk requests can't burn the write quota
        return new Response('forbidden', { status: 403 });
      }
      try {
        const ev = JSON.parse(body);
        const mid = MID.test(ev.merchant_id || '') ? ev.merchant_id : '';
        await store.put('meta:lastWebhook', { at: Date.now(), type: ev.type, status: ev.data?.object?.payment?.status });
        if (mid) await store.put('meta:lastWebhook:' + mid, { at: Date.now(), type: ev.type });
        if (ev.type === 'payment.updated' || ev.type === 'payment.created') await handlePayment(env, store, ev.data?.object?.payment, mid);
      } catch (e) { console.error(e); return new Response('error', { status: 500 }); } // not "ok": Square then retries instead of the receipt being lost
      return new Response('ok');
    }

    // Statistics are counted off the request path where possible, and never for test data.
    const track = async (r, type, cfg) => {
      if (!r || r.test || cfg.testMode) return;
      const eff = effectiveConfig(cfg, r.deviceId, r.locationId);
      const job = store.count(r.id, type, dayKey(Date.now(), eff.brand.timezone), r.deviceId || r.locationId || 'unknown').catch(() => {});
      if (ctx?.waitUntil) ctx.waitUntil(job); else await job;
    };
    const resolveKey = (cfg, tagName) => {
      let envTags = {}; try { const t = typeof env.TAGS === 'string' ? JSON.parse(env.TAGS || '{}') : (env.TAGS || {}); envTags = t && typeof t === 'object' ? t : {}; } catch {} // a typo in TAGS must not break every tap
      const byName = Object.entries(cfg.locations || {}).find(([, l]) => l.tag === tagName)?.[0];
      // Tag name -> location/register, or the tag IS a Square location/device ID. Only "any" means latest sale anywhere.
      return byName || envTags[tagName] || tagName;
    };
    const claimed = (id, nonce, status = 302) => new Response(null, { status, headers: { Location: '/receipt/' + id, 'Set-Cookie': `rc=${id}.${nonce}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=120`, ...SEC } });

    const tag = u.pathname.match(/^\/r\/([\w-]+)$/);
    if (req.method === 'GET' && tag) {
      const cfg = await getConfig(store), key = resolveKey(cfg, tag[1]);
      if (cfg.testMode) {
        // Test mode: no queue. The latest receipt stays open (any age), else the demo receipt.
        const rec = await store.get('latest:' + key), r = rec && await store.get('receipt:' + rec.id);
        if (r) return new Response(null, { status: 302, headers: { Location: '/receipt/' + rec.id, ...SEC } });
        return new Response(null, { status: 302, headers: { Location: '/receipt/demo' + (key !== 'any' ? '?loc=' + encodeURIComponent(key) : ''), ...SEC } });
      }
      // Same phone tapping again straight away: reopen the sale it already claimed.
      const ck = (req.headers.get('Cookie') || '').match(/(?:^|; )rc=([\w-]+)\.([0-9a-f-]{36})/);
      if (ck) { const c = await store.get('claim:' + ck[1]); if (c && c.nonce === ck[2] && Date.now() - c.at < REPEAT_MS) return new Response(null, { status: 302, headers: { Location: '/receipt/' + ck[1], ...SEC } }); }
      const n = Math.max(0, Math.min(20, parseInt(u.searchParams.get('n'), 10) || 0));
      const t = await store.tap(key, maxAge, n), L = labelsOf(effectiveConfig(cfg, key));
      if (t.status === 'claimed') { await track(await store.get('receipt:' + t.id), 'taps', cfg); return claimed(t.id, t.nonce); }
      if (t.status === 'confirm') {
        const eff = effectiveConfig(cfg, t.deviceId, t.locationId), LL = labelsOf(eff), acc = eff.brand.accent;
        return themed(eff, `<h2 style="margin:0 0 6px">${esc(LL.confirmTitle)}</h2><p style="font-size:40px;font-weight:700;margin:6px 0 22px">${esc(money(t.total, t.currency))}</p>
          <form method="post" action="/claim"><input type="hidden" name="id" value="${esc(t.id)}"><input type="hidden" name="k" value="${esc(tag[1])}">
          <button style="font:inherit;border:0;border-radius:999px;padding:16px 22px;width:100%;background:${acc};color:${onHex(acc)};cursor:pointer">${esc(LL.confirmYes)}</button></form>
          <p style="margin:18px 0 0"><a href="/r/${esc(tag[1])}?n=${t.n + 1}" style="color:inherit">${esc(LL.confirmNo)}</a></p>`);
      }
      const eff = effectiveConfig(cfg, key);
      if (t.status === 'end') return themed(eff, `<p>${esc(L.noMore)}</p>`);
      // Nothing yet: the payment notification can lag the tap by a few seconds, so wait a little before giving up.
      const w = Math.max(0, Math.min(10, parseInt(u.searchParams.get('w'), 10) || 0));
      if (w < 5) return themed(eff, `<p>${esc(L.waiting)}</p><script>setTimeout(function(){location.replace('/r/${esc(tag[1])}?w=${w + 1}')},3000)</script>`, 4);
      return themed(eff, `<p>${esc(L.noReceipt)}</p>`);
    }

    // "Yes, that's my total": claim the sale shown on the confirmation page.
    // Same-origin copy of the business logo (taken from your own settings, never from the request) so "Save to photos" can draw it.
    const lg = u.pathname.match(/^\/logo\/([\w-]{1,80})$/);
    if (req.method === 'GET' && lg) {
      const cfg = await getConfig(store), r = lg[1] === 'demo' ? { locationId: u.searchParams.get('loc') || undefined } : await store.get('receipt:' + lg[1]);
      if (!r) return new Response('not found', { status: 404 });
      const img = await fetchLogo(effectiveConfig(cfg, r.deviceId, r.locationId).brand.logoUrl);
      if (!img) return new Response('not found', { status: 404 });
      return new Response(img.buf, { headers: { 'Content-Type': img.type, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" } });
    }

    if (req.method === 'POST' && u.pathname === '/claim') {
      const origin = req.headers.get('Origin');
      if (origin && origin !== u.origin) return new Response('bad request', { status: 400 });
      const f = await req.formData().catch(() => null), id = String(f?.get('id') || ''), tg = String(f?.get('k') || '');
      if (!/^[\w-]{1,80}$/.test(id) || !/^[\w-]{1,80}$/.test(tg)) return new Response('bad request', { status: 400 });
      const cfg = await getConfig(store), nonce = await store.claim(id, resolveKey(cfg, tg), maxAge);
      if (!nonce) return new Response(null, { status: 303, headers: { Location: '/r/' + tg, ...SEC } });
      await track(await store.get('receipt:' + id), 'taps', cfg);
      return claimed(id, nonce, 303);
    }

    // Anonymous usage counters from the receipt page (save / review click). Only for real receipts, once each.
    if (req.method === 'POST' && u.pathname === '/event') {
      try {
        const raw = await req.text(); if (raw.length > 300) return new Response('too large', { status: 413 });
        const d = JSON.parse(raw), type = { save: 'saves', review: 'reviews', pdf: 'saves' }[d.type];
        if (type && /^[\w-]{1,80}$/.test(d.id || '')) await track(await store.get('receipt:' + d.id), type, await getConfig(store));
      } catch {}
      return new Response('ok');
    }

    if (req.method === 'GET' && u.pathname.startsWith('/receipt/')) {
      const id = u.pathname.slice(9), base = await getConfig(store);
      let r;
      if (id === 'demo') { if (!base.testMode) return msg('Receipt not found.'); r = await demoReceipt(store, 'demo', u.searchParams.get('loc') || undefined); }
      else { r = await store.get('receipt:' + id); if (!r || (r.test && !base.testMode)) return msg('Receipt not found.'); }
      let cfg = effectiveConfig(base, r.deviceId, r.locationId);
      ({ cfg, r } = await withSquareNotes(env, store, cfg, r, u.searchParams.get('loc'), !!r.test)); // test receipts without a branch use the first Square branch
      if (r.customerId && !r.loyalty && cfg.sections.includes('loyalty')) { const tok = await tokenFor(env, store, r.merchantId); if (tok) r = { ...r, loyalty: await loyaltyFor(env, store, r.customerId, tok, r.merchantId) }; }
      if (cfg.loyalty.auto && cfg.sections.includes('loyalty') && r.customerId && id !== 'demo') { const m = await store.get('lc:' + (r.merchantId || '-') + ':' + r.customerId); r = { ...r, own: { have: m ? m.stamps : 0 } }; }
      if (id !== 'demo') await track(r, 'views', base);
      return html(makeRender({ CONFIG: await withWaCountry(env, store, cfg), esc, money, version: VERSION }).renderReceipt(r));
    }

    if (req.method === 'POST' && (u.pathname === '/signup' || u.pathname === '/feedback')) {
      const raw = await req.text();
      if (raw.length > 5000) return new Response('too large', { status: 413 });
      try {
        const d = JSON.parse(raw), at = new Date().toISOString();
        const rid = /^[\w-]{1,80}$/.test(d.id || '') ? d.id : '';
        // Spam guard: one signup and one feedback per receipt, and a small hourly cap per visitor (stored as a scrambled hash, never the address).
        const kind = u.pathname === '/signup' ? 'signup' : 'feedback';
        const sub = kind === 'signup' ? ':' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(d.email || '').trim().toLowerCase())))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 12) : '';
        if (rid && await store.get(`once:${kind}:${rid}${sub}`)) return new Response('ok'); // the same person pressing twice
        const ipk = [...await hmac(env.ADMIN_TOKEN || 'x', 'rl:' + (req.headers.get('CF-Connecting-IP') || 'x'))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
        const rlk = `rl:${kind}:${ipk}:${Math.floor(Date.now() / 3600e3)}`, used = (await store.get(rlk)) || 0;
        if (used >= (kind === 'signup' ? 10 : 20)) return new Response('ok');
        await store.put(rlk, used + 1);
        if (u.pathname === '/signup') {
          const email = String(d.email || '').trim().toLowerCase();
          if (d.consent === true && /^\S+@\S+\.\S+$/.test(email) && email.length < 200) {
            const rec = { at, email, name: String(d.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80), phone: String(d.phone || '').replace(/[^\d+\s().-]/g, '').trim().slice(0, 25) };
            const r = rid ? await store.get('receipt:' + rid) : null, cfg = await getConfig(store);
            if (cfg.signup.toSquare) {
              // Only a real receipt can add one customer, so strangers posting to this page cannot fill your Square list.
              if (r && !r.test && !r.sqSignup) { await store.put('receipt:' + rid, { ...r, sqSignup: true }); Object.assign(rec, { merchantId: r.merchantId }, await signupToSquare(env, store, r.merchantId, rec)); }
              else rec.square = 'skipped';
            }
            // Put this sale under the person who just signed up: name and phone for the /sales page, and the first stamp.
            if (r && !r.test && !r.buyer?.name && !r.buyer?.phone) {
              const upd = { ...(await store.get('receipt:' + rid)), buyer: { name: rec.name, phone: rec.phone } };
              if (rec.customerId && !upd.customerId) {
                upd.customerId = rec.customerId;
                if (cfg.loyalty.auto && (upd.total || 0) >= loyaltyMin(cfg, upd.currency)) {
                  try { const m = await store.awardStamp(r.merchantId, rec.customerId, upd.orderId || rid); if (m && !m.name && !m.phone && !m.email) await store.setMember(r.merchantId, rec.customerId, { name: rec.name, phone: rec.phone, email }); } catch {}
                }
              }
              await store.put('receipt:' + rid, upd);
            }
            delete rec.customerId;
            await store.append('signup', rec);
            if (rid) await store.put('once:signup:' + rid + sub, Date.now());
            if (rid) await track(r, 'signups', cfg);
          }
        }
        else { await store.append('feedback', { at, stars: Math.min(5, Math.max(0, Math.round(+d.stars || 0))), text: String(d.text || '').slice(0, 1000) }); if (rid) await store.put('once:feedback:' + rid + sub, Date.now()); if (rid) await track(await store.get('receipt:' + rid), 'feedback', await getConfig(store)); }
        return new Response('ok');
      } catch { return new Response('bad request', { status: 400 }); }
    }
    if (req.method === 'GET' && u.pathname === '/') { // friendly front door (nothing private; not listed by search engines)
      const cfg = await getConfig(store), n = esc(cfg.brand.name || 'Our shop');
      return new Response(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta name=robots content="noindex"><title>${n}</title><body style="font:18px system-ui;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px;line-height:1.5"><main><h1 style="font-size:28px;margin:0 0 8px">${n}</h1><p>Your receipt is just a tap away.<br>Hold your phone near the tag at the counter after you pay.</p></main>`, { headers: { 'Content-Type': 'text/html;charset=utf-8', 'X-Robots-Tag': 'noindex', ...SEC } });
    }
    return new Response('not found', { status: 404 });
  }
};
