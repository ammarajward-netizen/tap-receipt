import { hmac } from './util.js';
import { signupToSquare, loyaltyMin } from './square.js';
import { getConfig } from './store.js';

// Receipt-page signup and feedback forms (POST /signup, POST /feedback).
export async function handleSignup(req, env, store, u, track) {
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
            if (r?.merchantId) rec.merchantId = r.merchantId; // which Square account the sale belongs to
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
        else { await store.append('feedback', { at, merchantId: (rid && (await store.get('receipt:' + rid))?.merchantId) || undefined, stars: Math.min(5, Math.max(0, Math.round(+d.stars || 0))), text: String(d.text || '').slice(0, 1000) }); if (rid) await store.put('once:feedback:' + rid + sub, Date.now()); if (rid) await track(await store.get('receipt:' + rid), 'feedback', await getConfig(store)); }
        return new Response('ok');
      } catch { return new Response('bad request', { status: 400 }); }
}
