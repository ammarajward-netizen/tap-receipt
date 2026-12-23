// Validation + per-location merging for the admin-editable config.
export const SECTIONS = ['receipt', 'actions', 'send', 'loyalty', 'review', 'promo', 'social', 'signup', 'custom'];
const s = (v, n = 200) => typeof v === 'string' ? v.trim().slice(0, n) : '';
const url = v => { v = s(v, 2000); return /^(https?:\/\/|mailto:)/i.test(v) ? v : ''; };
const color = (v, d) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s(v, 7)) ? s(v, 7) : d;
const pick = (v, opts, d) => opts.includes(v) ? v : d;
// Receipt lines the owner can switch off (the total is always shown).
export const SHOW_KEYS = ['header', 'address', 'phone', 'website', 'itemDetails', 'tax', 'tip', 'payment', 'squareLink'];
// Wording shown to customers. Blank = the English default below. Owners can translate any of it.
export const LABELS = {
  receiptTitle: 'Your receipt', sale: 'Sale', discount: 'Discount', service: 'Service charge', tax: 'Tax', tip: 'Tip', total: 'Total',
  includesTax: 'Includes tax of', returnPolicy: 'Return policy', refunded: 'Refunded', whatsappShop: 'Chat with us on WhatsApp', refundReason: 'Reason', paidBy: 'Paid by', loyaltyReady: 'Reward ready! Show this at the till.', loyaltyMore: '{n} more to your reward.', loyaltyJoin: 'Give your phone number at the till to start collecting stamps.', splitTitle: 'Split payment', splitShare: 'Share {n} of {t}', splitThis: 'this receipt', splitCard: 'Card', splitCash: 'Cash', splitOther: 'Other', squareReceipt: 'Official Square receipt',
  saveToPhotos: 'Save to photos', downloadPdf: 'Download PDF', sendTo: 'Send to',
  sendTip: 'Tip: pick your accounting app from the share sheet, or forward to its receipt inbox address.',
  follow: 'Follow', learnMore: 'Learn more', googleReview: 'Leave a Google review',
  feedbackSorry: "Sorry we missed the mark. Tell us what went wrong and we'll fix it:", feedbackPlaceholder: 'Your feedback (private)',
  sendPrivately: 'Send privately', feedbackThanks: 'Thank you for telling us.',
  emailPlaceholder: 'Your email address', namePlaceholder: 'Your name', phonePlaceholder: 'Phone number (optional)', signedUp: "You're on the list. Thank you!",
  confirmTitle: 'Is this your total?', confirmYes: 'Yes, show my receipt', confirmNo: 'No, show the next one',
  waiting: 'Waiting for your payment to arrive…', noReceipt: 'No recent receipt found. Please ask the cashier to check your sale.',
  noMore: 'No other recent sales. Please ask the cashier to check your sale.'
};
export const LABEL_KEYS = Object.keys(LABELS);
const labels = l => { const o = {}; for (const k of LABEL_KEYS) { const v = s(l?.[k], 160); if (v) o[k] = v; } const g = s(l?.lang, 20); if (g && lang(g)) o.lang = g; return o; };
const lang = v => { try { return Intl.DateTimeFormat.supportedLocalesOf([v]).length > 0; } catch { return false; } };
const httpsUrl = v => { v = s(v, 2000); return /^https:\/\//i.test(v) ? v : ''; };
const clamp = (v, lo, hi, d) => Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : d;
const list = (a, max = 12) => (Array.isArray(a) ? a : []).slice(0, max).map(x => ({ name: s(x?.name, 40), url: url(x?.url) })).filter(x => x.name);
const tz = v => { v = s(v, 60); if (!v) return ''; try { new Intl.DateTimeFormat('en', { timeZone: v }); return v; } catch { return ''; } };
const promo = p => ({ title: s(p?.title, 80), text: s(p?.text, 200), image: url(p?.image), buttonText: s(p?.buttonText, 40), url: url(p?.url) });

export function sanitizeLoc(l = {}) {
  const o = { label: s(l.label, 60) };
  const tag = s(l.tag, 40); if (/^[\w-]+$/.test(tag)) o.tag = tag;
  o.brand = { name: s(l.brand?.name, 60), tagline: s(l.brand?.tagline, 120), logoUrl: url(l.brand?.logoUrl),
    address: s(l.brand?.address, 200), phone: s(l.brand?.phone, 40), website: url(l.brand?.website), timezone: tz(l.brand?.timezone),
    bg: color(l.brand?.bg, ''), ink: color(l.brand?.ink, ''), accent: color(l.brand?.accent, '') }; // blank colour = inherit
  const acct = s(l.account, 64); if (/^[\w-]{1,64}$/.test(acct)) o.account = acct; // the Square account this branch/register belongs to
  o.review = { googleUrl: url(l.review?.googleUrl), prompt: s(l.review?.prompt, 100) };
  o.promo = promo(l.promo);
  if (Array.isArray(l.social) && l.social.length) o.social = list(l.social).filter(x => x.url);
  o.customHtml = s(l.customHtml, 20000);
  const secs = [...new Set((Array.isArray(l.sections) ? l.sections : []).filter(x => SECTIONS.includes(x)))];
  if (secs.length) o.sections = secs; // own page sections for this location; absent = use the defaults
  const lb = labels(l.labels); if (Object.keys(lb).length) o.labels = lb;
  return o;
}

export function sanitizeConfig(c = {}, fallback) {
  const b = c.brand || {};
  const stamps = clamp(c.loyalty?.stamps, 1, 12, 5);
  const out = {
    brand: { name: s(b.name, 60) || 'Your Shop', tagline: s(b.tagline, 120), logoUrl: url(b.logoUrl),
      address: s(b.address, 200), phone: s(b.phone, 40), website: url(b.website), timezone: tz(b.timezone),
      bg: color(b.bg, '#ffffff'), ink: color(b.ink, '#14192b'), accent: color(b.accent, '#1b3b34') },
    sections: [...new Set((Array.isArray(c.sections) ? c.sections : []).filter(x => SECTIONS.includes(x)))],
    send: list(c.send), social: list(c.social).filter(x => x.url),
    loyalty: { enabled: c.loyalty?.enabled === true, title: s(c.loyalty?.title, 80), reward: s(c.loyalty?.reward, 120), stamps, have: clamp(c.loyalty?.have, 0, stamps, 0), auto: c.loyalty?.auto === true, minAmount: clamp(c.loyalty?.minAmount, 0, 1e7, 0) },
    review: { googleUrl: url(c.review?.googleUrl), prompt: s(c.review?.prompt, 100) || 'How was your visit?' },
    promo: promo(c.promo),
    signup: { title: s(c.signup?.title, 60) || 'Join the list', text: s(c.signup?.text, 200), consentText: s(c.signup?.consentText, 200) || "I'd like to receive news and offers.", askName: c.signup?.askName !== false, askPhone: c.signup?.askPhone !== false, toSquare: c.signup?.toSquare === true },
    appearance: {
      font: pick(c.appearance?.font, ['system', 'serif', 'rounded', 'mono', 'square'], 'system'),
      radius: pick(c.appearance?.radius, ['sharp', 'soft', 'round'], 'soft'),
      cards: pick(c.appearance?.cards, ['outline', 'shadow', 'flat'], 'outline'),
      buttons: pick(c.appearance?.buttons, ['pill', 'rounded', 'square'], 'pill'),
      logoSize: pick(c.appearance?.logoSize, ['small', 'medium', 'large'], 'medium'),
      pdfStyle: pick(c.appearance?.pdfStyle, ['square', 'slip', 'brand'], 'square')
    },
    show: Object.fromEntries(SHOW_KEYS.map(k => [k, c.show?.[k] !== false])),
    customHtml: s(c.customHtml, 20000),
    qr: { style: pick(c.qr?.style, ['dots', 'square'], 'dots'), color: pick(c.qr?.color, ['black', 'brand', 'gradient'], 'black'),
      color2: color(c.qr?.color2, ''), eyes: pick(c.qr?.eyes, ['round', 'sharp'], 'round'), logo: c.qr?.logo !== false, label: c.qr?.label !== false },
    labels: labels(c.labels),
    retentionDays: c.retentionDays === 0 || c.retentionDays === '0' ? 0 : clamp(c.retentionDays, 7, 3650, 90), // 0 = keep forever
    alerts: { noSalesHours: clamp(c.alerts?.noSalesHours, 1, 168, 24), notifyUrl: httpsUrl(c.alerts?.notifyUrl) },
    setupDone: c.setupDone === true,
    ignoreOnline: c.ignoreOnline !== false, // web/online orders never get a tap receipt (and are not stored)
    testMode: c.testMode === true,
    accounts: {},
    fromSquare: { social: c.fromSquare?.social === true, policy: c.fromSquare?.policy === true, text: c.fromSquare?.text === true },
    whatsapp: { text: s(c.whatsapp?.text, 400) || 'Hi {name}, thank you for visiting {shop}! Here is your receipt: {link}', country: String(c.whatsapp?.country || '').replace(/\D/g, '').slice(0, 4), button: c.whatsapp?.button === true },
    locations: {}
  };
  if (!out.sections.length) out.sections = fallback?.sections || ['receipt', 'actions'];
  // Link names (/r/<name>) must be unique across branches, registers and accounts, and "any" is reserved. The first one keeps it
  // (that is the one a card already opens today); a later duplicate loses its name and is reachable by its ID instead.
  const used = new Set(['any']);
  for (const [id, l] of Object.entries(c.locations || {}).slice(0, 50)) if (/^[\w:-]{1,80}$/.test(id)) {
    const x = sanitizeLoc(l); if (x.tag && used.has(x.tag)) delete x.tag; else if (x.tag) used.add(x.tag);
    out.locations[id] = x;
  }
  for (const [id, a] of Object.entries(c.accounts || {}).slice(0, 20)) if (/^[\w-]{1,64}$/.test(id)) {
    const { label, tag, account, ...profile } = sanitizeLoc(a); // an account has the same look-and-wording fields as a branch
    const t = s(a?.tag, 40), own = /^[\w-]+$/.test(t) && !used.has(t) ? t : '';
    if (own) used.add(own);
    out.accounts[id] = { name: s(a?.name, 60), ...(own ? { tag: own } : {}), ignoreOnline: pick(a?.ignoreOnline, ['inherit', 'yes', 'no'], 'inherit'), paused: a?.paused === true, ...profile };
  }
  return out;
}

const nonEmpty = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== '' && v != null));
// Layers: defaults -> Square account -> location -> register/device. Blank override fields inherit from the layer below.
// ids are given most-specific first, e.g. effectiveConfig(base, deviceId, locationId, merchantId). An id may be a register,
// a location or a Square account id; a location that knows its account brings that account's layer in too.
export function effectiveConfig(base, ...ids) {
  ids = ids.filter(i => i && (base.locations?.[i] || base.accounts?.[i]));
  const acct = ids.map(i => base.locations?.[i]?.account).find(a => a && base.accounts?.[a]);
  if (acct && !ids.includes(acct)) ids.push(acct);
  let out = base;
  for (const id of [...new Set(ids)].reverse()) {
    const l = base.locations?.[id] || base.accounts[id], next = { ...out };
    for (const k of ['brand', 'review', 'promo', 'labels']) next[k] = { ...out[k], ...nonEmpty(l[k]) };
    if (l.social?.length) next.social = l.social;
    if (l.customHtml) next.customHtml = l.customHtml;
    if (l.sections?.length) next.sections = l.sections;
    out = next;
  }
  return out;
}
