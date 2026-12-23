import { onHex } from './util.js';
import { squareInfo } from './square.js';

// Fetches the business logo image (https, raster only, up to 1.5 MB) and keeps it for 10 minutes. SVG logos are refused: nothing scriptable is ever passed on.
const logoCache = new Map();
export async function fetchLogo(url) {
  if (!/^https:\/\//i.test(url || '')) return null;
  const hit = logoCache.get(url); if (hit && Date.now() - hit.at < 600e3) return hit.v;
  try {
    const res = await fetch(url, { redirect: 'follow' }), type = (res.headers.get('Content-Type') || '').split(';')[0];
    if (!res.ok || !/^image\/(png|jpeg|webp|gif)$/.test(type)) return null;
    const buf = new Uint8Array(await res.arrayBuffer()); if (buf.length > 1.5e6) return null;
    const v = { type, buf }; logoCache.set(url, { at: Date.now(), v }); return v;
  } catch { return null; }
}
export async function logoUrlFor(env, store, eff, locId, mid = '') {
  let url = eff.brand.logoUrl;
  if (!url) { try { const L = (await squareInfo(env, store)).locs.filter(l => !mid || l.accountId === mid); url = (L.find(l => l.id === locId && l.logoUrl) || L.find(l => l.logoUrl))?.logoUrl; } catch {} }
  return url;
}
// Logo for the middle of a QR code: the location's logo image (embedded, so the SVG is self-contained), else a monogram badge.
export async function qrLogo(env, store, eff, locId, mid = '') {
  const name = (eff.brand.name || '').trim(), badge = { letter: name[0] || '•', bg: eff.brand.accent, fg: onHex(eff.brand.accent) };
  const img = await fetchLogo(await logoUrlFor(env, store, eff, locId, mid)); if (!img) return badge;
  let bin = ''; for (let i = 0; i < img.buf.length; i += 0x8000) bin += String.fromCharCode(...img.buf.subarray(i, i + 0x8000));
  return { href: `data:${img.type};base64,${btoa(bin)}` };
}
