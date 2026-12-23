import { esc, money, html, json, msg, safeEq, toCsv, SEC } from './util.js';
import { LOGIN } from './pages.js';
import { qrLogo } from './logo.js';
import { SQ_BASE, oauthReady, SCOPES, MID, oauthPost, allTokens, squareInfo, normPhone, withWaCountry, signupToSquare, sq, withSquareNotes, catalogItems, tokenFor, tokenOfAccount, refundsOfPayment } from './square.js';
import { getConfig, rtKey } from './store.js';
import { appToken, saveToken, clearToken, tokenInfo, looksLikeToken } from './vault.js';
import { webhookUrl, sigKey, salesKey, newSession, revokeSessions, clientIp, isLocked, failedAttempt, clearFails, isAdmin } from './auth.js';
import { salesList, salesSent } from './sales.js';
import { demoReceipt } from './payment.js';
import BASE_CONFIG from '../config.json';
import ADMIN_HTML from './admin.html';
import SALES_HTML from './sales.html';
import makeRender from './render.js';
import { sanitizeConfig, effectiveConfig, LABELS } from './config-util.js';
import { qrSvg, qrFill } from './qr.js';
import { VERSION, BUILD_DATE } from './version.js';
import { dialFor } from './dial.js';

// Registers learned from Square's own sales history (saved as reg:<deviceId>) plus those seen on stored receipts.
const mergeRegs = (saved, list) => { const have = new Set(list.map(g => g.deviceId)); return list.concat(saved.filter(g => !have.has(g.deviceId))).sort((a, b) => b.lastAt - a.lastAt); };

// What a full backup carries: settings, sales, customers, loyalty and statistics. NOT included, on purpose: Square sign-ins
// (acct:, meta:apptoken), the webhook signature key, admin sessions and lockout counters. Those belong to the old account and must be set up again.
const BACKUP_KEYS = /^(config|meta:currency|(receipt|rt|signup|feedback|lc|ls|reg|wa|latest|ev|stat|once):.+)$/;

export async function admin(req, env, store, u) {
  const p = u.pathname;
  if (!env.ADMIN_TOKEN) return msg('Admin is disabled. Set the ADMIN_TOKEN secret in Cloudflare to enable it.');

  if (p === '/admin/login' && req.method === 'POST') {
    // Lockout is counted per visitor address, so a stranger guessing wrong cannot lock the owner out of their own shop.
    const ip = clientIp(req);
    if (await isLocked(store, ip)) return json({ error: 'locked' }, 429);
    let token = ''; try { token = (await req.json()).token || ''; } catch {}
    if (token && await safeEq(token, env.ADMIN_TOKEN)) {
      await clearFails(store, ip);
      return new Response('ok', { headers: { 'Set-Cookie': `ra_session=${await newSession(env, store)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800` } });
    }
    await failedAttempt(store, ip);
    return json({ error: 'wrong' }, 401);
  }
  // Guessing the token through the Bearer header counts against the same lockout (it used to be unlimited).
  if (/^Bearer /.test(req.headers.get('Authorization') || '')) {
    const ip = clientIp(req);
    if (await isLocked(store, ip)) return json({ error: 'locked' }, 429);
    if (!(await isAdmin(req, env, store))) { await failedAttempt(store, ip); return json({ error: 'unauthorised' }, 401); }
  }
  if (!(await isAdmin(req, env, store))) return p === '/admin' || p === '/sales' ? LOGIN() : json({ error: 'unauthorised' }, 401);
  if (p === '/admin' && req.method === 'GET') return html(ADMIN_HTML);
  if (p === '/sales' && req.method === 'GET') return html(SALES_HTML.replace(/\{\{SHOP\}\}/g, esc((await getConfig(store)).brand.name)));

  // Staff sales list (the /sales page): newest first, with the customer's phone when a Square customer was attached.
  // "What did Square send for this refund?" Read-only, shows only refund-related facts (never tokens or card details). Without ?id= it uses the newest refunded sale.
  if (p === '/admin/api/refund-peek' && req.method === 'GET') {
    let id = u.searchParams.get('id') || '';
    if (!id) id = ((await store.recent(100)).find(r => r.refunded) || {}).id || '';
    if (!id || !MID.test(id)) return new Response('No refunded sale found yet. Make a small cash sale, refund it in Square, wait a minute, then open this page again.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    const rec = await store.get('receipt:' + id), out = { version: VERSION, id, storedOnReceipt: { refunded: rec?.refunded, refunds: rec?.refunds } };
    const tok = await tokenFor(env, store, rec?.merchantId); let pay = {};
    const pickRefund = f => ({ id: f.id, status: f.status, reason: f.reason, created_at: f.created_at, amount_money: f.amount_money, destination_type: f.destination_type, unlinked: f.unlinked, payment_id: f.payment_id });
    try {
      pay = (await sq(env, `/v2/payments/${encodeURIComponent(id)}`, {}, tok)).payment || {};
      out.payment = { status: pay.status, source_type: pay.source_type, location_id: pay.location_id, order_id: pay.order_id, created_at: pay.created_at, updated_at: pay.updated_at, total_money: pay.total_money, refunded_money: pay.refunded_money, refund_ids: pay.refund_ids };
      if (pay.order_id) {
        const o = (await sq(env, `/v2/orders/${encodeURIComponent(pay.order_id)}`, {}, tok)).order || {};
        out.order = { state: o.state, refunds: (o.refunds || []).map(f => ({ id: f.id, reason: f.reason, status: f.status, created_at: f.created_at, amount_money: f.amount_money })),
          returns: (o.returns || []).map(x => ({ source_order_id: x.source_order_id, return_line_items: (x.return_line_items || []).length, return_amounts: x.return_amounts })),
          tenders: (o.tenders || []).map(t => ({ type: t.type, amount_money: t.amount_money })), return_tenders_count: (o.return_tenders || []).length };
      }
    } catch (e) { out.squareError = e.message; }
    try { out.squareRefundList = (await refundsOfPayment(env, tok, { id, location_id: pay.location_id || rec?.locationId, created_at: pay.created_at })).map(pickRefund); } catch (e) { out.squareRefundListError = e.message; }
    return new Response(JSON.stringify(out, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  }

  if (p === '/admin/api/sales' && req.method === 'GET') {
    return salesList(env, store, u.searchParams.get('account') || '');
  }
  if (p === '/admin/api/sales/sent' && req.method === 'POST') { // the cashier pressed the WhatsApp button for this sale (same header + origin check as every other change)
    if (req.headers.get('X-Admin') !== '1' || (req.headers.get('Origin') && req.headers.get('Origin') !== u.origin)) return json({ error: 'bad request' }, 400);
    return salesSent(store, (await req.json().catch(() => ({}))).id);
  }

  if (p === '/admin/export' && req.method === 'GET') {
    const type = u.searchParams.get('type') === 'feedback' ? 'feedback' : 'signup';
    const want = u.searchParams.get('account') || '', cfg0 = await getConfig(store), info0 = await squareInfo(env, store).catch(() => ({ m: {} }));
    const nick = id => (id && (cfg0.accounts?.[id]?.name || info0.m?.[id]?.businessName)) || '';
    let rows = (await store.list(type)).map(e => e[1]).filter(r => !want || r.merchantId === want);
    const multi = Object.keys(info0.m || {}).length > 1; // the account column only appears with several accounts, so single-account files stay as they were
    rows = rows.map(r => type === 'signup' ? { at: r.at, name: r.name || '', email: r.email, phone: r.phone || '', square: r.square || '', ...(multi ? { account: nick(r.merchantId) } : {}) }
      : { at: r.at, stars: r.stars, text: r.text, ...(multi ? { account: nick(r.merchantId) } : {}) });
    return new Response(toCsv(rows), { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="${type}.csv"`, ...SEC } });
  }

  // QR code (SVG) for a tap link on this site, to print next to the NFC card.
  if (p === '/admin/qr' && req.method === 'GET') {
    const t = u.searchParams.get('u') || '';
    if (t.length > 200 || !t.startsWith(u.origin + '/r/') || !/^https?:\/\/[\w.:-]+\/r\/[\w-]+$/.test(t)) return json({ error: 'bad link' }, 400);
    const cfg = await getConfig(store), tg = t.split('/r/')[1], byName = Object.entries(cfg.locations || {}).find(([, l]) => l.tag === tg)?.[0];
    const byAcct = byName ? undefined : Object.entries(cfg.accounts || {}).find(([, a]) => a.tag === tg)?.[0];
    const eff = effectiveConfig(cfg, byName || byAcct || tg), sp = u.searchParams, Q = cfg.qr;
    const style = ['dots', 'square'].includes(sp.get('style')) ? sp.get('style') : Q.style, mode = ['black', 'brand', 'gradient'].includes(sp.get('color')) ? sp.get('color') : Q.color;
    const eyes = ['round', 'sharp'].includes(sp.get('eyes')) ? sp.get('eyes') : Q.eyes;
    const second = /^[0-9a-f]{6}$/i.test(sp.get('c2') || '') ? '#' + sp.get('c2') : Q.color2;
    const logo = (sp.has('logo') ? sp.get('logo') !== '0' : Q.logo) ? await qrLogo(env, store, eff, byName || tg, byAcct || cfg.locations?.[byName || tg]?.account || '') : null;
    const label = (sp.has('label') ? sp.get('label') !== '0' : Q.label) ? eff.brand.name : '';
    const h = { 'Content-Type': 'image/svg+xml', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:", ...SEC };
    if (u.searchParams.get('download') === '1') h['Content-Disposition'] = `attachment; filename="qr-${tg}.svg"`;
    return new Response(qrSvg(t, { px: 6, logo, style, eyes, fill: qrFill(mode, eff.brand.accent, second), label, transparent: sp.get('bg') === '0' }), { headers: h });
  }

  // Pull business + locations from every connected Square account (read-only; nothing is saved until you press Save in the admin).
  if (p === '/admin/api/square' && req.method === 'GET') {
    if (!(await allTokens(env, store)).length) return json({ error: 'No Square account is connected yet. Use "Connect a Square account" on the Locations tab, or save your Square token on the Locations tab.' }, 400);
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
    const toks = await allTokens(env, store), appTok = await appToken(env, store), tinfo = await tokenInfo(env, store);
    const out = { tokenSet: toks.length > 0, tokenSource: tinfo.source, tokenUnreadable: tinfo.unreadable, tokenSavedAt: tinfo.savedAt, signatureKeySet: !!(await sigKey(env, store)), sigKeyAuto: !env.SQUARE_WEBHOOK_SIGNATURE_KEY && !!(await store.get('meta:sigkey')), canAutoWebhook: !!appTok && !env.SQUARE_WEBHOOK_SIGNATURE_KEY, notificationUrl: webhookUrl(env, u),
      urlLooksReal: webhookUrl(env, u).startsWith(u.origin) && webhookUrl(env, u).endsWith('/webhook'), urlAuto: webhookUrl(env, u) === u.origin + '/webhook' && !(env.SQUARE_NOTIFICATION_URL && !/CHANGE-ME/i.test(env.SQUARE_NOTIFICATION_URL)),
      expectedUrl: u.origin + '/webhook', lastWebhook: (await store.get('meta:lastWebhook')) || null, rejected: (await store.get('meta:rejected')) || null,
      onlineSkipped: (await store.get('meta:onlineSkipped')) || null, oauthReady: oauthReady(env), accounts: [] };
    for (const t of toks) {
      try { const me = (await sq(env, '/v2/merchants/me', {}, t.tok)).merchant || {}; out.accounts.push({ id: t.id || me.id || '', ok: true, business: me.business_name || me.id }); }
      catch (e) { out.accounts.push({ id: t.id, ok: false, error: e.message }); }
    }
    if (toks.length && out.accounts.length && out.accounts.every(x => x.ok)) await store.del('meta:tokenFail');
    if (toks.length) { const bad = out.accounts.find(x => !x.ok); out.token = bad ? { ok: false, error: bad.error } : { ok: true, business: out.accounts.map(x => x.business).join(', ') }; }
    if (appTok) { // only the app's own token may list webhook subscriptions
      try {
        const subs = (await sq(env, '/v2/webhooks/subscriptions', {}, appTok)).subscriptions || [];
        const mine = subs.find(s => s.notification_url === webhookUrl(env, u));
        out.webhook = { checked: true, registered: !!mine, enabled: !!mine?.enabled, hasEvent: !!mine?.event_types?.includes('payment.updated'), total: subs.length };
      } catch (e) { out.webhook = { checked: false, error: e.message }; }
    }
    return json(out);
  }

  // "Create the webhook for me": registers this app's address in Square and keeps the signature key (no copy-paste).
  // Needs the app's own production token (the SQUARE_ACCESS_TOKEN secret); Square does not allow this with a connected-account token.
  if (p === '/admin/api/webhook/create' && req.method === 'POST') {
    const appTok = await appToken(env, store);
    if (!appTok) return json({ ok: false, error: 'Save your Square token first (Locations tab, Square token), or add the SQUARE_ACCESS_TOKEN secret in Cloudflare. It is in the Square Developer Dashboard -> your app -> Credentials -> Production access token.' });
    if (env.SQUARE_WEBHOOK_SIGNATURE_KEY) return json({ ok: false, error: 'A SQUARE_WEBHOOK_SIGNATURE_KEY secret is already set, so nothing was changed. Delete that secret first if you want the app to manage the key.' });
    const url = webhookUrl(env, u);
    try {
      const subs = (await sq(env, '/v2/webhooks/subscriptions', {}, appTok)).subscriptions || [];
      const mine = subs.find(x => x.notification_url === url);
      let key = '', how = '';
      if (mine) { // already registered: ask Square for a fresh key (the old one cannot be read back)
        key = (await sq(env, `/v2/webhooks/subscriptions/${encodeURIComponent(mine.id)}/signature-key`, { method: 'POST', body: JSON.stringify({ idempotency_key: crypto.randomUUID() }) }, appTok)).signature_key;
        how = 'renewed';
        if (!mine.enabled || !mine.event_types?.includes('payment.updated')) how += '; but in Square the subscription is switched off or lacks payment.updated. Fix that in Square -> Webhooks -> Subscriptions.';
      } else {
        const d = await sq(env, '/v2/webhooks/subscriptions', { method: 'POST', body: JSON.stringify({ idempotency_key: crypto.randomUUID(),
          subscription: { name: 'Receipts', event_types: ['payment.updated'], notification_url: url } }) }, appTok);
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
      accounts.push({ id, source: m.source, businessName: m.businessName, nickname: cfg.accounts?.[id]?.name || '', country: m.country, currency: m.currency, connectedAt: rec?.connectedAt || null, expiresAt: rec?.expiresAt || null,
        error: m.error || rec?.error || '', lastWebhookAt: lw?.at || null, sales: mine.length, lastSaleAt: mine[0]?.at || null,
        locations: Object.keys(info.acct).filter(k => info.acct[k] === id).map(k => ({ id: k, name: info.names[k] })) });
    }
    const regSaved = (await store.list('reg:', 500)).map(([, v]) => v), real = receipts.filter(r => !r.test), lastSaleAt = real.length ? real[0].at : null, rej = await store.get('meta:rejected'), lw = await store.get('meta:lastWebhook');
    return json({
      loyalty: (await store.list('lc:', 2000)).map(([key, c]) => ({ key, name: c.name || '', phone: c.phone || '', email: c.email || '', mid: c.mid || '', stamps: c.stamps, earned: c.earned, redeemed: c.redeemed, last: c.last || c.since })).sort((a, b) => b.last - a.last),
      config: cfg, waAuto: dialFor(Object.values(info.m).find(x => x.country)?.country || ''), accounts, oauth: { ready: oauthReady(env), redirectUri: u.origin + '/oauth/square/callback' },
      alert: { lastSaleAt, hours: cfg.alerts.noSalesHours, stale: !cfg.testMode && !!lastSaleAt && Date.now() - lastSaleAt > cfg.alerts.noSalesHours * 3600e3,
        rejected: rej && rej.at > (lw?.at || 0) ? rej : null, notify: !!cfg.alerts.notifyUrl, tokenFail: (await store.get('meta:tokenFail')) || null },
      stats: Object.fromEntries((await store.list('stat:', 1000)).slice(-30).map(([k, v]) => [k.slice(5), v])),
      receipts: receipts.slice(0, 50).map(r => ({ id: r.id, at: r.at, total: money(r.total, r.currency), number: r.number, locationId: r.locationId, merchantId: r.merchantId || info.acct[r.locationId] || '', deviceId: r.deviceId, test: !!r.test, device: r.deviceName, product: r.product, ev: evMap[r.id] || [] })),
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
  // Paste a new Square token in the admin. It is tested with Square first; only a working token is saved (encrypted, never shown again).
  if (p === '/admin/api/square-token' && req.method === 'POST') {
    const t = String((await req.json().catch(() => ({}))).token || '').trim();
    if (!looksLikeToken(t)) return json({ ok: false, error: 'That does not look like a Square access token. Copy the Production access token again, without spaces.' });
    let me;
    try { me = (await sq(env, '/v2/merchants/me', {}, t)).merchant || {}; }
    catch (e) { return json({ ok: false, error: 'Square did not accept this token (' + e.message + '). Nothing was changed.' }); }
    let webhookFound = null; // does the Square app behind this token have our webhook address? (if not, press "Create the webhook for me")
    try { webhookFound = ((await sq(env, '/v2/webhooks/subscriptions', {}, t)).subscriptions || []).some(x => x.notification_url === webhookUrl(env, u)); } catch {}
    await saveToken(env, store, t); await store.del('cache:branches');
    return json({ ok: true, business: me.business_name || me.id || '', webhookFound });
  }
  if (p === '/admin/api/square-token/remove' && req.method === 'POST') { await clearToken(store); await store.del('cache:branches'); return json({ ok: true, source: (await tokenInfo(env, store)).source }); }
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
      const info = await squareInfo(env, store), since = new Date(Date.now() - 90 * 864e5).toISOString(), found = {}, skipped = [];
      for (const l of info.locs.filter(x => !x.status || x.status === 'ACTIVE')) {
        const tok = await tokenOfAccount(env, store, info, info.acct[l.id]);
        if (!tok) { skipped.push(l.name || l.id); continue; } // that branch's account is not connected: never try another account's sign-in
        try {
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
        } catch (e) { skipped.push((l.name || l.id) + ' (' + (e.message || 'Square refused') + ')'); } // one branch failing must not stop the others
      }
      for (const g of Object.values(found)) await store.put('reg:' + g.deviceId, g);
      if (!Object.keys(found).length && skipped.length && skipped.length >= info.locs.filter(x => !x.status || x.status === 'ACTIVE').length) return json({ error: 'Could not read registers: ' + skipped.join('; ') }, 502);
      return json({ found: Object.keys(found).length, skipped });
    } catch (e) { return json({ error: e.message || 'Could not reach Square.' }, 502); }
  }
  // Remove stored sales that have no register (older web orders saved before web orders were filtered out).
  if (p === '/admin/api/purge-noregister' && req.method === 'POST') {
    const goneR = (await store.list('receipt:')).filter(([, r]) => !r.test && !r.deviceId), gone = goneR.map(([k]) => k);
    for (const [k, r] of goneR) { await store.del(k); await store.del(rtKey(r)); }
    for (const [k, v] of await store.list('latest:')) if (gone.includes('receipt:' + v.id)) await store.del(k);
    return json({ removed: gone.length });
  }
  // Live preview of unsaved settings, rendered with the sample receipt. Nothing is stored.
  if (p === '/admin/api/preview' && req.method === 'POST') {
    const { config, locationId, accountId, pdf } = await req.json().catch(() => ({}));
    const clean = sanitizeConfig(config || {}, BASE_CONFIG); clean.testMode = false;
    const loc = typeof locationId === 'string' && /^[\w:-]{1,80}$/.test(locationId) ? locationId : undefined;
    let r = { ...(await demoReceipt(store, 'preview', loc)), test: false, number: '1042', url: 'https://squareup.com/receipt/preview' };
    const acct = typeof accountId === 'string' && MID.test(accountId) ? accountId : undefined;
    let cfg = effectiveConfig(clean, undefined, loc, acct);
    ({ cfg, r } = await withSquareNotes(env, store, cfg, r, loc, true));
    let html = makeRender({ CONFIG: await withWaCountry(env, store, cfg, acct || clean.locations?.[loc]?.account || ''), esc, money, version: VERSION }).renderReceipt(r);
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
  if (p === '/admin/logout' && req.method === 'POST') { await revokeSessions(store); return new Response('ok', { headers: { 'Set-Cookie': 'ra_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' } }); } // signs out every device
  if (p === '/admin/api/config' && req.method === 'PUT') {
    const sent = await req.json(), clean = sanitizeConfig(sent, BASE_CONFIG);
    // Remember which Square account each branch/register belongs to (from Square's own data), so its look and links follow the account.
    try {
      const info = await squareInfo(env, store), regs = Object.fromEntries((await store.list('reg:', 500)).map(([, v]) => [v.deviceId, v.locationId]));
      for (const [id, l] of Object.entries(clean.locations)) if (!l.account) { const a = info.acct[id] || info.acct[regs[id]]; if (a && MID.test(a)) l.account = a; }
    } catch {}
    const dropped = Object.entries(sent.locations || {}).filter(([id, l]) => l?.tag && clean.locations[id] && !clean.locations[id].tag).map(([id, l]) => ({ id, tag: l.tag }));
    await store.put('config', clean);
    await store.arm();
    return json({ config: clean, dropped });
  }
  // ---- Full backup / restore, for moving to another Cloudflare account. Secrets are never included (see BACKUP_KEYS).
  if (p === '/admin/api/backup' && req.method === 'GET') {
    const data = {};
    for (const [k, v] of await store.list('')) if (BACKUP_KEYS.test(k)) data[k] = v;
    const body = JSON.stringify({ app: 'tap-receipt', kind: 'full-backup', format: 1, version: VERSION, savedAt: new Date().toISOString(), data });
    return new Response(body, { headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="tap-receipt-backup-${new Date().toISOString().slice(0, 10)}.json"`, ...SEC } });
  }
  if (p === '/admin/api/restore' && req.method === 'POST') {
    if (req.headers.get('X-Admin') !== '1' || (req.headers.get('Origin') && req.headers.get('Origin') !== u.origin)) return json({ error: 'bad request' }, 400);
    const b = await req.json().catch(() => null), d = b && b.kind === 'full-backup' && b.data && typeof b.data === 'object' ? b.data : null;
    if (!d) return json({ error: 'This file is not a full Tap Receipt backup. Use "Download full backup" on the old account.' }, 400);
    let n = 0, skipped = 0;
    for (const [k, v] of Object.entries(d)) {
      if (!BACKUP_KEYS.test(k) || v === undefined) { skipped++; continue; }
      await store.put(k, k === 'config' ? sanitizeConfig(v, BASE_CONFIG) : v); n++;
    }
    await store.arm();
    return json({ ok: true, restored: n, skipped });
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
export async function oauthCallback(env, store, u) {
  const page = (ok, text) => html(`<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Square connection</title><body style="font:18px/1.5 system-ui;display:grid;place-items:center;min-height:100vh;min-height:100dvh;margin:0;text-align:center;padding:24px"><main style="max-width:420px"><h1 style="font-size:1.4rem">${ok ? 'Square account connected' : 'Not connected'}</h1><p>${esc(text)}</p><p><a href="/admin${ok ? '#accounts' : ''}">Back to the admin</a></p></main><script>${ok ? "setTimeout(function(){location.replace('/admin#accounts')},1200)" : ''}</script>`);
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
