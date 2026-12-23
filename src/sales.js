import { json } from './util.js';
import { shopCountry, branchNames, squareInfo } from './square.js';
import { getConfig } from './store.js';
import { dialFor } from './dial.js';

export async function salesList(env, store, account = '') {
    const cfg = await getConfig(store), names = await branchNames(env, store), info = await squareInfo(env, store).catch(() => ({ m: {}, acct: {} })), multi = Object.keys(info.m).length > 1,
      nick = id => (id && (cfg.accounts?.[id]?.name || info.m[id]?.businessName)) || '', sent = Object.fromEntries((await store.list('wa:')).map(([k, at]) => [k.slice(3), at]));
    const sales = (await store.recent(700)).filter(r => !r.test && (!account || (r.merchantId || info.acct[r.locationId]) === account)).sort((a, b) => (b.paidAt || b.at) - (a.paidAt || a.at)).slice(0, 600).map(r => ({
      id: r.id, at: r.paidAt || r.at, total: r.total, currency: r.currency, refunded: r.refunded || 0, method: r.card || '', register: r.deviceName || '', branch: (multi && nick(r.merchantId || info.acct[r.locationId]) ? nick(r.merchantId || info.acct[r.locationId]) + ' · ' : '') + (names[r.locationId] || ''),
      items: (r.items || []).slice(0, 4).map(i => (Number(i.qty) > 1 ? i.qty + ' × ' : '') + i.name).join(', ') + ((r.items || []).length > 4 ? ' …' : ''), name: r.buyer?.name || '', phone: r.buyer?.phone || '', sentAt: sent[r.id] || null }));
    const waCountry = cfg.whatsapp.country || dialFor(await shopCountry(env, store, '')); // empty setting = follow the Square country
    return json({ shop: cfg.brand.name, wa: { ...cfg.whatsapp, country: waCountry }, branches: [...new Set(sales.map(x => x.branch).filter(Boolean))], sales });
}
export async function salesSent(store, id) {
  if (!/^[\w-]{1,80}$/.test(id || '') || !(await store.get('receipt:' + id))) return json({ error: 'not found' }, 404);
  await store.put('wa:' + id, Date.now()); return json({ ok: true });
}
