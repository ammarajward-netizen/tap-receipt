import { dayKey } from './util.js';
import { accountToken } from './square.js';
import { DurableObject } from 'cloudflare:workers';
import BASE_CONFIG from '../config.json';
import { sanitizeConfig } from './config-util.js';

const pad = n => String(Math.max(0, Math.floor(n))).padStart(13, '0');
export const rtKey = r => `rt:${pad(r.at)}:${r.id}`;
export const REPEAT_MS = 30e3; // tapping again within 30 s reopens the same receipt for the same phone

// One global instance holds all data, so a tap always sees the latest webhook write.
export class Store extends DurableObject {
  get(k) { return this.ctx.storage.get(k); }
  put(k, v) { return this.ctx.storage.put(k, v); }
  del(k) { return this.ctx.storage.delete(k); }
  append(prefix, v) { return this.ctx.storage.put(`${prefix}:${Date.now()}:${crypto.randomUUID().slice(0, 6)}`, v); }
  async list(prefix, limit) { return [...(await this.ctx.storage.list({ prefix, limit })).entries()]; }
  // ---- Time index of real sales: "rt:<first-seen time, 13 digits>:<receipt id>". It lets a tap read only the last few minutes of sales,
  // and the Sales page only the newest ones, instead of reading every stored receipt. Written when a sale is first seen.
  async index(r) { if (r && !r.test) await this.put(rtKey(r), 1); }
  // Sales first seen at or after `since`, oldest first (what a tap can claim).
  async sinceTime(since) { return [...(await this.ctx.storage.list({ prefix: 'rt:', start: 'rt:' + pad(since) })).keys()].map(k => k.slice(17)); }
  // The newest real sales, newest first. The first call after an upgrade builds the index from the stored receipts (once).
  async recent(limit) {
    if (!(await this.get('meta:rtBuilt'))) { for (const [, r] of await this.list('receipt:')) await this.index(r); await this.put('meta:rtBuilt', Date.now()); }
    const out = [];
    for (const k of (await this.ctx.storage.list({ prefix: 'rt:', reverse: true, limit })).keys()) {
      const r = await this.get('receipt:' + k.slice(17));
      if (r) out.push(r); else await this.del(k); // the sale was deleted: drop its index entry
    }
    return out;
  }
  // ---- tap queue: each sale can be claimed by one tap, oldest first. Runs inside the object, so two simultaneous taps can't take the same sale.
  async cands(key, maxAge) {
    const now = Date.now(), out = [];
    for (const id of await this.sinceTime(now - maxAge)) {
      const [r, c] = await Promise.all([this.get('receipt:' + id), this.get('claim:' + id)]);
      if (r && !r.test && !c && now - r.at < maxAge && (key === 'any' || r.locationId === key || r.deviceId === key || (key.startsWith('acct:') && r.merchantId === key.slice(5)))) out.push(r);
    }
    return out.sort((a, b) => a.at - b.at);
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
    return { status: 'confirm', n, count: c.length, id: r.id, total: r.total, currency: r.currency, deviceId: r.deviceId, locationId: r.locationId, merchantId: r.merchantId };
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
  for (const [k, r] of rs) if (gone.has(k)) { await store.del(k); await store.del(rtKey(r)); }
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
  const al = cfg.alerts, real = rs.filter(([k, r]) => keep.has(k) && !r.test), groups = {};
  for (const [, r] of real) groups[r.merchantId || ''] = Math.max(groups[r.merchantId || ''] || 0, r.at);
  const ids = Object.keys(groups), multi = ids.length > 1;
  for (const mid of ids) { // one check per Square account, so a quiet account is not hidden by a busy one
    const last = groups[mid], mk = multi && mid ? 'meta:alertFor:' + mid : 'meta:alertFor';
    if (cfg.accounts?.[mid]?.paused) continue;
    if (al.notifyUrl && !cfg.testMode && last && now - last > al.noSalesHours * 3600e3 && (await store.get(mk)) !== last) {
      await store.put(mk, last);
      const who = multi && mid ? (cfg.accounts?.[mid]?.name || 'a Square account') + ': ' : '';
      try { await fetch(al.notifyUrl, { method: 'POST', headers: { Title: 'Receipt alert' }, body: `${cfg.brand.name}: ${who}no sales received for over ${al.noSalesHours} hours. If the shop is open, check the Square webhook.` }); } catch {}
    }
  }
  await store.put('meta:lastMaint', Date.now());
}

const TEST_MODE_HOURS = 48;
export async function getConfig(store) {
  const saved = await store.get('config');
  const cfg = saved ? sanitizeConfig(saved, BASE_CONFIG) : sanitizeConfig(BASE_CONFIG, BASE_CONFIG);
  // Safety: test mode (which shows the latest receipt at any age) switches itself off after 48 hours.
  if (cfg.testMode) { const since = await store.get('meta:testSince'); if (!since || Date.now() - since > TEST_MODE_HOURS * 3600e3) cfg.testMode = false; }
  return cfg;
}
