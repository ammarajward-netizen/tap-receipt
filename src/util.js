import { LABELS } from './config-util.js';


export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Square amounts are in the currency's smallest unit (cents, but whole yen, or 1/1000 dinar), so use the currency's own digits.
export const money = (m, cur) => {
  if (m == null) return '';
  cur = /^[A-Za-z]{3}$/.test(cur || '') ? cur.toUpperCase() : 'USD';
  try {
    const f = new Intl.NumberFormat('en', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol' });
    return f.format(m / 10 ** f.resolvedOptions().maximumFractionDigits);
  } catch { return (m / 100).toFixed(2) + ' ' + cur; }
};
export const SEC = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Robots-Tag': 'noindex, nofollow' };
export const html = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html;charset=utf-8', ...SEC } });
export const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...SEC } });
export const msg = t => html(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font:18px system-ui;display:grid;place-items:center;height:100vh;height:100dvh;margin:0;text-align:center;padding:24px"><p>${t}</p>`);

const lumHex = c => { c = c.replace('#', ''); if (c.length === 3) c = [...c].map(x => x + x).join(''); const [r, g, b] = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const onHex = c => lumHex(c) > 0.45 ? '#14192b' : '#ffffff';
export const labelsOf = cfg => ({ ...LABELS, ...(cfg.labels || {}) });

export const dayKey = (t, tz) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC' }).format(t); } catch { return new Date(t).toISOString().slice(0, 10); } };

const enc = new TextEncoder();
export async function hmac(keyStr, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(keyStr), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
export const safeEq = async (a, b) => { // constant-time compare of arbitrary strings
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  return crypto.subtle.timingSafeEqual(x, y);
};

const csvCell = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }; // blocks spreadsheet formula injection
export const toCsv = rows => rows.length ? [Object.keys(rows[0]).map(csvCell).join(','), ...rows.map(r => Object.values(r).map(csvCell).join(','))].join('\n') : '';

export const title = s => String(s || '').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
