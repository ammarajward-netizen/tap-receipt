// Tap-for-receipt on Cloudflare Workers + Durable Object (strongly consistent storage), with an admin panel.
import { esc, money, html, msg, onHex, labelsOf, dayKey, safeEq, hmac, SEC } from './util.js';
import { themed } from './pages.js';
import { fetchLogo, logoUrlFor } from './logo.js';
import { MID, tokenFor, withWaCountry, loyaltyFor, withSquareNotes } from './square.js';
import { REPEAT_MS, getConfig } from './store.js';
import { verifySquare, salesKey } from './auth.js';
import { salesList, salesSent } from './sales.js';
import { handlePayment, demoReceipt } from './payment.js';
import { admin, oauthCallback } from './admin-api.js';
import { handleSignup } from './signup.js';
import SALES_HTML from './sales.html';
import { ICON_B64 } from './icon.js';
import { SQ_FONTS } from './fonts.js';
import { H2C_B64 } from './html2canvas.js';
import makeRender from './render.js';
import { effectiveConfig } from './config-util.js';
import { VERSION, BUILD_DATE } from './version.js';

// The Durable Object class must be exported from the entry file (see wrangler.jsonc).
export { Store } from './store.js';

// Router: every request starts here. The work lives in the other files (see the file map in SETUP-AND-HANDOFF.md).
export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    const store = env.STORE.get(env.STORE.idFromName('main'));
    const maxAge = (+env.RECEIPT_MAX_AGE_SECONDS || 180) * 1000;

    if (u.pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain', ...SEC } });
    if (u.pathname === '/version') return new Response(`tap-receipt ${VERSION} (${BUILD_DATE})`, { headers: { 'Content-Type': 'text/plain', ...SEC } });
    const fm = u.pathname.match(/^\/fonts\/sqmarket-(regular|medium|bold)\.woff$/); // SQ Market web font (public: pages need it before sign-in)
    if (fm && req.method === 'GET') return !SQ_FONTS[fm[1]] ? new Response('not found', { status: 404 }) : new Response(Uint8Array.from(atob(SQ_FONTS[fm[1]]), c => c.charCodeAt(0)), { headers: { 'Content-Type': 'font/woff', 'Cache-Control': 'public, max-age=2592000' } });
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
      if (sl[2] === '/list' && req.method === 'GET') return salesList(env, store, new URL(req.url).searchParams.get('account') || '');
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
      const eff = effectiveConfig(cfg, r.deviceId, r.locationId, r.merchantId);
      const job = store.count(r.id, type, dayKey(Date.now(), eff.brand.timezone), r.deviceId || r.locationId || 'unknown').catch(() => {});
      if (ctx?.waitUntil) ctx.waitUntil(job); else await job;
    };
    const resolveKey = (cfg, tagName) => {
      let envTags = {}; try { const t = typeof env.TAGS === 'string' ? JSON.parse(env.TAGS || '{}') : (env.TAGS || {}); envTags = t && typeof t === 'object' ? t : {}; } catch {} // a typo in TAGS must not break every tap
      const byName = Object.entries(cfg.locations || {}).find(([, l]) => l.tag === tagName)?.[0];
      // Tag name -> location/register, or the tag IS a Square location/device ID. Only "any" means latest sale anywhere.
      const byAcct = Object.entries(cfg.accounts || {}).find(([, a]) => a.tag === tagName)?.[0]; // a link name of a whole Square account
      return byName || (byAcct && 'acct:' + byAcct) || envTags[tagName] || tagName;
    };
    const layer = k => String(k).startsWith('acct:') ? String(k).slice(5) : k; // a key for a whole account -> its settings layer
    const claimed = (id, nonce, status = 302) => new Response(null, { status, headers: { Location: '/receipt/' + id, 'Set-Cookie': `rc=${id}.${nonce}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=120`, ...SEC } });

    const tag = u.pathname.match(/^\/r\/([\w-]+)$/);
    if (req.method === 'GET' && tag) {
      const cfg = await getConfig(store), key = resolveKey(cfg, tag[1]);
      if (cfg.testMode) {
        // Test mode: no queue. The latest receipt stays open (any age), else the demo receipt.
        const rec = await store.get('latest:' + key), r = rec && await store.get('receipt:' + rec.id);
        if (r) return new Response(null, { status: 302, headers: { Location: '/receipt/' + rec.id, ...SEC } });
        return new Response(null, { status: 302, headers: { Location: '/receipt/demo' + (key.startsWith('acct:') ? '?acct=' + encodeURIComponent(key.slice(5)) : key !== 'any' ? '?loc=' + encodeURIComponent(key) : ''), ...SEC } });
      }
      // Same phone tapping again straight away: reopen the sale it already claimed.
      const ck = (req.headers.get('Cookie') || '').match(/(?:^|; )rc=([\w-]+)\.([0-9a-f-]{36})/);
      if (ck) { const c = await store.get('claim:' + ck[1]); if (c && c.nonce === ck[2] && Date.now() - c.at < REPEAT_MS) return new Response(null, { status: 302, headers: { Location: '/receipt/' + ck[1], ...SEC } }); }
      const n = Math.max(0, Math.min(20, parseInt(u.searchParams.get('n'), 10) || 0));
      const t = await store.tap(key, maxAge, n), L = labelsOf(effectiveConfig(cfg, layer(key)));
      if (t.status === 'claimed') { await track(await store.get('receipt:' + t.id), 'taps', cfg); return claimed(t.id, t.nonce); }
      if (t.status === 'confirm') {
        const eff = effectiveConfig(cfg, t.deviceId, t.locationId, t.merchantId), LL = labelsOf(eff), acc = eff.brand.accent;
        return themed(eff, `<h2 style="margin:0 0 6px">${esc(LL.confirmTitle)}</h2><p style="font-size:40px;font-weight:700;margin:6px 0 22px">${esc(money(t.total, t.currency))}</p>
          <form method="post" action="/claim"><input type="hidden" name="id" value="${esc(t.id)}"><input type="hidden" name="k" value="${esc(tag[1])}">
          <button style="font:inherit;border:0;border-radius:999px;padding:16px 22px;width:100%;background:${acc};color:${onHex(acc)};cursor:pointer">${esc(LL.confirmYes)}</button></form>
          <p style="margin:18px 0 0"><a href="/r/${esc(tag[1])}?n=${t.n + 1}" style="color:inherit">${esc(LL.confirmNo)}</a></p>`);
      }
      const eff = effectiveConfig(cfg, layer(key));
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
      const img = await fetchLogo(effectiveConfig(cfg, r.deviceId, r.locationId, r.merchantId).brand.logoUrl);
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
        if (type && /^[\w-]{1,80}$/.test(d.id || '')) {
          // Anti-inflation: a small hourly cap per visitor (scrambled hash, never the address), and the receipt page must have been opened first.
          const ipk = [...await hmac(env.ADMIN_TOKEN || 'x', 'rl:ev:' + (req.headers.get('CF-Connecting-IP') || 'x'))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
          const rlk = `rl:event:${ipk}:${Math.floor(Date.now() / 3600e3)}`, used = (await store.get(rlk)) || 0;
          if (used >= 30) return new Response('ok');
          const r = await store.get('receipt:' + d.id);
          if (!r || !(await store.get(`ev:${d.id}:views`))) return new Response('ok'); // unknown receipt, or never viewed: nothing to count
          await store.put(rlk, used + 1);
          await track(r, type, await getConfig(store));
        }
      } catch {}
      return new Response('ok');
    }

    if (req.method === 'GET' && u.pathname.startsWith('/receipt/')) {
      const id = u.pathname.slice(9), base = await getConfig(store);
      let r;
      if (id === 'demo') { if (!base.testMode) return msg('Receipt not found.'); const ac = u.searchParams.get('acct') || ''; r = await demoReceipt(store, 'demo', u.searchParams.get('loc') || undefined, MID.test(ac) ? ac : undefined); }
      else { r = await store.get('receipt:' + id); if (!r || (r.test && !base.testMode)) return msg('Receipt not found.'); }
      let cfg = effectiveConfig(base, r.deviceId, r.locationId, r.merchantId);
      ({ cfg, r } = await withSquareNotes(env, store, cfg, r, u.searchParams.get('loc'), !!r.test)); // test receipts without a branch use the first Square branch
      if (r.customerId && !r.loyalty && cfg.sections.includes('loyalty')) { const tok = await tokenFor(env, store, r.merchantId); if (tok) r = { ...r, loyalty: await loyaltyFor(env, store, r.customerId, tok, r.merchantId) }; }
      if (cfg.loyalty.auto && cfg.sections.includes('loyalty') && r.customerId && id !== 'demo') { const m = await store.get('lc:' + (r.merchantId || '-') + ':' + r.customerId); r = { ...r, own: { have: m ? m.stamps : 0 } }; }
      if (id !== 'demo') await track(r, 'views', base);
      return html(makeRender({ CONFIG: await withWaCountry(env, store, cfg, r.merchantId || ''), esc, money, version: VERSION }).renderReceipt(r));
    }

    if (req.method === 'POST' && (u.pathname === '/signup' || u.pathname === '/feedback')) return handleSignup(req, env, store, u, track);
    if (req.method === 'GET' && u.pathname === '/') { // friendly front door (nothing private; not listed by search engines)
      const cfg = await getConfig(store), n = esc(cfg.brand.name || 'Our shop');
      return new Response(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta name=robots content="noindex"><title>${n}</title><body style="font:18px system-ui;display:grid;place-items:center;min-height:100vh;min-height:100dvh;margin:0;text-align:center;padding:24px;line-height:1.5"><main><h1 style="font-size:28px;margin:0 0 8px">${n}</h1><p>Your receipt is just a tap away.<br>Hold your phone near the tag at the counter after you pay.</p></main>`, { headers: { 'Content-Type': 'text/html;charset=utf-8', 'X-Robots-Tag': 'noindex', ...SEC } });
    }
    return new Response('not found', { status: 404 });
  }
};
