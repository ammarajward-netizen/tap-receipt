import { title } from './util.js';
import { MID, tokenFor, awardLoyalty, sq, refundsOfPayment } from './square.js';
import { getConfig } from './store.js';

// Square refusing our token (401/403) is remembered so the admin can show "Square token stopped working", and one phone alert
// (the optional alert link in Settings) is sent per problem. A later good answer from Square clears it again.
async function tokenResult(store, e) {
  const had = await store.get('meta:tokenFail');
  if (!e) { if (had) await store.del('meta:tokenFail'); return; }
  if (e.status !== 401 && e.status !== 403) return;
  if (had) { await store.put('meta:tokenFail', { ...had, last: Date.now() }); return; }
  await store.put('meta:tokenFail', { at: Date.now(), last: Date.now(), status: e.status, error: String(e.message || '').slice(0, 200) });
  const cfg = await getConfig(store);
  if (cfg.alerts?.notifyUrl && !cfg.testMode) { try { await fetch(cfg.alerts.notifyUrl, { method: 'POST', headers: { Title: 'Receipt alert' }, body: `${cfg.brand.name}: Square refused the access token, so receipts have no item list. Open the admin page and paste a new token.` }); } catch {} }
}

// Part of the order's tax that is already inside the prices (inclusive). undefined when Square does not say.
function inclTax(o) {
  const t = o.taxes || [], inc = t.filter(x => x.type === 'INCLUSIVE');
  if (!inc.length) return 0;
  if (inc.length === t.length) return o.total_tax_money?.amount ?? undefined;
  return inc.every(x => x.applied_money?.amount != null) ? inc.reduce((n, x) => n + x.applied_money.amount, 0) : undefined;
}

// A payment taken at the counter comes from a Square device/POS app. Web orders (Square Online or another web
// shop) have no device and would otherwise hijack the "latest sale" pointer a counter customer taps on.
const ONLINE_PRODUCTS = new Set(['ONLINE_STORE', 'ECOMMERCE_API']);
const COUNTER_PRODUCTS = new Set(['SQUARE_POS', 'RESTAURANTS', 'RETAIL', 'TERMINAL_API']);
const isOnlineOrder = p => {
  const prod = p.application_details?.square_product;
  return ONLINE_PRODUCTS.has(prod) || (!p.device_details && !COUNTER_PRODUCTS.has(prod));
};

export async function handlePayment(env, store, p, mid = '') {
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
        await tokenResult(store, null);
        items = (o.line_items || []).map(i => ({ name: i.name, variation: i.variation_name && i.variation_name !== 'Regular' ? i.variation_name : '',
          qty: i.quantity, total: i.gross_sales_money?.amount ?? i.total_money?.amount, mods: (i.modifiers || []).map(m => m.name).slice(0, 6) }));
      } catch (e) { await tokenResult(store, e); }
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
  // Fallback 2 (1.39.1): still no reason or date (cash refunds at the register): ask Square for its refunds of this payment.
  if (tok && p.refunded_money?.amount && p.location_id && !(refunds || []).some(f => f.reason || f.at)) {
    try {
      const l = await refundsOfPayment(env, tok, p);
      if (l.length) refunds = l.slice(0, 5).map(f => ({ amount: f.amount_money?.amount, reason: String(f.reason || '').slice(0, 200), at: Date.parse(f.created_at) || undefined }));
    } catch {}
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
  if (!existing) { await store.index({ id: p.id, at }); for (const k of ['any', p.location_id, deviceId, mid && 'acct:' + mid]) if (k) await store.put('latest:' + k, { id: p.id, at }); }
  await store.maint(false);
  await store.arm();
}

export async function demoReceipt(store, id = 'demo', locationId, merchantId) {
  return { id, test: true, at: Date.now(), currency: (await store.get('meta:currency')) || 'USD', number: 'TEST', locationId, merchantId,
    items: [{ name: 'Flat white', variation: 'Large', qty: '2', total: 700 }, { name: 'Almond croissant', qty: '1', total: 450, mods: ['Warmed'] }],
    discount: 50, tax: 58, tip: 100, total: 1258, card: 'Visa ••4242',
    loyalty: { balance: 7, term: 'points', nextPoints: 10, nextName: 'Free coffee' } };
}
