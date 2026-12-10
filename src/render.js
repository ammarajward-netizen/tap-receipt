// Renders the customer-facing receipt page. Sections are driven by config.json.
import { LABELS } from './config-util.js';
export default ({ CONFIG, esc, money, version }) => {
  const B = CONFIG.brand;
  const LB = { ...LABELS, ...(CONFIG.labels || {}) }, T = k => esc(LB[k] ?? LABELS[k] ?? ''), lang = LB.lang || 'en', J = v => JSON.stringify(v).replace(/</g, '\\u003c');
  // Shop's WhatsApp number from the brand phone (first number only): 0xxxxxxxxx -> country code + rest. '' when not usable.
  const waNum = () => {
    const first = String(B.phone || '').split(/[\/,;]|\bor\b/i)[0], d = first.replace(/\D/g, ''), cc = String((CONFIG.whatsapp || {}).country || '').replace(/\D/g, ''), keep0 = ['39', '378'].includes(cc);
    const n = first.trim().startsWith('+') || first.trim().startsWith('00') ? d.replace(/^00/, '') : d.startsWith('0') ? (cc ? cc + (keep0 ? d : d.slice(1)) : '') : d.length <= 9 ? cc + d : d;
    return n.length >= 10 && n.length <= 15 ? n : '';
  };
  const waShop = () => { const n = (CONFIG.whatsapp || {}).button && waNum(); return n ? `<a class="btn" href="https://wa.me/${n}" onclick="return waOpen('${n}')">${T('whatsappShop')}</a>` : ''; };
  const U = u => /^(https?:\/\/|mailto:)/i.test(u || '') ? u : '#';
  const tzOk = z => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return z; } catch { return undefined; } };
  const C = (c, d) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c || '') ? c : d;
  // Colour maths (plain hex, so image export works everywhere): mix(a,b,t) moves a toward b by t.
  const rgb = c => { c = c.replace('#', ''); if (c.length === 3) c = [...c].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)); };
  const hexOf = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hexOf(x.map((v, i) => v * (1 - t) + y[i] * t)); };
  const lum = c => { const [R, G, Bl] = rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * R + 0.7152 * G + 0.0722 * Bl; };
  const onColor = c => lum(c) > 0.45 ? '#14192b' : '#ffffff';
  const bg = C(B.bg, '#ffffff'), ink = C(B.ink, '#14192b'), acc = C(B.accent, '#1b3b34');
  const onAcc = onColor(acc), muted = mix(ink, bg, 0.45), line = mix(ink, bg, 0.85), soft = mix(ink, bg, 0.93);
  const A = CONFIG.appearance || {}, SH = CONFIG.show || {}, on = k => SH[k] !== false;
  const FONTS = { system: 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif', serif: 'Georgia,"Times New Roman",serif',
    rounded: 'ui-rounded,"SF Pro Rounded","Nunito","Varela Round",system-ui,sans-serif', mono: 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
    square: '"SQ Market","Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif' }; // SQ Market, served by this Worker (/fonts/...)
  const fontLink = A.font === 'square' ? '<style>@font-face{font-family:"SQ Market";src:url(/fonts/sqmarket-regular.woff) format("woff");font-weight:400;font-style:normal;font-display:swap}@font-face{font-family:"SQ Market";src:url(/fonts/sqmarket-medium.woff) format("woff");font-weight:500;font-style:normal;font-display:swap}@font-face{font-family:"SQ Market";src:url(/fonts/sqmarket-bold.woff) format("woff");font-weight:600 800;font-style:normal;font-display:swap}</style>' : '';
  const RAD = { sharp: [4, 4], soft: [18, 12], round: [28, 18] }[A.radius] || [18, 12];
  const BTN = { pill: ['999px', '16px'], rounded: ['12px', '12px'], square: ['3px', '3px'] }[A.buttons] || ['999px', '16px'];
  const LOGO = { small: 32, medium: 48, large: 80 }[A.logoSize] || 48;
  const cardCss = A.cards === 'shadow' ? 'border:0;box-shadow:0 2px 16px rgba(0,0,0,.10)' : A.cards === 'flat' ? `border:0;background:${soft}` : `border:1px solid ${line}`;

  // The PDF ("Download PDF" prints this block; it is hidden on screen). Three layouts: square, slip, brand.
  function pdfDoc(r) {
    const m = x => money(x, r.currency), when = new Date(r.paidAt || r.at).toLocaleString(lang === 'en' ? 'en-GB' : lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: B.timezone ? tzOk(B.timezone) : undefined });
    const web = B.website ? esc(B.website.replace(/^https?:\/\//, '')) : '', ph = B.phone ? esc(B.phone) : '';
    const logo = B.logoUrl && r.id ? `<img class="pd-logo" src="/logo/${esc(encodeURIComponent(r.id))}${r.id === 'demo' && r.locationId ? '?loc=' + encodeURIComponent(r.locationId) : ''}" alt="" onerror="this.remove()">` : '';
    const row = (a, b, c) => `<div class="pd-row${c ? ' ' + c : ''}"><span>${a}</span><span>${b}</span></div>`;
    const rows = r.items.map(i => row(`${esc(i.qty || 1)} × ${esc(i.name)}${on('itemDetails') && i.variation ? ` (${esc(i.variation)})` : ''}${on('itemDetails') && (i.mods || []).length ? `<small>+ ${i.mods.map(esc).join(', ')}</small>` : ''}`, m(i.total)));
    // Long sales are split evenly over pages (22 items per page at most): 44 items = 22 + 22, 50 items = 25 + 25.
    const st = A.pdfStyle || 'square', [ONE, FIRST, NEXT] = { slip: [22, 26, 26], square: [13, 18, 24], brand: [17, 22, 24] }[st] || [13, 18, 24], N = rows.length;
    let pages = 1, sizes = [N];
    if (N > ONE) { pages = 2; while (FIRST + (pages - 1) * NEXT < N) pages++; const first = Math.min(FIRST, Math.ceil(N / pages)), per = Math.ceil((N - first) / (pages - 1)); sizes = [first, ...Array.from({ length: pages - 1 }, (_, k) => Math.min(per, N - first - k * per))]; }
    let at = 0;
    const rowsOf = sizes.map(z => rows.slice(at, at += z).join('')), items = rows.length ? rowsOf.join('')
      : row(T('sale'), m(r.total - (on('tip') ? (r.tip || 0) : 0)));
    const tin = r.taxInclAmt != null ? r.taxInclAmt : (r.taxIncluded ? (r.tax || 0) : 0), tadd = Math.max(0, (r.tax || 0) - tin); // inclusive part is "included", the rest is added on top
    const extra = (on('tax') && r.discount ? row(T('discount'), '−' + m(r.discount), 'pd-m') : '') + (on('tax') && r.service ? row(T('service'), m(r.service), 'pd-m') : '')
      + (on('tax') && tadd > 0 ? row(T('tax'), m(tadd), 'pd-m') : '') + (on('tip') && r.tip ? row(T('tip'), m(r.tip), 'pd-m') : '')
      + (on('tax') && tin > 0 ? row(T('includesTax'), m(tin), 'pd-m') : '');
    const fmtR = x => new Date(x).toLocaleString(lang === 'en' ? 'en-GB' : lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: B.timezone ? tzOk(B.timezone) : undefined }),
      refNote = (r.refunds || []).filter(f => f.reason || f.at).map(f => (f.reason ? T('refundReason') + ': ' + esc(f.reason) : '') + (f.reason && f.at ? ' · ' : '') + (f.at ? fmtR(f.at) : '')).join('<br>'),
      refRow = r.refunded ? row(T('refunded'), '−' + m(r.refunded), 'pd-ref') + (refNote ? `<div class="pd-refnote">${refNote}</div>` : '') : '', stamp = r.refunded && r.refunded >= r.total ? `<div class="pd-stamp">${T('refunded').toUpperCase()}</div>` : '';
    const pay = r.card && on('payment') ? esc(r.card) : '', n = r.sqNote || {};
    const foot = `${n.policy ? `<b>${T('returnPolicy')}</b><br>${esc(n.policy)}<br><br>` : ''}${n.text ? esc(n.text) + '<br><br>' : ''}${esc(B.tagline || '')}${B.tagline && web ? ' · ' : ''}${web}`;
    const num = r.number ? '#' + esc(r.number) : '';
    // Header, ending and item list per layout. Long sales are laid out page by page; the rows on each page are spaced out to fill it.
    const hdr = st === 'slip'
      ? `<div class="pd-c">${logo}<b class="pd-n">${esc(B.name).toUpperCase()}</b>${B.address ? `<div>${esc(B.address)}</div>` : ''}${ph ? `<div>${ph}</div>` : ''}</div><hr>${row(when, num)}${pay ? row(T('paidBy'), pay) : ''}<hr>${stamp}`
      : st === 'brand'
        ? `<div class="pd-hd">${logo ? `<div class="pd-lb">${logo}</div>` : ''}<b>${esc(B.name)}</b><div>${[B.address && esc(B.address), ph].filter(Boolean).join(' · ')}</div></div>
        <div class="pd-card">${stamp}<div class="pd-tt">${m(r.total)}</div><div class="pd-mu">${num ? T('receiptTitle') + ' ' + num + ' · ' : ''}${when}${pay ? ' · ' + T('paidBy') + ' ' + pay : ''}</div></div>`
        : `<div class="pd-top"><div>${logo}</div><div class="pd-r"><b>${esc(B.name)}</b><div class="pd-mu">${[B.address && esc(B.address), ph, web].filter(Boolean).join('<br>')}</div></div></div>
        <div class="pd-band"><span>${T('total')}</span><b>${m(r.total)}</b></div>${stamp}
        <div class="pd-g"><div><span class="pd-mu">${T('receiptTitle')}</span>${num || '—'}</div><div><span class="pd-mu">Date</span>${when}</div>${pay ? `<div><span class="pd-mu">${T('paidBy')}</span>${pay}</div>` : ''}</div>`;
    const end = st === 'slip'
      ? `<div class="pd-end">${extra ? '<hr>' + extra : ''}<hr><div class="pd-row pd-big"><span>${T('total').toUpperCase()}</span><span>${m(r.total)}</span></div>${refRow}<hr><div class="pd-c pd-s">${foot}</div></div>`
      : `<div class="pd-ft">${foot}</div>`;
    const lw = st === 'brand' ? 'pd-list' : st === 'square' ? 'pd-gap' : '';
    let body;
    if (pages > 1) body = sizes.map((z, k) => `<div class="pd-pg">${k ? '' : hdr}<div class="pd-it ${lw}">${rowsOf[k]}${k === pages - 1 && st !== 'slip' ? extra + refRow : ''}</div>${k === pages - 1 ? end : ''}</div>`).join('');
    else body = st === 'slip' ? hdr + items + end : hdr + `<div class="${lw}">${items}${extra}${st === 'slip' ? '' : refRow}</div>` + end;
    // The till slip shrinks a little when the sale is long, so it stays on one page for up to ~30 lines.
    const nl = r.items.length + (extra.match(/pd-row/g) || []).length + Math.ceil(((n.policy || '').length + (n.text || '').length) / 60) + 6, sz = pages > 1 ? ' pd-md' : nl > 30 ? ' pd-xs' : nl > 23 ? ' pd-sm' : nl > 17 ? ' pd-md' : '';
    // One-page PDFs print with no page margin (the layout has its own padding); only multi-page ones need the page margins from the main style.
    return `${pages > 1 ? '' : '<style>@page{size:A4;margin:0}</style>'}<div id="pdfdoc" class="pd-${st}${st === 'slip' ? sz : ''}${pages > 1 ? ' pd-paged' : ''}">${body}</div>`;
  }

  const sections = {
    receipt: r => {
      const m = x => money(x, r.currency), when = new Date(r.paidAt || r.at).toLocaleString(lang === 'en' ? 'en-GB' : lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: B.timezone ? tzOk(B.timezone) : undefined });
      const web = on('website') && B.website ? esc(B.website.replace(/^https?:\/\//, '')) : '', ph = on('phone') ? esc(B.phone) : '';
      // Only in the saved image / PDF: the business logo on top, and the address even if it is hidden on the page.
      const exp = (B.logoUrl && r.id ? `<div class="exp-only" style="text-align:center;margin:0 0 10px"><img src="/logo/${esc(encodeURIComponent(r.id))}${r.id === 'demo' && r.locationId ? '?loc=' + encodeURIComponent(r.locationId) : ''}" alt="" style="max-height:56px;max-width:70%" onerror="this.parentNode.remove()"></div>` : '');
      const tin = r.taxInclAmt != null ? r.taxInclAmt : (r.taxIncluded ? (r.tax || 0) : 0), tadd = Math.max(0, (r.tax || 0) - tin);
      const sp = r.split && r.split.parts.length > 1 ? r.split : null, si = sp ? sp.parts.findIndex(x => x.id === r.id) : -1;
      const pm = t => T({ CARD: 'splitCard', CASH: 'splitCash' }[t] || 'splitOther');
      return `<div id="receipt" class="card">${exp}${r.refunded && r.refunded >= r.total ? `<div class="refstamp">${T('refunded').toUpperCase()}</div>` : ''}
      <h2>${T('receiptTitle')}</h2>
      <div class="muted">${esc(B.name)}${r.number ? ' · #' + esc(r.number) : ''} · ${when}</div>
      ${B.address ? `<div class="muted small${on('address') ? '' : ' exp-only'}">${esc(B.address)}</div>` : ''}
      ${ph || web ? `<div class="muted small">${ph}${ph && web ? ' · ' : ''}${web}</div>` : ''}
      <hr>
      ${r.items.map(i => `<div class="row"><span>${esc(i.qty || 1)} × ${esc(i.name)}${on('itemDetails') && i.variation ? ` <span class="muted">(${esc(i.variation)})</span>` : ''}${on('itemDetails') && (i.mods || []).length ? `<div class="muted small">+ ${i.mods.map(esc).join(', ')}</div>` : ''}</span><span>${m(i.total)}</span></div>`).join('')}
      ${!r.items.length ? `<div class="row"><span>${T('sale')}</span><span>${m(r.total - (on('tip') ? (r.tip || 0) : 0))}</span></div>` : ''}
      ${on('tax') && r.discount ? `<div class="row"><span>${T('discount')}</span><span>−${m(r.discount)}</span></div>` : ''}
      ${on('tax') && r.service ? `<div class="row"><span>${T('service')}</span><span>${m(r.service)}</span></div>` : ''}
      ${on('tax') && tadd > 0 ? `<div class="row"><span>${T('tax')}</span><span>${m(tadd)}</span></div>` : ''}
      ${on('tip') && r.tip ? `<div class="row"><span>${T('tip')}</span><span>${m(r.tip)}</span></div>` : ''}
      <hr>
      <div class="row total"><span>${T('total')}</span><span>${m(r.total)}</span></div>
      ${on('tax') && tin > 0 ? `<div class="muted small">${T('includesTax')} ${m(tin)}</div>` : ''}
      ${r.refunded ? `<div class="row"><span>${T('refunded')}</span><span>−${m(r.refunded)}</span></div>` : ''}${r.refunded ? (r.refunds || []).filter(f => f.reason || f.at).map(f => `<div class="refnote">${f.reason ? T('refundReason') + ': ' + esc(f.reason) : ''}${f.reason && f.at ? ' · ' : ''}${f.at ? new Date(f.at).toLocaleString(lang === 'en' ? 'en-GB' : lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: B.timezone ? tzOk(B.timezone) : undefined }) : ''}</div>`).join('') : ''}
      ${on('payment') && r.card ? `<div class="muted small">${T('paidBy')} ${esc(r.card)}</div>` : ''}
      ${sp ? `<hr><div class="small" style="font-weight:600">${T('splitTitle')}${si >= 0 ? ' · ' + T('splitShare').replace('{n}', si + 1).replace('{t}', sp.parts.length) : ''}</div>${sp.parts.map((x, k) => `<div class="row small${k === si ? '' : ' muted'}"><span>${pm(x.type)}${k === si ? ' · ' + T('splitThis') : ''}</span><span>${m(x.amount)}</span></div>`).join('')}` : ''}
      ${on('squareLink') && r.url ? `<div class="muted sqlink" style="margin-top:10px"><a href="${esc(U(r.url))}" style="color:inherit" target="_blank" rel="noopener">${T('squareReceipt')}</a></div>` : ''}
    </div>${pdfDoc(r)}`;
    },

    actions: () => `<div class="btns">
      <button class="primary" onclick="saveImage()">${T('saveToPhotos')}</button>
      <button onclick="ev('pdf');window.print()">${T('downloadPdf')}</button>${waShop()}</div>`,

    send: () => {
      const entries = CONFIG.send || [];
      if (!entries.length) return '';
      return `<h3>${T('sendTo')}</h3><div class="grid">${entries.map(({ name, url }) =>
        url ? `<a class="chip" href="${esc(U(url))}">${esc(name)}</a>` : `<button class="chip" onclick="saveImage(true)">${esc(name)}</button>`).join('')}</div>
        <p class="muted small">${T('sendTip')}</p>`;
    },

    loyalty: r => {
      const live = r.loyalty;
      if (live) {
        const pct = live.nextPoints ? Math.min(100, Math.round(live.balance / live.nextPoints * 100)) : 100;
        return `<div class="card brand"><div class="eyebrow">${esc(B.name)} rewards</div><h2>${esc(live.balance)} ${esc(live.term)}</h2>
          <p>${live.nextPoints ? `${esc(live.nextPoints - live.balance)} more for ${esc(live.nextName || 'your next reward')}` : 'You have reached the top reward tier!'}${live.canRedeem ? `<br>You can redeem: ${esc(live.canRedeem)}` : ''}</p>
          <div class="bar"><i style="width:${pct}%"></i></div></div>`;
      }
      const L = CONFIG.loyalty, own = r.own || (r.id === 'demo' && L && L.auto ? { have: L.have } : null);
      if (L && L.auto) { // own loyalty program: real stamps for a customer attached in Square, else an invitation to join
        if (!own) return `<div class="card brand"><div class="eyebrow">${esc(B.name)} rewards</div><h2>${esc(L.title)}</h2><p>${esc(L.reward)}</p><p class="muted small">${T('loyaltyJoin')}</p></div>`;
        const have = Math.min(own.have, L.stamps), ready = own.have >= L.stamps;
        const dots = Array.from({ length: L.stamps }, (_, i) => `<span class="dot ${i < have ? 'on' : ''}">${i < have ? '✓' : i + 1}</span>`).join('');
        return `<div class="card brand"><div class="eyebrow">${esc(B.name)} rewards</div><h2>${esc(L.title)}</h2><p>${esc(L.reward)}</p>
          <div class="dots">${dots}</div><div class="row"><span>${ready ? T('loyaltyReady') : T('loyaltyMore').replace('{n}', L.stamps - have)}</span><b>${have} / ${L.stamps}</b></div></div>`;
      }
      if (!L || !L.enabled) return '';
      const dots = Array.from({ length: L.stamps }, (_, i) => `<span class="dot ${i < L.have ? 'on' : ''}">${i < L.have ? '✓' : i + 1}</span>`).join('');
      return `<div class="card brand"><div class="eyebrow">${esc(B.name)} rewards</div><h2>${esc(L.title)}</h2><p>${esc(L.reward)}</p>
        <div class="dots">${dots}</div><div class="row"><span>${L.stamps - L.have} more to your reward.</span><b>${L.have} / ${L.stamps}</b></div></div>`;
    },

    review: () => {
      const R = CONFIG.review;
      if (!R) return '';
      // The Google button is always visible (Google forbids hiding it from unhappy customers).
      // Low ratings additionally open a private feedback box.
      return `<div class="card center"><h3>${esc(R.prompt)}</h3>
        <div class="stars" id="stars">${[1, 2, 3, 4, 5].map(n => `<button aria-label="${n} stars" onclick="rate(${n})">☆</button>`).join('')}</div>
        <div id="fb" hidden style="margin-top:8px"><p class="muted small" style="margin:0 0 4px">${T('feedbackSorry')}</p>
        <textarea id="fbText" placeholder="${T('feedbackPlaceholder')}" rows="3"></textarea>
        <button class="btn" style="display:block;width:100%" onclick="sendFb()">${T('sendPrivately')}</button></div>
        ${R.googleUrl ? `<a class="btn primary" style="display:block;margin-top:16px" href="${esc(U(R.googleUrl))}" target="_blank" rel="noopener" onclick="ev('review')">${T('googleReview')}</a>` : ''}</div>`;
    },

    promo: () => {
      const P = CONFIG.promo;
      if (!P || !P.title) return '';
      return `<div class="card center">${P.image ? `<img class="hero" src="${esc(U(P.image))}" alt="">` : ''}
        <h3>${esc(P.title)}</h3><p class="muted">${esc(P.text)}</p>
        ${P.url ? `<a class="primary btn" href="${esc(U(P.url))}">${esc(P.buttonText || LB.learnMore)}</a>` : ''}</div>`;
    },

    social: () => !(CONFIG.social || []).length ? '' :
      `<div class="card"><h3>${T('follow')} ${esc(B.name)}</h3>${CONFIG.social.map(s =>
        `<a class="link" href="${esc(U(s.url))}">${esc(s.name)} <span>›</span></a>`).join('')}</div>`,

    signup: () => {
      const S = CONFIG.signup;
      if (!S) return '';
      return `<div class="card center"><h3>${esc(S.title)}</h3><p class="muted">${esc(S.text)}</p>
        <form id="su">${S.askName === false ? '' : `<input type="text" id="suName" autocomplete="name" maxlength="80" placeholder="${T('namePlaceholder')}" required>`}
        <input type="email" id="em" placeholder="${T('emailPlaceholder')}" required>
        ${S.askPhone === false ? '' : `<input type="tel" id="suPhone" autocomplete="tel" maxlength="25" placeholder="${T('phonePlaceholder')}">`}
        <label class="small"><input type="checkbox" id="co" required> ${esc(S.consentText)}</label>
        <button class="primary">${esc(S.title)}</button></form><p id="suMsg" class="muted small"></p></div>`;
    },

    // Owner-authored HTML from config.json (trusted; never put customer input here).
    custom: () => CONFIG.customHtml || ''
  };

  const css = `
  :root{--bg:${bg};--ink:${ink};--accent:${acc}}
  *{box-sizing:border-box}html{-webkit-tap-highlight-color:transparent;-webkit-text-size-adjust:100%}body{margin:0;background:${bg};color:${ink};font:16px/1.45 ${FONTS[A.font] || FONTS.system}}
  main{max-width:440px;margin:0 auto;padding:20px 16px 48px;padding-left:max(16px,env(safe-area-inset-left));padding-right:max(16px,env(safe-area-inset-right));padding-bottom:max(48px,env(safe-area-inset-bottom));display:grid;gap:16px}
  h2,h3{margin:0 0 6px}h2{font-size:26px}.muted{color:${muted}}.small{font-size:13px}.center{text-align:center}
  .card{${cardCss};border-radius:${RAD[0]}px;padding:18px}
  .brand{background:${acc};color:${onAcc};border:0;box-shadow:none}.eyebrow{letter-spacing:.15em;text-transform:uppercase;font-size:12px}
  hr{border:0;border-top:1px dashed ${line};margin:12px 0}.row{display:flex;justify-content:space-between;gap:12px;padding:3px 0}
  .total{font-size:22px;font-weight:700}
  button,.btn,.chip{font:inherit;border:0;border-radius:${BTN[0]};padding:14px 18px;background:${soft};color:${ink};cursor:pointer;text-decoration:none;display:inline-block;text-align:center;touch-action:manipulation;-webkit-user-select:none;user-select:none}
  .primary{background:${acc};color:${onAcc}}.btns{display:grid;gap:10px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .chip{border-radius:${BTN[1]};text-align:left}
  .stars button{background:none;font-size:34px;padding:2px 6px;color:${muted}}.stars button.on{color:#f59e0b}
  .dots{display:flex;gap:8px;margin:14px 0}.dot{width:44px;height:44px;border-radius:50%;border:1px solid ${mix(onAcc, acc, 0.6)};display:grid;place-items:center}.dot.on{background:${onAcc};color:${acc}}
  input[type=email],input[type=text],input[type=tel],textarea{width:100%;padding:14px;border-radius:${RAD[1]}px;border:1px solid ${line};background:${bg};color:${ink};font:inherit;margin:8px 0}
  .hero{width:100%;border-radius:${RAD[1]}px;margin-bottom:10px}.link{display:flex;justify-content:space-between;padding:12px 0;color:inherit;text-decoration:none;border-top:1px solid ${line}}
  .bar{height:10px;border-radius:99px;background:${mix(acc, onAcc, 0.25)};overflow:hidden}.bar i{display:block;height:100%;background:${onAcc}}
  .testbar{background:#b45309;color:#fff;text-align:center;padding:8px 12px;font-size:14px;border-radius:12px}
  .logo{max-height:${LOGO}px;max-width:100%}header{text-align:center}
  .exp-only{display:none}
  .refnote{color:#b42318;font-size:12px;text-align:right;margin:-2px 0 6px}
  .refstamp{display:inline-block;border:2px solid #b42318;color:#b42318;border-radius:8px;padding:2px 10px;font-weight:700;letter-spacing:.08em;font-size:13px;margin:0 0 10px;transform:rotate(-3deg)}
  #pdfdoc{display:none}
  @page{size:A4;margin:12mm 0}@page :first{margin-top:0}
  @media print{
    html,body{background:#fff!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important}main{display:block!important;max-width:none!important;padding:0!important;margin:0!important}
    main>*:not(#pdfdoc){display:none!important}
    #pdfdoc{display:block;color:#111;background:#fff;font-size:13px;line-height:1.45;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    #pdfdoc *{box-sizing:border-box}
    .pd-end,.pd-ft{break-inside:avoid}.pd-ref{color:#b42318}.pd-refnote{color:#b42318;font-size:.85em;text-align:right;margin-top:-2px}
    .pd-stamp{display:inline-block;border:2px solid #b42318;color:#b42318;border-radius:8px;padding:2px 12px;font-weight:700;letter-spacing:.1em;font-size:14px;margin:10px 0 6px;transform:rotate(-3deg)}.pd-slip .pd-stamp{display:block;width:max-content;margin:6px auto}
    body>*:not(main){display:none!important}#pdfdoc:not(.pd-paged){break-after:avoid;page-break-after:avoid;max-height:282mm;overflow:hidden}
    .pd-paged{padding:0!important}.pd-paged .pd-pg{display:flex;flex-direction:column;height:271mm;break-after:page}.pd-paged .pd-pg:first-child{height:283mm}.pd-paged .pd-pg:last-child{break-after:auto}
    .pd-paged .pd-it{flex:1 1 auto;display:flex;flex-direction:column}.pd-paged .pd-it .pd-row{flex:1 1 0;max-height:16mm;align-items:center;padding-top:0;padding-bottom:0}
    .pd-slip.pd-paged .pd-pg{padding:0 20mm}.pd-slip.pd-paged .pd-pg:first-child{padding-top:14mm}.pd-square.pd-paged .pd-pg{padding:0 16mm}.pd-square.pd-paged .pd-pg:first-child{padding-top:18mm}
    .pd-row{break-inside:avoid;display:flex;justify-content:space-between;gap:16px;padding:7px 0}.pd-row small{display:block;color:#666;font-size:11px}.pd-row>span:last-child{white-space:nowrap}.pd-m{color:#666}
    .pd-mu{color:#666;font-size:12px}.pd-logo{max-height:56px;max-width:220px;display:block}
    /* clean */
    .pd-square{padding:18mm 16mm}.pd-square .pd-top{display:flex;justify-content:space-between;align-items:flex-start}.pd-square .pd-r{text-align:right}
    .pd-square .pd-band{background:#111!important;color:#fff;border-radius:10px;padding:18px 20px;margin:26px 0 20px;display:flex;justify-content:space-between;align-items:center}.pd-square .pd-band b{font-size:28px}
    .pd-square .pd-g{display:grid;grid-template-columns:1fr 1fr;gap:12px 24px;margin-bottom:18px}.pd-square .pd-g span{display:block}
    .pd-square .pd-row{border-top:1px solid #e5e5e5}.pd-square .pd-ft{margin-top:36px;text-align:center;font-size:11px;color:#777}
    /* slip */
    .pd-slip{padding:16mm 20mm;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:17px;line-height:1.5}.pd-slip .pd-c{text-align:center}.pd-slip .pd-c .pd-logo{margin:0 auto 10px}.pd-slip .pd-n{font-size:28px;display:block;margin-bottom:4px}
    .pd-slip hr{border:0;border-top:2px dashed #999;margin:20px 0}.pd-slip .pd-big{font-size:40px;font-weight:700;padding:6px 0}.pd-slip .pd-s{font-size:14px;color:#555}.pd-slip .pd-row{padding:7px 0}.pd-slip .pd-logo{max-height:90px}
    .pd-slip.pd-md{font-size:15px;padding:12mm 18mm}.pd-slip.pd-md hr{margin:14px 0}.pd-slip.pd-md .pd-row{padding:4px 0}.pd-slip.pd-md .pd-big{font-size:32px}.pd-slip.pd-md .pd-n{font-size:24px}
    .pd-slip.pd-sm{font-size:13px;padding:10mm 16mm}.pd-slip.pd-sm hr{margin:10px 0}.pd-slip.pd-sm .pd-row{padding:3px 0}.pd-slip.pd-sm .pd-big{font-size:26px}.pd-slip.pd-sm .pd-n{font-size:20px}.pd-slip.pd-sm .pd-s{font-size:11px}
    .pd-slip.pd-xs{font-size:11px;line-height:1.3;padding:7mm 14mm}.pd-slip.pd-xs hr{margin:8px 0}.pd-slip.pd-xs .pd-row{padding:1px 0}.pd-slip.pd-xs .pd-big{font-size:22px}.pd-slip.pd-xs .pd-n{font-size:18px}.pd-slip.pd-xs .pd-s{font-size:10px}
    .pd-slip .pd-s{break-inside:avoid}
    /* brand */
    .pd-brand .pd-hd{background:${acc}!important;color:${onAcc};padding:18mm 16mm 26mm}.pd-brand .pd-hd b{font-size:20px;display:block;margin-top:10px}.pd-brand .pd-hd div{opacity:.85;font-size:12px}
    .pd-brand .pd-lb{background:#fff!important;border-radius:12px;display:inline-block;padding:8px 12px}.pd-brand .pd-hd .pd-lb+b{margin-top:14px}
    .pd-brand .pd-card{background:#fff!important;margin:-16mm 12mm 0;border-radius:14px;box-shadow:0 4px 18px rgba(0,0,0,.14);padding:22px 24px}
    .pd-brand .pd-tt{font-size:32px;font-weight:700}.pd-brand .pd-list{margin:10px 16mm 0}.pd-brand .pd-row{border-top:1px solid #e5e5e5}.pd-brand .pd-ft{margin:24px 16mm 0;text-align:center;font-size:11px;color:#777}
  }`;

  const js = (r) => `
  const PID=${J(r.id)};
  const ev=t=>{try{fetch('/event',{method:'POST',body:JSON.stringify({id:PID,type:t})}).catch(()=>{})}catch(e){}};
  let h2c;function loadH2C(){if(window.html2canvas)return Promise.resolve();return h2c||(h2c=new Promise(function(ok,no){var s=document.createElement('script');s.src='/vendor/html2canvas.min.js';s.onload=ok;s.onerror=function(){h2c=null;no(new Error('load'))};setTimeout(function(){if(!window.html2canvas){h2c=null;no(new Error('timeout'))}},15000);document.head.appendChild(s)}))}
  async function toBlob(){await loadH2C();try{await Promise.all(['400','500','700'].map(w=>document.fonts.load(w+' 26px "SQ Market"')));await document.fonts.ready}catch(e){}const c=await html2canvas(document.getElementById('receipt'),{scale:2,backgroundColor:${JSON.stringify(bg)},onclone:async d=>{d.querySelectorAll('.exp-only').forEach(e=>e.style.display='block');d.querySelectorAll('.sqlink').forEach(e=>e.style.display='none');d.querySelectorAll('#receipt h2').forEach(h=>{const w=h.textContent.trim().split(/\\s+/);if(w.length>1)h.innerHTML=w.map(x=>'<span style="display:inline-block">'+x.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))+'</span>').join('<span style="display:inline-block;width:.3em"></span>')});const n=d.querySelector('.sqnote'),rc=d.getElementById('receipt');if(n&&rc){const c=n.cloneNode(true);c.style.margin='16px 0 0';c.style.paddingTop='14px';c.style.borderTop='1px dashed rgba(128,128,128,.4)';rc.appendChild(c);n.style.display='none'}try{await d.fonts.ready}catch(e){}}});const P=Math.round(c.width*0.12),o=document.createElement('canvas');o.width=c.width+P*2;o.height=c.height+P*2;const g=o.getContext('2d');g.fillStyle=${JSON.stringify(bg)};g.fillRect(0,0,o.width,o.height);g.drawImage(c,P,P);return new Promise(ok=>o.toBlob(ok,'image/png'))}
  // Open the WhatsApp app straight away; if the app did not take over (page still in front after ~1.8 s), use the wa.me web link.
  function waOpen(n){
    var gone=false;function h(){if(document.hidden)gone=true}
    document.addEventListener('visibilitychange',h);window.addEventListener('pagehide',h);window.addEventListener('blur',h);
    location.href='whatsapp://send?phone='+n;
    setTimeout(function(){document.removeEventListener('visibilitychange',h);window.removeEventListener('pagehide',h);window.removeEventListener('blur',h);if(!gone&&!document.hidden)location.href='https://wa.me/'+n},1800);
    return false}
  let saving=false;
  async function saveImage(share){
    if(saving)return;saving=true;ev('save');
    const bs=[].slice.call(document.querySelectorAll('[onclick^="saveImage"]')),old=bs.map(function(x){return x.innerHTML});bs.forEach(function(x){x.disabled=true;x.style.opacity='.6'});
    const done=function(){saving=false;bs.forEach(function(x,i){x.disabled=false;x.style.opacity='';x.innerHTML=old[i]})};
    let b;try{b=await toBlob()}catch(e){done();alert('Could not prepare the picture. Check your internet connection and try again.');return}
    done();
    const f=new File([b],'receipt.png',{type:'image/png'});
    if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});return}catch(e){if(e.name==='AbortError')return}}
    const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='receipt.png';a.click()}
  const post=(p,d)=>fetch(p,{method:'POST',body:JSON.stringify(d)});
  let stars=0;
  function rate(n){stars=n;document.querySelectorAll('#stars button').forEach((b,i)=>{b.textContent=i<n?'★':'☆';b.classList.toggle('on',i<n)});
    document.getElementById('fb').hidden=n>=4}
  function sendFb(){post('/feedback',{id:PID,stars,text:document.getElementById('fbText').value});document.getElementById('fb').innerHTML='<p class="muted">'+${J(LB.feedbackThanks)}.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))+'</p>'}
  const su=document.getElementById('su');
  if(su)su.onsubmit=async e=>{e.preventDefault();var n=document.getElementById('suName'),ph=document.getElementById('suPhone');await post('/signup',{id:PID,name:n?n.value:'',phone:ph?ph.value:'',email:em.value,consent:co.checked});su.hidden=true;suMsg.textContent=${J(LB.signedUp)}};`;

  // Return policy and custom text taken from Square (only when switched on in the admin and Square has them).
  function sqFoot(r) {
    const n = r.sqNote; if (!n || (!n.policy && !n.text)) return '';
    return `<div class="muted small sqnote" style="margin:10px 4px 0;white-space:pre-line;text-align:center">${n.policy ? `<b>${T('returnPolicy')}</b>\n${esc(n.policy)}${n.text ? '\n\n' : ''}` : ''}${n.text ? esc(n.text) : ''}</div>`;
  }

  function renderReceipt(r) {
    const order = CONFIG.sections.filter(s => sections[s]);
    return `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="${esc(bg)}"><meta name="format-detection" content="telephone=no">
<title>${esc(B.name)} receipt</title>${fontLink}${version ? `<meta name="generator" content="tap-receipt ${esc(version)}">` : ''}<style>${css}</style>
</head>
<body><main>${CONFIG.testMode ? `<div class="testbar">${r.test ? 'TEST RECEIPT · sample data, not a real sale' : 'Test mode is on'}</div>` : ''}${on('header') ? `<header>${B.logoUrl ? `<img class="logo" src="${esc(U(B.logoUrl))}" alt="${esc(B.name)}">` : `<b>${esc(B.name)}</b>`}<div class="muted small">${esc(B.tagline)}</div></header>` : ''}
${order.map(s => sections[s](r) + (s === 'receipt' ? sqFoot(r) : '')).join('\n')}${order.includes('receipt') ? '' : sqFoot(r)}</main><script>${js(r)}</script></body></html>`;
  }
  return { renderReceipt };
};
